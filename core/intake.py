"""Studio Intake: the single code path for adding creators and ideas.

Telegram (/creator, /idea), the 3D office intake drawer, and manual JSON edits
all go through these functions, so every entry gets identical IDs, defaults,
dedupe and validation regardless of where it came from.

Manual edits may be minimal, e.g. appending just
    {"handle_or_url": "https://www.instagram.com/somecook/"}
to creators_watchlist.json. normalize_all() (run at the start of every scan)
fills in id/platform/status/etc. for such entries.
"""
from __future__ import annotations

import ipaddress
import re
from typing import Optional
from urllib.parse import urlparse

from core import paths
from core.jsonstore import locked_json, now_iso, read_json
from core.schemas import Creator, CreatorsDoc, Idea, IdeasDoc
from core.settings import get as setting

# ------------------------------------------------------------------ helpers
_PLATFORM_HOSTS = {
    "instagram.com": "instagram", "instagr.am": "instagram",
    "tiktok.com": "tiktok", "vm.tiktok.com": "tiktok",
    "youtube.com": "youtube", "youtu.be": "youtube",
}


_DOMAIN_LIKE = re.compile(r"^[\w-]+(\.[\w-]+)*\.[a-z]{2,}(/|$)", re.I)
_ALLOWED_SHORT_PREFIXES = ("ig:", "instagram:", "tt:", "tiktok:", "yt:", "youtube:")

MAX_CREATOR_LEN = 512
MAX_NOTE_LEN = 500
MAX_CONCEPT_LEN = 500
MAX_IDEA_NOTES_LEN = 2000


def _is_blocked_host(host: str) -> bool:
    h = (host or "").strip().lower().rstrip(".")
    if not h or h in {"localhost", "localhost.localdomain"} or h.endswith((".local", ".internal")):
        return True
    try:
        ip = ipaddress.ip_address(h)
    except ValueError:
        return False
    return (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )


def validate_creator_target(handle_or_url: str) -> str:
    """Validate creator handle/URL against bad schemes, CLI flags, and local/SSRF targets."""
    raw = str(handle_or_url or "").strip()
    if not raw:
        raise ValueError("Creator URL/handle is empty")
    if len(raw) > MAX_CREATOR_LEN:
        raise ValueError(f"Creator URL/handle exceeds {MAX_CREATOR_LEN} characters")
    if any(ch in raw for ch in ("\r", "\n", "\x00")):
        raise ValueError("Creator URL/handle contains invalid control characters")
    if raw.startswith("-"):
        raise ValueError("Creator URL/handle cannot start with '-'")
    if "://" in raw:
        parsed = urlparse(raw)
        if parsed.scheme.lower() not in {"http", "https"}:
            raise ValueError(f"Unsupported creator URL scheme: {parsed.scheme!r}")
    elif ":" in raw and not raw.lower().startswith(_ALLOWED_SHORT_PREFIXES):
        raise ValueError("Unsupported creator URL scheme; use http(s) or a social handle")

    u = _as_url(raw)
    if u is not None:
        if u.scheme.lower() not in {"http", "https"}:
            raise ValueError(f"Unsupported creator URL scheme: {u.scheme!r}")
        if _is_blocked_host(u.hostname or ""):
            raise ValueError(f"Blocked internal or loopback host in creator URL: {u.hostname!r}")
    return raw


def _as_url(s: str):
    """Parse s as a URL if it looks like one (with or without scheme), else None."""
    s = s.strip()
    if "://" in s:
        return urlparse(s)
    # "instagram.com/x" is a URL, but a dotted IG handle like "chef.budget" is not:
    # require a path, a www. prefix, or a known platform host.
    if _DOMAIN_LIKE.match(s):
        host = s.split("/", 1)[0].lower()
        bare = host[4:] if host.startswith("www.") else host
        if "/" in s or host.startswith("www.") or any(bare == h or bare.endswith("." + h) for h in _PLATFORM_HOSTS):
            return urlparse("https://" + s)
    return None


def detect_platform(handle_or_url: str) -> str:
    s = handle_or_url.strip()
    u = _as_url(s)
    if u is not None:
        host = u.netloc.lower()
        host = host[4:] if host.startswith("www.") else host
        for h, p in _PLATFORM_HOSTS.items():
            if host == h or host.endswith("." + h):
                return p
        return "other"
    # bare handles: "ig:@name", "tt:@name", or just "@name" (defaults to instagram)
    if s.lower().startswith(("tt:", "tiktok:")):
        return "tiktok"
    if s.lower().startswith(("yt:", "youtube:")):
        return "youtube"
    return "instagram"


def canonical_key(handle_or_url: str) -> str:
    """Dedupe key: platform + lowercase handle/path, ignoring scheme, www, query and trailing slash."""
    s = handle_or_url.strip()
    platform = detect_platform(s)
    u = _as_url(s)
    if u is not None:
        path = u.path.strip("/").lower()
        return f"{platform}:{path}"
    s = re.sub(r"^(ig|instagram|tt|tiktok|yt|youtube):", "", s, flags=re.I)
    return f"{platform}:{s.lstrip('@').lower()}"


def _next_id(prefix: str, existing: list[str]) -> str:
    nums = [int(m.group(1)) for x in existing if (m := re.fullmatch(rf"{prefix}-(\d+)", x or ""))]
    return f"{prefix}-{(max(nums) + 1 if nums else 1):03d}"


# ------------------------------------------------------------------ creators
def add_creator(handle_or_url: str, focus_note: str = "", added_via: str = "local") -> tuple[dict, bool]:
    """Add a reference creator. Returns (entry, created). Re-adding an existing
    creator re-activates it and updates the note instead of duplicating."""
    handle_or_url = validate_creator_target(handle_or_url)
    focus_note = (focus_note or "").strip()
    if len(focus_note) > MAX_NOTE_LEN:
        raise ValueError(f"Creator focus_note exceeds {MAX_NOTE_LEN} characters")
    key = canonical_key(handle_or_url)
    with locked_json(paths.CREATORS_FILE, {"version": 1, "creators": []}) as doc:
        doc.setdefault("creators", [])
        for c in doc["creators"]:
            if canonical_key(c.get("handle_or_url", "")) == key:
                c["status"] = "active"
                if focus_note:
                    c["focus_note"] = focus_note
                doc["updated_at"] = now_iso()
                return dict(c), False
        entry = Creator(
            id=_next_id("CR", [c.get("id") for c in doc["creators"]]),
            handle_or_url=handle_or_url,
            platform=detect_platform(handle_or_url),
            added_via=added_via,
            focus_note=focus_note,
            added_at=now_iso(),
        ).model_dump()
        doc["creators"].append(entry)
        doc["updated_at"] = now_iso()
        return entry, True


def set_creator_status(creator_id: str, status: str) -> Optional[dict]:
    with locked_json(paths.CREATORS_FILE, {"version": 1, "creators": []}) as doc:
        for c in doc.get("creators", []):
            if c.get("id", "").upper() == creator_id.upper():
                c["status"] = status
                doc["updated_at"] = now_iso()
                return dict(c)
    return None


def list_creators(status: Optional[str] = "active") -> list[dict]:
    doc = CreatorsDoc.model_validate(read_json(paths.CREATORS_FILE, {}) or {})
    return [c.model_dump() for c in doc.creators if status is None or c.status == status]


# ------------------------------------------------------------------ ideas
_SERIES_PAT = re.compile(r"\b(day\s*\d+|episode|ep\.?\s*\d+|series|challenge|part\s*\d+|get my girl)\b", re.I)
_BUDGET_WORDS = re.compile(r"\b(budget|cheap|affordable|under|per serving|broke|save|saving|student)\b", re.I)


def _cost_pattern() -> re.Pattern:
    cur = re.escape(setting("studio.currency", "RM"))
    return re.compile(rf"(?:{cur}|\$|£|€)\s?\d+(?:[.,]\d{{1,2}})?", re.I)


def categorize_idea(concept: str) -> str:
    """Cheap keyword categorizer. Elena may refine the category with Gemini later."""
    if _SERIES_PAT.search(concept):
        return "series_story"
    if _cost_pattern().search(concept) or _BUDGET_WORDS.search(concept):
        return "budget"
    return "quick_meal"


def add_idea(concept: str, notes: str = "", category: Optional[str] = None,
             added_via: str = "local") -> dict:
    concept = (concept or "").strip()
    notes = (notes or "").strip()
    if not concept:
        raise ValueError("Idea concept is empty")
    if len(concept) > MAX_CONCEPT_LEN:
        raise ValueError(f"Idea concept exceeds {MAX_CONCEPT_LEN} characters")
    if len(notes) > MAX_IDEA_NOTES_LEN:
        raise ValueError(f"Idea notes exceed {MAX_IDEA_NOTES_LEN} characters")
    cost = _cost_pattern().search(concept)
    with locked_json(paths.IDEAS_FILE, {"version": 1, "ideas": []}) as doc:
        doc.setdefault("ideas", [])
        entry = Idea(
            id=_next_id("IDEA", [i.get("id") for i in doc["ideas"]]),
            concept=concept,
            category=category or categorize_idea(concept),
            notes=notes,
            added_via=added_via,
            created_at=now_iso(),
        ).model_dump()
        if cost:
            entry["cost_hint"] = cost.group(0).replace(" ", "")
        doc["ideas"].append(entry)
        doc["updated_at"] = now_iso()
        return entry


def list_ideas(status: Optional[str] = "queued") -> list[dict]:
    doc = IdeasDoc.model_validate(read_json(paths.IDEAS_FILE, {}) or {})
    return [i.model_dump() for i in doc.ideas if status is None or i.status == status]


# ------------------------------------------------------------------ manual-edit normalization
def normalize_all() -> dict:
    """Fill defaults for hand-edited entries and validate both files.
    Returns {"creators_fixed": n, "ideas_fixed": n}. Raises ValueError on invalid data."""
    report = {"creators_fixed": 0, "ideas_fixed": 0}
    ts = now_iso()

    with locked_json(paths.CREATORS_FILE, {"version": 1, "creators": []}) as doc:
        items = doc.setdefault("creators", [])
        seen: set[str] = set()
        for c in list(items):
            fixed = False
            if isinstance(c, str):  # allow a bare URL string in the list
                items[items.index(c)] = c = {"handle_or_url": c}
                fixed = True
            if not c.get("handle_or_url"):
                raise ValueError(f"creators_watchlist.json: entry without handle_or_url: {c}")
            c["handle_or_url"] = validate_creator_target(c["handle_or_url"])
            key = canonical_key(c["handle_or_url"])
            if key in seen:
                items.remove(c)
                report["creators_fixed"] += 1
                continue
            seen.add(key)
            if not c.get("id"):
                c["id"] = _next_id("CR", [x.get("id") for x in items if isinstance(x, dict)])
                c.setdefault("added_at", ts)
                fixed = True
            c.setdefault("platform", detect_platform(c["handle_or_url"]))
            c.setdefault("added_via", "local")
            report["creators_fixed"] += fixed
        validated = CreatorsDoc.model_validate(doc)
        doc["creators"] = [x.model_dump() for x in validated.creators]
        if report["creators_fixed"]:
            doc["updated_at"] = ts

    with locked_json(paths.IDEAS_FILE, {"version": 1, "ideas": []}) as doc:
        items = doc.setdefault("ideas", [])
        for i in list(items):
            fixed = False
            if isinstance(i, str):
                items[items.index(i)] = i = {"concept": i}
                fixed = True
            if not i.get("concept"):
                raise ValueError(f"my_ideas.json: entry without concept: {i}")
            if not i.get("id"):
                i["id"] = _next_id("IDEA", [x.get("id") for x in items if isinstance(x, dict)])
                i.setdefault("created_at", ts)
                fixed = True
            i.setdefault("category", categorize_idea(i["concept"]))
            i.setdefault("added_via", "local")
            report["ideas_fixed"] += fixed
        validated = IdeasDoc.model_validate(doc)
        doc["ideas"] = [x.model_dump() for x in validated.ideas]
        if report["ideas_fixed"]:
            doc["updated_at"] = ts

    return report
