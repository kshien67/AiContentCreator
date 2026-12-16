"""Phase 6C: Guided Studio Setup Wizard & System Doctor CLI (scripts/setup_wizard.py).

Usage:
  python scripts/setup_wizard.py                # Interactive guided setup for config/settings.yaml
  python scripts/setup_wizard.py --check        # Print formatted System Doctor readiness report
  python scripts/setup_wizard.py --non-interactive --set studio.audio_mode=tts_bgm
"""
from __future__ import annotations

import argparse
import copy
import json
import os
import re
import sys
import tempfile
from pathlib import Path
from typing import Any

import yaml

REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from core import paths, settings, studio_review  # noqa: E402

_SECRET_SUBSTRINGS = ("token", "secret", "api_key", "service_key", "access_key")
_NON_SECRET_KEYS = {
    "api_host",
    "provider",
    "bucket",
    "model",
    "vision_model",
    "ollama_model",
    "lmstudio_model",
    "whisper_model",
    "whisper_device",
    "caption_style",
    "tts_voice",
    "public_base_url",
}
_INT_KEYS = {
    "office.api_port",
    "editor.crf",
    "editor.bgm_duck_db",
    "telegram.status_debounce_sec",
    "research.max_videos_per_creator",
    "llm.timeout_sec",
    "instagram.publish_poll_interval_sec",
    "instagram.publish_poll_timeout_sec",
    "n8n.timeout_sec",
}
_BOOL_KEYS = {
    "llm.full_skills",
    "youtube.enabled",
    "tiktok.enabled",
    "tiktok.disable_duet",
    "tiktok.disable_stitch",
    "tiktok.disable_comment",
    "n8n.enabled",
}


def is_secret_key(key_or_dotpath: str) -> bool:
    leaf = str(key_or_dotpath).split(".")[-1].strip().lower()
    if leaf in _NON_SECRET_KEYS:
        return False
    return any(tok in leaf for tok in _SECRET_SUBSTRINGS)


def mask_secret(key_or_dotpath: str, val: Any) -> str:
    if val is None or val == "":
        return "(unset)"
    text = str(val)
    if not is_secret_key(key_or_dotpath):
        return text
    if len(text) <= 6:
        return "*" * len(text)
    return f"{text[:3]}...{text[-3:]} (len {len(text)})"


def sanitize_for_display(data: Any, prefix: str = "") -> Any:
    """Return a deep-copied dict with all secret values masked for safe console output."""
    if isinstance(data, dict):
        return {
            k: sanitize_for_display(v, f"{prefix}.{k}" if prefix else str(k))
            for k, v in data.items()
        }
    if prefix and is_secret_key(prefix):
        return mask_secret(prefix, data)
    return data


def validate_setting(dot_key: str, raw_value: str) -> Any:
    """Parse and strictly validate a dotted setting assignment."""
    key = str(dot_key or "").strip()
    if not key or "." not in key:
        raise ValueError(f"Setting key must use section.key notation: {dot_key!r}")

    val_str = str(raw_value).strip()
    if key in _BOOL_KEYS:
        low = val_str.lower()
        if low in {"true", "1", "yes", "on"}:
            return True
        if low in {"false", "0", "no", "off"}:
            return False
        raise ValueError(f"{key} must be a boolean (true/false), got {raw_value!r}")

    if key in _INT_KEYS:
        try:
            num = int(val_str)
        except ValueError as exc:
            raise ValueError(f"{key} must be an integer, got {raw_value!r}") from exc
        if key == "office.api_port" and not (1024 <= num <= 65535):
            raise ValueError("office.api_port must be between 1024 and 65535")
        if key == "editor.bgm_duck_db" and not (-35 <= num <= -6):
            raise ValueError("editor.bgm_duck_db must be between -35 and -6")
        if key == "editor.crf" and not (10 <= num <= 35):
            raise ValueError("editor.crf must be between 10 and 35")
        if key == "telegram.status_debounce_sec" and num < 0:
            raise ValueError("telegram.status_debounce_sec must be >= 0")
        if key in {"research.max_videos_per_creator", "llm.timeout_sec", "instagram.publish_poll_interval_sec"} and num < 1:
            raise ValueError(f"{key} must be >= 1")
        if key == "instagram.publish_poll_timeout_sec" and num < 10:
            raise ValueError("instagram.publish_poll_timeout_sec must be >= 10")
        if key == "n8n.timeout_sec" and not (1 <= num <= 30):
            raise ValueError("n8n.timeout_sec must be between 1 and 30")
        return num

    if key in {"studio.daily_sync_time", "studio.publish_window.time"}:
        if not re.match(r"^([01]\d|2[0-3]):([0-5]\d)$", val_str):
            raise ValueError(f"{key} must use 24-hour HH:MM format, got {raw_value!r}")
        return val_str

    if key == "telegram.chat_id":
        if val_str == "":
            return ""
        check = val_str[1:] if val_str.startswith("-") else val_str
        if not check.isdigit():
            raise ValueError(f"telegram.chat_id must be a numeric Telegram ID, got {raw_value!r}")
        return val_str

    allowed_choices: dict[str, set[str]] = {
        "storage.provider": {"r2", "supabase"},
        "llm.provider": {"auto", "gemini", "ollama", "lmstudio", "offline"},
        "studio.audio_mode": {"asmr_bgm", "voiceover_bgm", "tts_bgm"},
        "editor.caption_style": {"karaoke", "classic"},
        "studio.publish_window.mode": {"scheduled", "immediate", "approval"},
        "youtube.privacy_status": {"public", "unlisted", "private"},
    }
    if key in allowed_choices:
        low = val_str.lower()
        if low not in allowed_choices[key]:
            choices = ", ".join(sorted(allowed_choices[key]))
            raise ValueError(f"{key} must be one of [{choices}], got {raw_value!r}")
        return low

    if key == "tiktok.privacy_level":
        allowed_tt = {
            "PUBLIC_TO_EVERYONE",
            "MUTUAL_FOLLOW_FRIENDS",
            "SELF_ONLY",
            "FOLLOWER_OF_CREATOR",
        }
        up = val_str.upper()
        if up not in allowed_tt:
            choices = ", ".join(sorted(allowed_tt))
            raise ValueError(f"tiktok.privacy_level must be one of [{choices}], got {raw_value!r}")
        return up

    if key == "youtube.category_id":
        if val_str and not val_str.isdigit():
            raise ValueError(f"youtube.category_id must be a numeric category ID (e.g. 26), got {raw_value!r}")
        return val_str

    if key in {"n8n.base_url", "n8n.webhook_url"}:
        if val_str == "":
            return ""
        if not re.match(r"^https?://[^\s/$.?#].[^\s]*$", val_str, flags=re.IGNORECASE):
            raise ValueError(f"{key} must be a valid http(s) URL, got {raw_value!r}")
        return val_str

    return val_str


def load_yaml_with_defaults(target: Path) -> dict[str, Any]:
    """Load existing YAML merged over DEFAULTS (preserving unrelated existing keys)."""
    base = copy.deepcopy(settings.DEFAULTS)
    if target.is_file():
        with open(target, "r", encoding="utf-8") as f:
            loaded = yaml.safe_load(f) or {}
        if isinstance(loaded, dict):
            return settings._deep_merge(base, loaded)
    return base


def set_dotted(data: dict[str, Any], dot_key: str, value: Any) -> None:
    parts = [p.strip() for p in dot_key.split(".") if p.strip()]
    if len(parts) < 2:
        raise ValueError(f"Invalid dotted key: {dot_key!r}")
    node: dict[str, Any] = data
    for part in parts[:-1]:
        nxt = node.get(part)
        if not isinstance(nxt, dict):
            nxt = {}
            node[part] = nxt
        node = nxt
    node[parts[-1]] = value


def get_dotted(data: dict[str, Any], dot_key: str, default: Any = "") -> Any:
    node: Any = data
    for part in dot_key.split("."):
        if not isinstance(node, dict) or part not in node:
            return default
        node = node[part]
    return node


def save_settings_yaml(data: dict[str, Any], target: Path) -> Path:
    """Atomically write `config/settings.yaml` cleanly without truncating on error."""
    target.parent.mkdir(parents=True, exist_ok=True)
    header = (
        "# Simmer & Cut Studio — local configuration (git-ignored)\n"
        "# Generated/updated by scripts/setup_wizard.py\n\n"
    )
    dumped = yaml.safe_dump(data, sort_keys=False, allow_unicode=True, default_flow_style=False)
    with tempfile.NamedTemporaryFile(
        mode="w",
        encoding="utf-8",
        dir=str(target.parent),
        prefix=".settings_",
        suffix=".tmp",
        delete=False,
    ) as tf:
        tf.write(header + dumped)
        tmp_path = Path(tf.name)
    try:
        os.replace(tmp_path, target)
    except Exception:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
        raise
    settings.reload_settings()
    return target


def print_doctor_report() -> int:
    """Print a clean System Doctor readiness report and return 0 if core studio deps exist."""
    doc = studio_review.run_system_doctor()
    ff = doc["ffmpeg"]
    fw = doc["faster_whisper"]
    llm = doc["llm"]
    tg = doc["telegram"]
    st = doc["storage"]
    ig = doc["instagram"]
    yt = doc.get("youtube") or {}
    tt = doc.get("tiktok") or {}
    n8n = doc.get("n8n") or {}
    assets = doc["assets"]

    sk = doc["skills"]
    sk_installed = int(sk.get("installed_count", 0))
    sk_total = int(sk.get("equipped_count", 0))
    sk_missing = sk.get("missing_ids") or []
    sk_all_ok = bool(sk.get("all_installed", sk_total > 0 and sk_installed == sk_total))
    sk_detail = (
        f"{sk_installed}/{sk_total} SKILL.md installed across 5 agents"
        if sk_all_ok
        else f"{sk_installed}/{sk_total} installed (missing: {', '.join(sk_missing[:4])}{'...' if len(sk_missing) > 4 else ''})"
    )

    rows = [
        ("Python Runtime", "OK", f"v{doc['python_version']}"),
        ("FFmpeg", "OK" if ff["ok"] else "MISSING", str(ff.get("source")) if ff["ok"] else "Install FFmpeg on PATH"),
        ("faster-whisper", "OK" if fw["ok"] else "WARN", "Ready" if fw["ok"] else "Using EDL hybrid captions"),
        ("LLM Brain", "OK" if llm["ready"] else "WARN", f"provider={llm['provider']}, gemini_key={'set' if llm['gemini_key_set'] else 'unset'}"),
        ("Telegram Bot", "OK" if tg["configured"] else "WARN", "Configured" if tg["configured"] else "Set telegram.bot_token & telegram.chat_id"),
        ("Media Storage", "OK" if st["configured"] else "WARN", f"provider={st['provider']} ({'ready' if st['configured'] else 'credentials needed'})"),
        ("Instagram API", "OK" if ig["configured"] else "WARN", f"{ig['graph_api_version']} ({'ready' if ig['configured'] else 'dry-run mode until set'})"),
        ("YouTube Shorts", "OK" if yt.get("configured") else "WARN", f"enabled={'yes' if yt.get('enabled') else 'no'} ({'ready' if yt.get('configured') else 'optional / unset'})"),
        ("TikTok API v2", "OK" if tt.get("configured") else "WARN", f"enabled={'yes' if tt.get('enabled') else 'no'} ({'ready' if tt.get('configured') else 'optional / unset'})"),
        ("n8n Bridge", "OK" if n8n.get("ready") else "WARN", str(n8n.get("detail") or "optional / unset")),
        ("Skill Library", "OK" if sk_all_ok else "WARN", sk_detail),
        ("Daily Sidecar", "OK" if doc["sidecar"]["installed"] else "WARN", "Installed" if doc["sidecar"]["installed"] else "Run scripts/install_sidecar.ps1"),
        (
            "Studio Content",
            "OK",
            f"creators={assets['creators_count']} ideas={assets['ideas_count']} inbox={assets['inbox_projects']} outputs={assets['output_projects']}",
        ),
    ]

    print("\n=== SIMMER & CUT STUDIO — SYSTEM DOCTOR ===")
    print(f"Settings file: {paths.SETTINGS_FILE} ({'exists' if paths.SETTINGS_FILE.is_file() else 'using defaults'})")
    print("-" * 78)
    for label, status, detail in rows:
        print(f"  [{status:<7}] {label:<16} | {detail}")
    print("-" * 78)
    print(
        f"  Offline Render Ready: {'YES' if doc['ready_offline'] else 'NO'}  |  "
        f"Live IG Publish Ready: {'YES' if doc['ready_live_publish'] else 'NO'}\n"
    )
    return 0 if doc["ready_offline"] else 1


def _prompt_key(data: dict[str, Any], dot_key: str, label: str, *, hint: str = "") -> None:
    cur = get_dotted(data, dot_key, "")
    shown = mask_secret(dot_key, cur) if is_secret_key(dot_key) else (str(cur) if cur != "" else "(unset)")
    prompt_line = f"  {label} [{shown}]"
    if hint:
        prompt_line += f" ({hint})"
    while True:
        raw = input(f"{prompt_line}: ").strip()
        if not raw:
            return
        if raw == "-":
            set_dotted(data, dot_key, "")
            return
        try:
            validated = validate_setting(dot_key, raw)
            set_dotted(data, dot_key, validated)
            return
        except ValueError as exc:
            print(f"    ! {exc}")


def run_interactive_wizard(target: Path) -> int:
    data = load_yaml_with_defaults(target)
    print("\n=== SIMMER & CUT STUDIO — SETUP WIZARD ===")
    print(f"Config target: {target}")
    print("Press Enter to keep existing value, or '-' to clear a field.\n")

    print("[1/6] Studio & Production Mode")
    _prompt_key(data, "studio.audio_mode", "Audio mode", hint="asmr_bgm | voiceover_bgm | tts_bgm")
    _prompt_key(data, "editor.caption_style", "Caption style", hint="karaoke | classic")
    _prompt_key(data, "studio.publish_window.mode", "Publish mode", hint="scheduled | immediate | approval")

    print("\n[2/6] AI Brain (Gemini / Ollama / LM Studio)")
    _prompt_key(data, "llm.provider", "LLM provider", hint="auto | gemini | ollama | lmstudio | offline")
    _prompt_key(data, "gemini.api_key", "Gemini API key")

    print("\n[3/6] Two-Way Telegram Bot")
    _prompt_key(data, "telegram.bot_token", "Telegram Bot Token")
    _prompt_key(data, "telegram.chat_id", "Authorized numeric Chat ID")

    print("\n[4/6] Temporary Public Media Bucket (Cloudflare R2 or Supabase)")
    _prompt_key(data, "storage.provider", "Storage provider", hint="r2 | supabase")
    if get_dotted(data, "storage.provider", "r2") == "supabase":
        _prompt_key(data, "storage.supabase.url", "Supabase Project URL")
        _prompt_key(data, "storage.supabase.service_key", "Supabase Service Key")
        _prompt_key(data, "storage.supabase.bucket", "Supabase Bucket")
    else:
        _prompt_key(data, "storage.r2.account_id", "R2 Account ID")
        _prompt_key(data, "storage.r2.access_key_id", "R2 Access Key ID")
        _prompt_key(data, "storage.r2.secret_access_key", "R2 Secret Access Key")
        _prompt_key(data, "storage.r2.bucket", "R2 Bucket")
        _prompt_key(data, "storage.r2.public_base_url", "R2 Public Base URL")

    print("\n[5/6] Meta Instagram Graph API")
    _prompt_key(data, "instagram.ig_user_id", "Instagram Business/Creator User ID")
    _prompt_key(data, "instagram.access_token", "Instagram Long-Lived Access Token")

    print("\n[6/6] Virtual Office Server")
    _prompt_key(data, "office.api_port", "API Port", hint="default 8765")

    print("\n[6B] Multi-Platform Distribution (YouTube Shorts & TikTok)")
    _prompt_key(data, "youtube.enabled", "Enable YouTube Shorts", hint="true | false")
    _prompt_key(data, "youtube.client_id", "YouTube OAuth Client ID")
    _prompt_key(data, "youtube.client_secret", "YouTube OAuth Client Secret")
    _prompt_key(data, "youtube.refresh_token", "YouTube OAuth Refresh Token")
    _prompt_key(data, "youtube.privacy_status", "YouTube Privacy", hint="public | unlisted | private")
    _prompt_key(data, "tiktok.enabled", "Enable TikTok API v2", hint="true | false")
    _prompt_key(data, "tiktok.access_token", "TikTok Access Token")
    _prompt_key(data, "tiktok.open_id", "TikTok Open ID")
    _prompt_key(data, "tiktok.privacy_level", "TikTok Privacy", hint="PUBLIC_TO_EVERYONE | MUTUAL_FOLLOW_FRIENDS | SELF_ONLY | FOLLOWER_OF_CREATOR")
    _prompt_key(data, "tiktok.disable_duet", "Disable TikTok Duet", hint="true | false")
    _prompt_key(data, "tiktok.disable_stitch", "Disable TikTok Stitch", hint="true | false")
    _prompt_key(data, "tiktok.disable_comment", "Disable TikTok Comments", hint="true | false")

    print("\n[6C] n8n Workflow Bridge (Optional Hybrid Automation)")
    _prompt_key(data, "n8n.enabled", "Enable n8n Bridge", hint="true | false")
    _prompt_key(data, "n8n.base_url", "n8n Base URL", hint="default http://127.0.0.1:5678")
    _prompt_key(data, "n8n.webhook_url", "n8n Outbound Webhook URL")
    _prompt_key(data, "n8n.webhook_secret", "n8n Outbound HMAC Secret")
    _prompt_key(data, "n8n.inbound_token", "n8n Inbound X-Simmer-Token")
    _prompt_key(data, "n8n.timeout_sec", "n8n HTTP Timeout (sec)", hint="1..30, default 5")

    save_settings_yaml(data, target)
    print(f"\nSaved configuration atomically to {target}")
    if target.resolve() == paths.SETTINGS_FILE.resolve():
        return print_doctor_report()
    return 0


def _cli(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(prog="python scripts/setup_wizard.py")
    ap.add_argument("--check", action="store_true", help="Run System Doctor readiness report without editing files")
    ap.add_argument("--non-interactive", action="store_true", help="Apply --set key=value edits without prompting")
    ap.add_argument("--set", action="append", default=[], metavar="SECTION.KEY=VALUE", help="Setting override")
    ap.add_argument("--config", type=Path, default=paths.SETTINGS_FILE, help="Target YAML file path")
    args = ap.parse_args(argv)

    if args.check:
        return print_doctor_report()

    if args.non_interactive:
        if not args.set:
            print("Error: --non-interactive requires at least one --set section.key=value", file=sys.stderr)
            return 2
        data = load_yaml_with_defaults(args.config)
        for item in args.set:
            if "=" not in item:
                print(f"Error: Invalid --set expression {item!r} (expected key=value)", file=sys.stderr)
                return 2
            k, v = item.split("=", 1)
            try:
                parsed = validate_setting(k, v)
                set_dotted(data, k.strip(), parsed)
            except ValueError as exc:
                print(f"Error: {exc}", file=sys.stderr)
                return 2
        saved = save_settings_yaml(data, args.config)
        print(
            json.dumps(
                {
                    "ok": True,
                    "config_path": str(saved),
                    "settings": sanitize_for_display(data),
                },
                indent=2,
                ensure_ascii=False,
            )
        )
        return 0

    return run_interactive_wizard(args.config)


if __name__ == "__main__":
    sys.exit(_cli(sys.argv[1:]))
