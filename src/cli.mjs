#!/usr/bin/env node
/**
 * GenAI Arabic Video Studio — CLI
 *
 * Commands:
 *   storyboard  Compile & validate bilingual commercial ad brief into Veo/Kling/Runway prompt pack
 *   subtitles   Generate RTL Arabic SRT and/or Cairo-styled ASS subtitles with mobile safe zones
 *   ffmpeg-cmd  Generate deterministic FFmpeg commands for 9:16, 1:1, 16:9 (or all) with ducking & burn-in
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { compileStoryboard, formatStoryboardMarkdown } from "./storyboard.mjs";
import { buildCuesFromStoryboard, generateSrt, generateAss } from "./subtitles.mjs";
import { buildFfmpegExport, buildMultiAspectBundle } from "./ffmpegBuilder.mjs";

const USAGE = `
GenAI Arabic Video Studio — Learn AI Academy (https://tantajobs.com/learn/ai-media-production)

Usage:
  arabic-video-studio <command> [options]

Commands:
  storyboard   --input <brief.json> [--format json|md] [--out <file>]
  subtitles    --input <brief-or-cues.json> [--format srt|ass|both] [--aspect 9:16|1:1|16:9] [--out <dir>]
  ffmpeg-cmd   --input <media> [--aspect 9:16|1:1|16:9|all] [--mode pillarbox|cover|kenburns]
               [--motion zoom-in|zoom-out|pan-left|pan-right] [--duration <sec>]
               [--subtitles <file.ass|file.srt>] [--voiceover <vo.wav>] [--music <bg.mp3>]
               [--output <out.mp4>] [--json]

Examples:
  node src/cli.mjs storyboard --input examples/learn_ai_ad_brief.json --format md
  node src/cli.mjs subtitles --input examples/learn_ai_ad_brief.json --format both --aspect 9:16
  node src/cli.mjs ffmpeg-cmd --input raw_ad.mp4 --aspect all --mode pillarbox --subtitles captions.ass --voiceover vo.wav --music bg.mp3
`.trim();

function parseFlags(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith("--")) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i += 1;
      }
    } else if (token === "-h") {
      flags.help = true;
    }
  }
  return flags;
}

function readJsonFile(filePath) {
  const abs = path.resolve(filePath);
  const raw = fs.readFileSync(abs, "utf8");
  return JSON.parse(raw);
}

function runStoryboardCmd(flags) {
  if (!flags.input) {
    throw new Error("Missing required flag: --input <brief.json>");
  }
  const brief = readJsonFile(flags.input);
  const compiled = compileStoryboard(brief);
  const format = flags.format ?? "json";
  const output =
    format === "md" || format === "markdown"
      ? formatStoryboardMarkdown(compiled)
      : JSON.stringify(compiled, null, 2);

  if (flags.out) {
    const outPath = path.resolve(flags.out);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, output, "utf8");
    process.stdout.write(`Wrote storyboard (${format}) to ${outPath}\n`);
  } else {
    process.stdout.write(`${output}\n`);
  }
}

function runSubtitlesCmd(flags) {
  if (!flags.input) {
    throw new Error("Missing required flag: --input <brief-or-cues.json>");
  }
  const aspectRatio = flags.aspect ?? "9:16";
  const format = flags.format ?? "both";
  const data = readJsonFile(flags.input);

  let cues;
  let title = "Arabic Commercial Subtitles";

  if (Array.isArray(data)) {
    cues = data;
  } else if (Array.isArray(data.cues)) {
    cues = data.cues;
    title = data.title ?? title;
  } else {
    const compiled = compileStoryboard(data);
    title = compiled.campaignTitle;
    cues = buildCuesFromStoryboard(compiled, { aspectRatio });
  }

  const srtText = generateSrt(cues, { aspectRatio });
  const assText = generateAss(cues, { aspectRatio, title });

  if (flags.out) {
    const outDir = path.resolve(flags.out);
    fs.mkdirSync(outDir, { recursive: true });
    const written = [];
    if (format === "srt" || format === "both") {
      const srtPath = path.join(outDir, `subtitles_${aspectRatio.replace(":", "x")}.srt`);
      fs.writeFileSync(srtPath, srtText, "utf8");
      written.push(srtPath);
    }
    if (format === "ass" || format === "both") {
      const assPath = path.join(outDir, `subtitles_${aspectRatio.replace(":", "x")}.ass`);
      fs.writeFileSync(assPath, assText, "utf8");
      written.push(assPath);
    }
    process.stdout.write(JSON.stringify({ cuesCount: cues.length, aspectRatio, files: written }, null, 2) + "\n");
    return;
  }

  if (format === "srt") {
    process.stdout.write(srtText);
  } else if (format === "ass") {
    process.stdout.write(assText);
  } else {
    process.stdout.write(`=== SRT (${aspectRatio}) ===\n${srtText}\n=== ASS (${aspectRatio}) ===\n${assText}`);
  }
}

function runFfmpegCmd(flags) {
  if (!flags.input) {
    throw new Error("Missing required flag: --input <media-file>");
  }

  const baseOptions = {
    inputPath: flags.input,
    mode: flags.mode ?? "pillarbox",
    kenBurnsMotion: flags.motion ?? "zoom-in",
    durationSec: flags.duration ? Number(flags.duration) : 6,
    subtitlePath: flags.subtitles,
    voiceoverPath: flags.voiceover,
    musicPath: flags.music,
    outputPath: flags.output,
  };

  const aspect = flags.aspect ?? "9:16";
  if (aspect === "all") {
    const bundle = buildMultiAspectBundle(baseOptions);
    if (flags.json) {
      process.stdout.write(`${JSON.stringify(bundle, null, 2)}\n`);
    } else {
      for (const [ratio, spec] of Object.entries(bundle)) {
        process.stdout.write(`# ${ratio} (${spec.resolution} — ${spec.platforms.join(", ")})\n${spec.command}\n\n`);
      }
    }
    return;
  }

  const spec = buildFfmpegExport({ ...baseOptions, aspectRatio: aspect });
  if (flags.json) {
    process.stdout.write(`${JSON.stringify(spec, null, 2)}\n`);
  } else {
    process.stdout.write(`${spec.command}\n`);
  }
}

export function runCli(argv) {
  const [command, ...rest] = argv;
  const flags = parseFlags(rest);

  if (!command || command === "--help" || command === "-h" || flags.help) {
    process.stdout.write(`${USAGE}\n`);
    return;
  }

  switch (command) {
    case "storyboard":
      runStoryboardCmd(flags);
      break;
    case "subtitles":
      runSubtitlesCmd(flags);
      break;
    case "ffmpeg-cmd":
      runFfmpegCmd(flags);
      break;
    default:
      throw new Error(`Unknown command '${command}'. Run with --help to see available commands.`);
  }
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  try {
    runCli(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`Error: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  }
}
