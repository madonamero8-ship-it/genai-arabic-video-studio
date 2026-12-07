import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  compileStoryboard,
  formatStoryboardMarkdown,
  StoryboardValidationError,
} from "../src/storyboard.mjs";
import {
  UNICODE_RLE,
  UNICODE_PDF,
  UNICODE_LRM,
  formatSrtTimestamp,
  formatAssTimestamp,
  applyRtlBidiFormatting,
  wrapSubtitleLines,
  buildCuesFromStoryboard,
  generateSrt,
  generateAss,
} from "../src/subtitles.mjs";
import { buildFfmpegExport, buildMultiAspectBundle } from "../src/ffmpegBuilder.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const EXAMPLE_BRIEF_PATH = path.join(REPO_ROOT, "examples", "learn_ai_ad_brief.json");
const CLI_PATH = path.join(REPO_ROOT, "src", "cli.mjs");

// ============================================================================
// 1. Storyboard Validation & Multi-Engine Prompt Compilation Tests
// ============================================================================

test("storyboard compiles bilingual Learn AI Academy brief with Veo, Kling & Runway prompt packs", () => {
  const brief = JSON.parse(fs.readFileSync(EXAMPLE_BRIEF_PATH, "utf8"));
  const compiled = compileStoryboard(brief);

  assert.equal(compiled.brand, "Learn AI Academy");
  assert.equal(compiled.aspectRatio, "9:16");
  assert.equal(compiled.resolution, "1080x1920");
  assert.equal(compiled.scenes.length, 5);
  assert.equal(compiled.totalDurationSec, 30);
  assert.equal(compiled.totalFrames, 900);

  // Verify cumulative timecodes across scenes
  assert.equal(compiled.scenes[0].startSec, 0);
  assert.equal(compiled.scenes[0].endSec, 5);
  assert.equal(compiled.scenes[0].timecodeStart, "00:00:00.000");
  assert.equal(compiled.scenes[0].timecodeEnd, "00:00:05.000");
  assert.equal(compiled.scenes[4].startSec, 24);
  assert.equal(compiled.scenes[4].endSec, 30);

  // Verify all 3 GenAI video engine prompt packs are generated cleanly
  for (const scene of compiled.scenes) {
    assert.equal(scene.prompts.veo.model, "veo-3");
    assert.match(scene.prompts.veo.prompt, /Camera:/);
    assert.equal(scene.prompts.kling.aspectRatio, "9:16");
    assert.ok(scene.prompts.kling.negativePrompt.includes("garbled Arabic"));
    assert.equal(scene.prompts.runway.ratio, "768:1280");
    assert.ok(scene.prompts.runway.textPrompt.length > 30);
  }

  // Verify Markdown sheet formatting
  const md = formatStoryboardMarkdown(compiled);
  assert.match(md, /Google Veo Prompt/);
  assert.match(md, /Kling AI Prompt/);
  assert.match(md, /Runway Prompt/);
});

test("storyboard rejects invalid briefs and flags overly fast Arabic voiceover pacing", () => {
  assert.throws(
    () =>
      compileStoryboard({
        campaignTitle: "Bad",
        brand: "X",
        aspectRatio: "4:3",
        scenes: [],
      }),
    (err) => err instanceof StoryboardValidationError && err.errors.length >= 2
  );

  // Fast Arabic script inside a short 2-second scene triggers pacing warning
  const fastCompiled = compileStoryboard({
    campaignTitle: "Fast Pacing Test",
    brand: "Learn AI Academy",
    aspectRatio: "9:16",
    scenes: [
      {
        id: "fast_hook",
        durationSec: 2,
        visualPrompt: "Dynamic studio product close-up with cinematic rim light",
        camera: "dolly-in",
        voiceoverAr: "هذا نص عربي طويل جداً لمشهد مدته ثانيتان فقط لقياس سرعة الإلقاء الصوتي بدقة",
      },
    ],
  });
  assert.equal(fastCompiled.pacingWarnings.length, 1);
  assert.match(fastCompiled.pacingWarnings[0], /fast_hook/);
});

// ============================================================================
// 2. RTL Arabic SRT & ASS Subtitle Engine Tests
// ============================================================================

test("subtitles engine formats SRT/ASS timestamps, applies RLE/PDF/LRM bidi marks, and wraps for 9:16 safe zones", () => {
  assert.equal(formatSrtTimestamp(65.25), "00:01:05,250");
  assert.equal(formatAssTimestamp(65.25), "0:01:05.25");

  // Mixed Arabic + URL + international WhatsApp phone number
  const mixed = "تواصل مع Learn AI Academy عبر tantajobs.com أو +20 109 803 0332";
  const formatted = applyRtlBidiFormatting(mixed);
  assert.ok(formatted.startsWith(UNICODE_RLE), "RTL line must start with RLE (\\u202B)");
  assert.ok(formatted.endsWith(UNICODE_PDF), "RTL line must end with PDF (\\u202C)");
  assert.ok(
    formatted.includes(`${UNICODE_LRM}Learn AI Academy${UNICODE_LRM}`),
    "Embedded Latin brand name must be shielded by LRM marks"
  );
  assert.ok(
    formatted.includes(`${UNICODE_LRM}+20 109 803 0332${UNICODE_LRM}`),
    "International phone number must be shielded by LRM marks"
  );

  // Mobile 9:16 safe-zone wrapping
  const longArabic =
    "في ورش Learn AI Academy العملية هتتعلم بناء خط إنتاج كامل من الفكرة والسكريبت لحد الفيديو النهائي";
  const wrapped = wrapSubtitleLines(longArabic, 26);
  assert.ok(wrapped.length >= 3);
  for (const line of wrapped) {
    // Allow slight overflow only when a single token exceeds maxCharsPerLine
    assert.ok(line.length <= 28, `Line exceeded safe zone width: "${line}" (${line.length})`);
  }

  // Generate full SRT and ASS from example brief
  const brief = JSON.parse(fs.readFileSync(EXAMPLE_BRIEF_PATH, "utf8"));
  const compiled = compileStoryboard(brief);
  const cues = buildCuesFromStoryboard(compiled, { aspectRatio: "9:16" });
  assert.ok(cues.length >= 5);
  for (const cue of cues) {
    assert.ok(cue.lines.length <= 2, "Each mobile 9:16 cue must contain at most 2 lines");
    assert.ok(cue.endSec > cue.startSec);
  }

  const srt = generateSrt(cues, { aspectRatio: "9:16" });
  assert.match(srt, /^1\n00:00:00,000 --> 00:00:\d{2},\d{3}\n/);
  assert.ok(srt.includes(UNICODE_RLE));
  assert.ok(srt.includes(UNICODE_PDF));

  const ass = generateAss(cues, { aspectRatio: "9:16", title: compiled.campaignTitle });
  assert.match(ass, /PlayResX: 1080/);
  assert.match(ass, /PlayResY: 1920/);
  assert.match(ass, /Style: ArabicDefault,Cairo,58,/);
  assert.match(ass, /,340,178$/m); // 9:16 safe-zone bottom margin 340 + Arabic encoding 178
  assert.match(ass, /Dialogue: 0,0:00:00\.00,/);
});

// ============================================================================
// 3. FFmpeg Multi-Aspect Filtergraph Builder Tests (9:16, 1:1, 16:9)
// ============================================================================

test("ffmpegBuilder generates deterministic filtergraphs for 9:16, 1:1, and 16:9 with Ken Burns, pillarbox, subtitles & ducking", () => {
  // Test multi-aspect bundle with blurred pillarbox, ASS burn-in, and voiceover music ducking
  const bundle = buildMultiAspectBundle({
    inputPath: "raw/campaign_master.mp4",
    mode: "pillarbox",
    subtitlePath: "out/captions_ar.ass",
    voiceoverPath: "audio/vo_arabic.wav",
    musicPath: "audio/upbeat_bed.mp3",
    outputDir: "exports",
  });

  assert.deepEqual(Object.keys(bundle), ["9:16", "1:1", "16:9"]);

  assert.equal(bundle["9:16"].resolution, "1080x1920");
  assert.equal(bundle["1:1"].resolution, "1080x1080");
  assert.equal(bundle["16:9"].resolution, "1920x1080");

  for (const [ratio, spec] of Object.entries(bundle)) {
    const [w, h] = spec.resolution.split("x");
    assert.ok(
      spec.filterComplex.includes(`scale=${w}:${h}:force_original_aspect_ratio=increase`),
      `${ratio} pillarbox background must scale to ${w}x${h}`
    );
    assert.ok(spec.filterComplex.includes("boxblur=20:5"), `${ratio} must apply blurred pillarbox`);
    assert.ok(spec.filterComplex.includes("overlay=(W-w)/2:(H-h)/2"), `${ratio} must center overlay`);
    assert.ok(spec.filterComplex.includes("ass='out/captions_ar.ass'"), `${ratio} must burn in ASS subtitles`);
    assert.ok(
      spec.filterComplex.includes("sidechaincompress=threshold=0.03:ratio=8"),
      `${ratio} must include voice-over sidechaincompress music ducking`
    );
    assert.ok(spec.filterComplex.includes("amix=inputs=2"), `${ratio} must mix VO + ducked music`);
    assert.ok(spec.args.includes("-stream_loop"), "Music input should loop cleanly");
    assert.ok(spec.args.includes("libx264") && spec.args.includes("yuv420p"));
  }

  // Test Ken Burns zoompan mode for still AI frames
  const kbJob = buildFfmpegExport({
    inputPath: "frames/scene_01.png",
    aspectRatio: "9:16",
    mode: "kenburns",
    kenBurnsMotion: "zoom-in",
    durationSec: 6,
    fps: 30,
    subtitlePath: "out/scene_01.srt",
  });
  assert.ok(kbJob.args.includes("-loop") && kbJob.args.includes("1"));
  assert.match(kbJob.filterComplex, /zoompan=.*:d=180:s=1080x1920:fps=30/);
  assert.match(kbJob.filterComplex, /subtitles='out\/scene_01\.srt':force_style='FontName=Cairo/);
});

// ============================================================================
// 4. End-to-End CLI Tests (storyboard, subtitles, ffmpeg-cmd)
// ============================================================================

test("CLI runs storyboard, subtitles, and ffmpeg-cmd end-to-end", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "arabic-video-studio-"));
  try {
    // 1. storyboard command
    const sbJson = execFileSync(
      process.execPath,
      [CLI_PATH, "storyboard", "--input", EXAMPLE_BRIEF_PATH, "--format", "json"],
      { encoding: "utf8" }
    );
    const parsedSb = JSON.parse(sbJson);
    assert.equal(parsedSb.scenes.length, 5);
    assert.equal(parsedSb.totalDurationSec, 30);

    // 2. subtitles command writing both .srt and .ass files
    const subOut = execFileSync(
      process.execPath,
      [
        CLI_PATH,
        "subtitles",
        "--input",
        EXAMPLE_BRIEF_PATH,
        "--format",
        "both",
        "--aspect",
        "9:16",
        "--out",
        tmpDir,
      ],
      { encoding: "utf8" }
    );
    const subMeta = JSON.parse(subOut);
    assert.equal(subMeta.files.length, 2);
    assert.ok(fs.existsSync(path.join(tmpDir, "subtitles_9x16.srt")));
    assert.ok(fs.existsSync(path.join(tmpDir, "subtitles_9x16.ass")));

    // 3. ffmpeg-cmd command outputting all 3 aspect ratios in JSON
    const ffJson = execFileSync(
      process.execPath,
      [
        CLI_PATH,
        "ffmpeg-cmd",
        "--input",
        "master.mp4",
        "--aspect",
        "all",
        "--mode",
        "pillarbox",
        "--subtitles",
        path.join(tmpDir, "subtitles_9x16.ass"),
        "--voiceover",
        "vo.wav",
        "--music",
        "bg.mp3",
        "--json",
      ],
      { encoding: "utf8" }
    );
    const ffBundle = JSON.parse(ffJson);
    assert.equal(ffBundle["9:16"].resolution, "1080x1920");
    assert.equal(ffBundle["1:1"].resolution, "1080x1080");
    assert.equal(ffBundle["16:9"].resolution, "1920x1080");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
