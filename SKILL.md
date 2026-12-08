---
name: genai-arabic-video-studio
description: Compile bilingual Arabic/English commercial ad briefs into Google Veo, Kling AI, and Runway video prompt packs, generate RTL Arabic SRT and Cairo-styled ASS subtitles with Unicode bidi protection (RLE/PDF/LRM) and 9:16 mobile safe zones, and build deterministic multi-aspect FFmpeg export filtergraphs (9:16, 1:1, 16:9) with Ken Burns motion, blurred pillarbox, subtitle burn-in, and voiceover music ducking. Use when automating Arabic commercial ads, Reels/Shorts/TikTok videos, RTL subtitles, or FFmpeg mastering commands.
license: MIT
metadata:
  author: Ibrahim Elghazaly (AI Solutions Lead @ ELARABY Group | Founder @ Learn AI Academy)
  version: "1.0.0"
  repository: https://github.com/madonamero8-ship-it/genai-arabic-video-studio
  homepage: https://tantajobs.com/projects
  youtube: https://www.youtube.com/@LearnAIAcademyAr
  tags:
    - genai-video
    - arabic-subtitles
    - rtl-ass-srt
    - google-veo
    - kling-ai
    - runway
    - ffmpeg
    - video-automation
---

# GenAI Arabic Video Studio

Zero-dependency Node.js CLI & library for end-to-end Arabic commercial ad and short-form video automation: structured storyboard compilation (`Veo` / `Kling AI` / `Runway` prompt packs), bidi-safe RTL Arabic `SRT` & `Cairo`-styled `ASS` subtitles, and deterministic multi-aspect `FFmpeg` commands (`9:16`, `1:1`, `16:9`).

## When to Use This Skill

Trigger this skill when the user wants to:
- Convert a structured commercial ad JSON brief into timed scenes, voiceover pacing checks, and ready-to-paste **Google Veo**, **Kling AI**, and **Runway** prompt packs.
- Generate **RTL Arabic `.srt` or `.ass` subtitles** that protect embedded English brand names, URLs, and international phone numbers from bidi reversal (`RLE \u202B`, `PDF \u202C`, `LRM \u200E`) and avoid TikTok/Reels/Shorts UI overlaps (`9:16` safe zones).
- Produce deterministic **FFmpeg mastering commands** for `9:16` (Reels/Shorts/TikTok), `1:1` (LinkedIn/Facebook), and `16:9` (YouTube) with Ken Burns animation, blurred pillarboxes, subtitle burn-in, and voiceover `sidechaincompress` audio ducking.

Do **not** invoke destructive FFmpeg overwrites without verifying output paths; `ffmpeg-cmd` outputs deterministic command specs first so agents or users can inspect them before execution.

## Prerequisites & Setup

- **Runtime:** Node.js `>= 20.0.0` (zero npm dependencies).
- **Optional runtime for rendering videos:** `ffmpeg` with `libass` and Arabic `Cairo` font installed (bundled in the included `Dockerfile`).
- **Verify tests:**
  ```bash
  npm test
  ```

## CLI Invocation

All commands run via `node src/cli.mjs <command> [options]`:

### 1. `storyboard` — Compile Ad Brief → Veo / Kling / Runway Prompt Pack

```bash
node src/cli.mjs storyboard --input <brief.json> [--format json|md] [--out <file>]
```

### 2. `subtitles` — Generate RTL Arabic SRT & Cairo ASS Subtitles

```bash
node src/cli.mjs subtitles \
  --input <brief-or-cues.json> \
  [--format srt|ass|both] \
  [--aspect 9:16|1:1|16:9] \
  [--out <output_dir>]
```

### 3. `ffmpeg-cmd` — Build Multi-Aspect FFmpeg Export Filtergraphs

```bash
node src/cli.mjs ffmpeg-cmd \
  --input <media_file> \
  [--aspect 9:16|1:1|16:9|all] \
  [--mode pillarbox|cover|kenburns] \
  [--motion zoom-in|zoom-out|pan-left|pan-right] \
  [--duration <seconds>] \
  [--subtitles <captions.ass|captions.srt>] \
  [--voiceover <vo.wav>] \
  [--music <soundtrack.mp3>] \
  [--output <out.mp4>] \
  [--json]
```

## Input & Output Schemas

### Input Brief Schema (`examples/learn_ai_ad_brief.json`)
JSON object containing `campaignTitle`, `brand`, `language`, `aspectRatio`, `fps`, `targetPlatforms`, `visualStyle`, `brandColors`, `audioDirection`, and `scenes[]` (each with `id`, `beat`, `durationSec`, `visualPrompt`, `camera`, `lighting`, `mood`, `onScreenTextAr`, `voiceoverAr`, and optional `voiceoverEn`).

### Output Schemas
- `storyboard --format json`: Validated timeline with cumulative `startSec`/`endSec`, Arabic voiceover words-per-second pacing warnings, and per-scene `prompts: { veo, kling, runway }`.
- `subtitles --out <dir>`: JSON summary `{ "cuesCount": N, "aspectRatio": "9:16", "files": [".../subtitles_9x16.srt", ".../subtitles_9x16.ass"] }`.
- `ffmpeg-cmd --json`: Deterministic object(s) containing `aspectRatio`, `resolution`, `platforms`, `filterComplex`, and ready-to-run `command`.

## Operational Guardrails

1. **Strict Brief Validation:** `compileStoryboard` rejects malformed briefs or invalid scene durations and flags overly dense Arabic voiceover segments before rendering starts.
2. **Bidi-Safe Arabic Captions:** Every Arabic line is wrapped in `RLE (\u202B) ... PDF (\u202C)` and embedded LTR tokens (brand names, URLs, international phone numbers) are isolated with `LRM (\u200E)` so punctuation and phone numbers never invert.
3. **9:16 Mobile Safe Zones:** Caps lines at `<= 26` characters (`max 2 lines/cue`) and applies elevated bottom/right ASS margins (`MarginV: 340`, `MarginR: 130`) to keep text clear of vertical video overlays.
4. **Dry Command Generation:** `ffmpeg-cmd` generates commands without mutating media files directly; inspect `--json` output before running `ffmpeg`.

## Concrete Examples

```bash
# 1. Compile sample 30s Arabic commercial brief into Markdown production sheet
node src/cli.mjs storyboard --input examples/learn_ai_ad_brief.json --format md

# 2. Export 9:16 RTL Arabic SRT + Cairo Bold ASS subtitles
node src/cli.mjs subtitles \
  --input examples/learn_ai_ad_brief.json \
  --format both \
  --aspect 9:16 \
  --out output/subtitles

# 3. Generate deterministic FFmpeg commands for all 3 aspect ratios (9:16, 1:1, 16:9) in JSON
node src/cli.mjs ffmpeg-cmd \
  --input raw_campaign.mp4 \
  --aspect all \
  --mode pillarbox \
  --subtitles output/subtitles/subtitles_9x16.ass \
  --voiceover arabic_vo.wav \
  --music soundtrack.mp3 \
  --json
```

## Author & Resources

- **Author:** Ibrahim Elghazaly (AI Solutions Lead @ ELARABY Group | Founder @ Learn AI Academy)
- **Website:** https://tantajobs.com
- **Projects Portfolio:** https://tantajobs.com/projects
- **YouTube (Learn AI Academy Arabic):** https://www.youtube.com/@LearnAIAcademyAr
- **Repository:** https://github.com/madonamero8-ship-it/genai-arabic-video-studio
