# assets/sfx/

Transition sound effects (180ms mono 48kHz WAV cues) used at EDL cut joins when enabled in Brand Kit (`config/brand_kit.json`).

Supported built-in synthesized styles (generated deterministically offline via Python stdlib `wave` — no downloads required):
- `whoosh_sizzle`: soft filtered kitchen-sizzle sweep
- `crisp_pop`: clean percussive pop transition
- `subtle_chime`: warm minimal bell chime

You can also place custom `.wav` files here matching a style name (`whoosh_sizzle.wav`, `crisp_pop.wav`, `subtle_chime.wav`) to override the synthesized cue.
