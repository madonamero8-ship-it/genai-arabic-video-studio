# 🎬 GenAI Arabic Video Studio — Commercial Ad & Short-Form Automation Toolkit

### منصة وأدوات أتمتة الإعلانات التجارية والفيديوهات العربية القصيرة بالذكاء الاصطناعي — ستوري بورد (Veo / Kling / Runway) + ترجمة عربية RTL احترافية + تصدير FFmpeg متعدد المقاسات

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![Zero Dependencies](https://img.shields.io/badge/Dependencies-Zero-brightgreen.svg)](#project-structure)
[![FFmpeg Ready](https://img.shields.io/badge/FFmpeg-Multi--Aspect-007808?logo=ffmpeg&logoColor=white)](#ffmpeg-multi-aspect-exporter)
[![Learn AI Academy](https://img.shields.io/badge/AI%20Media%20Production-tantajobs.com-FF6B00)](https://tantajobs.com/learn/ai-media-production)

> **Built & Maintained by Eng. Ibrahim Elghazaly (م. إبراهيم الغزالي)**  
> **AI Solutions Lead @ ELARABY Group | Founder @ Learn AI Academy**  
> 🎥 [AI Media Production Track](https://tantajobs.com/learn/ai-media-production) · 🌐 [tantajobs.com](https://tantajobs.com) · 🏢 [Services](https://tantajobs.com/services) · 🎓 [Workshops](https://tantajobs.com/workshops) · 💬 [WhatsApp: +20 109 803 0332](https://wa.me/201098030332)

---

## 🚀 What This Toolkit Solves | ما الذي يحله هذا المشروع؟

Producing high-converting Arabic commercial ads and Reels/Shorts with **Google Veo**, **Kling AI**, and **Runway** hits three recurring production bottlenecks:
1. **Inconsistent prompts across AI video engines** — rewriting camera moves, lighting, and timing manually for Veo vs. Kling vs. Runway.
2. **Broken Arabic subtitles** — punctuation jumping to the wrong side, reversed international phone numbers (`+20 109 803 0332`), and captions colliding with TikTok/Reels/Shorts bottom UI overlays.
3. **Repetitive multi-aspect FFmpeg mastering** — exporting crisp `9:16`, `1:1`, and `16:9` variants with smooth Ken Burns motion, blurred pillarboxes, Arabic subtitle burn-in, and broadcast-grade voice-over music ducking.

**`genai-arabic-video-studio`** solves all three with a **zero-dependency Node.js CLI & library**:

<div dir="rtl">

### باختصار بالعربية
أداة إنتاجية مفتوحة المصدر لتحويل **فكرة إعلان تجاري عربي (Brief)** إلى خط إنتاج فيديو متكامل خلال ثوانٍ:
- **مُترجم الستوري بورد (`src/storyboard.mjs`)**: يتحقق من السيناريو، يحسب التوقيت التراكمي وسرعة التعليق الصوتي العربي، ويولّد حِزم برومبت احترافية مخصصة لكل من **Google Veo** و **Kling AI** و **Runway**.
- **محرك الترجمة العربية الاحترافية (`src/subtitles.mjs`)**: يولّد ملفات **SRT** و **ASS** بخط **Cairo Bold** مع معالجة دقيقة لرموز الاتجاه الثنائي (`RLE / PDF / LRM`) لحماية الأرقام والأسماء الإنجليزية من الانقلاب، وتقسيم سطور مخصص لمنطقة الأمان على الموبايل (`9:16 Safe Zones`).
- **مُنشئ أوامر FFmpeg متعدد المقاسات (`src/ffmpegBuilder.mjs`)**: يبني Filtergraphs جاهزة لمقاسات **9:16** (Reels/Shorts/TikTok) و **1:1** (LinkedIn/Facebook) و **16:9** (YouTube) مع حركة **Ken Burns** للصور الثابتة، خلفية ضبابية (`boxblur`)، حرق الترجمة العربية، وخفض الموسيقى تلقائياً أثناء التعليق الصوتي (`sidechaincompress`).

</div>

---

## 🏗️ Production Pipeline

```mermaid
flowchart LR
    Brief["Bilingual Ad Brief\n(examples/learn_ai_ad_brief.json)"] --> SB["Storyboard Compiler\n(src/storyboard.mjs)"]
    SB --> Prompts["Prompt Packs\nGoogle Veo · Kling AI · Runway"]
    SB --> Subs["RTL Subtitle Engine\n(src/subtitles.mjs)\nRLE/LRM + Cairo ASS/SRT"]
    Prompts --> Clips["Generated Video Clips\nor Still Frames"]
    Clips --> FF["FFmpeg Builder\n(src/ffmpegBuilder.mjs)\nKen Burns · Blur Pillarbox · Ducking"]
    Subs --> FF
    FF --> Exports["Multi-Aspect Masters\n9:16 · 1:1 · 16:9"]
```

---

## ⚡ Quick Start

```bash
git clone https://github.com/madonamero8-ship-it/genai-arabic-video-studio.git
cd genai-arabic-video-studio

# Run the complete automated test suite (no npm install required — zero dependencies!)
npm test
```

---

## 💻 CLI Usage & Examples

### 1. Compile Commercial Brief → Storyboard & Veo / Kling / Runway Prompt Pack

```bash
# Output human-readable Markdown production sheet
node src/cli.mjs storyboard --input examples/learn_ai_ad_brief.json --format md

# Output structured JSON storyboard to a file
node src/cli.mjs storyboard --input examples/learn_ai_ad_brief.json --format json --out output/storyboard.json
```

### 2. Generate RTL Arabic SRT & Cairo-Styled ASS Subtitles (9:16 Safe Zones)

```bash
# Generate both .srt and .ass files formatted with Unicode RLE/PDF/LRM and Cairo Bold safe zones
node src/cli.mjs subtitles \
  --input examples/learn_ai_ad_brief.json \
  --format both \
  --aspect 9:16 \
  --out output/subtitles
```

Key RTL & Mobile Safe-Zone details built into `src/subtitles.mjs`:
- Wraps Arabic lines in **RLE (`\u202B`) ... PDF (`\u202C`)** and shields embedded LTR brand names, URLs, and international numbers (e.g., `Learn AI Academy`, `tantajobs.com`, `+20 109 803 0332`) with **LRM (`\u200E`)** markers.
- Automatically segments scene voiceover proportionally by word count into mobile-readable chunks (`<= 26 chars/line`, max `2 lines/cue` on `9:16`).
- Applies elevated bottom margin (`MarginV: 340`) and right-edge clearance (`MarginR: 130`) in ASS styles so captions stay clear of Reels, Shorts, and TikTok overlay buttons.

### 3. Build Multi-Aspect FFmpeg Export Commands (`9:16`, `1:1`, `16:9`)

```bash
# Generate all 3 platform exports with blurred pillarbox, ASS burn-in, and voice-over music ducking
node src/cli.mjs ffmpeg-cmd \
  --input raw_campaign.mp4 \
  --aspect all \
  --mode pillarbox \
  --subtitles output/subtitles/subtitles_9x16.ass \
  --voiceover arabic_vo.wav \
  --music soundtrack.mp3

# Animate a still GenAI storyboard frame with smooth Ken Burns zoom-in for 6 seconds (9:16)
node src/cli.mjs ffmpeg-cmd \
  --input hero_frame.png \
  --aspect 9:16 \
  --mode kenburns \
  --motion zoom-in \
  --duration 6 \
  --output output/scene_01_kenburns.mp4
```

### 4. Docker Usage (Includes FFmpeg + Arabic Fonts)

```bash
docker build -t genai-arabic-video-studio .
docker run --rm -v "$(pwd)/examples:/data" genai-arabic-video-studio \
  storyboard --input /data/learn_ai_ad_brief.json --format md
```

---

## 📂 Project Structure

```text
genai-arabic-video-studio/
├── src/
│   ├── storyboard.mjs        # Ad brief schema validator, pacing analyzer & Veo/Kling/Runway prompt packs
│   ├── subtitles.mjs         # RTL Arabic SRT & Cairo-styled ASS generator with RLE/LRM & safe zones
│   ├── ffmpegBuilder.mjs     # Deterministic 9:16 / 1:1 / 16:9 filtergraphs (Ken Burns, blur, sidechain ducking)
│   └── cli.mjs               # Runnable CLI (storyboard, subtitles, ffmpeg-cmd)
├── examples/
│   └── learn_ai_ad_brief.json # Realistic 30s Arabic commercial brief for Learn AI Academy
├── tests/
│   └── studio.test.mjs       # Automated node:test suite (unit + CLI end-to-end)
├── SKILL.md                  # Standard AI Agent Skill spec (Claude Code / Cursor / Codex / Agensi.io)
├── Dockerfile                # Node + FFmpeg + Arabic fontconfig container
└── package.json
```

---

## 🤖 Use as an AI Agent Skill (`SKILL.md`)

This repository ships with a standard [`SKILL.md`](SKILL.md) definition compatible with **Claude Code**, **Cursor**, **OpenAI Codex**, **Antigravity**, and **Agensi.io**.

```bash
# Install into your local skills directory
git clone https://github.com/madonamero8-ship-it/genai-arabic-video-studio.git \
  ~/.claude/skills/genai-arabic-video-studio
```

Agents reading [`SKILL.md`](SKILL.md) can compile Arabic commercial briefs into Veo/Kling/Runway prompt packs, export bidi-safe RTL SRT/ASS subtitles, and generate deterministic 9:16 / 1:1 / 16:9 FFmpeg mastering commands.

---

## 👨‍🏫 Learn AI Media Production & Commercial Video Automation

Want to master **AI commercial filmmaking, Google Veo, Kling AI, Runway, Arabic voice cloning, and automated marketing video pipelines** hands-on?

**Ibrahim Elghazaly (م. إبراهيم الغزالي)**  
**AI Solutions Lead @ ELARABY Group | Founder @ Learn AI Academy**

- 🌐 **Official Website**: https://tantajobs.com
- 🧩 **Projects Portfolio**: https://tantajobs.com/projects
- 📺 **YouTube (Learn AI Academy Arabic)**: https://www.youtube.com/@LearnAIAcademyAr
- 🎥 **AI Media Production Track**: https://tantajobs.com/learn/ai-media-production
- 🎓 **Live Online Workshops**: https://tantajobs.com/workshops
- 🏢 **Done-For-You Enterprise AI Solutions**: https://tantajobs.com/services
- 💬 **International WhatsApp**: [+20 109 803 0332](https://wa.me/201098030332)
- 💼 **LinkedIn (Personal)**: https://www.linkedin.com/in/ibrahim-elghazaly-ai/
- 🏛️ **LinkedIn (Learn AI Academy)**: https://www.linkedin.com/company/learn-ai-academy-online/
- 📘 **Facebook**: https://www.facebook.com/Learn.AI.Academy

## 📄 License

Released under the [MIT License](LICENSE).
