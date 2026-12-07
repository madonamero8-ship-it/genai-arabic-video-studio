/**
 * Deterministic FFmpeg Multi-Aspect Video Exporter & Filtergraph Builder
 *
 * Generates reproducible FFmpeg argument arrays, filter_complex graphs, and copy-pasteable
 * commands for:
 * - 9:16 (1080x1920) Reels / YouTube Shorts / TikTok
 * - 1:1  (1080x1080) LinkedIn / Facebook / Instagram Feed
 * - 16:9 (1920x1080) YouTube / Website Commercial
 *
 * Supports:
 * - Blurred vertical pillarbox / letterbox adaptation (boxblur + overlay)
 * - Ken Burns zoompan camera motion for AI-generated still frames
 * - Standard center-crop cover framing
 * - RTL Arabic ASS/SRT subtitle burn-in with proper FFmpeg filter escaping
 * - Broadcast voice-over music ducking via sidechaincompress + loudnorm + amix
 */

export const EXPORT_PROFILES = Object.freeze({
  "9:16": {
    aspectRatio: "9:16",
    width: 1080,
    height: 1920,
    suffix: "9x16_reels_shorts",
    platforms: ["Instagram Reels", "YouTube Shorts", "TikTok"],
    videoBitrate: "6M",
  },
  "1:1": {
    aspectRatio: "1:1",
    width: 1080,
    height: 1080,
    suffix: "1x1_feed",
    platforms: ["LinkedIn", "Facebook", "Instagram Feed"],
    videoBitrate: "5M",
  },
  "16:9": {
    aspectRatio: "16:9",
    width: 1920,
    height: 1080,
    suffix: "16x9_youtube",
    platforms: ["YouTube", "Website Hero"],
    videoBitrate: "8M",
  },
});

/**
 * Escapes file paths for FFmpeg libavfilter option syntax (handles backslashes, colons, single quotes).
 */
export function escapeFilterPath(filePath) {
  return String(filePath)
    .replace(/\\/g, "/")
    .replace(/:/g, "\\:")
    .replace(/'/g, "\\'");
}

/**
 * Quotes an argument safely for POSIX shell command previews.
 */
export function shellQuote(arg) {
  const s = String(arg);
  if (/^[a-zA-Z0-9._/:=@+-]+$/.test(s)) return s;
  return `'${s.replace(/'/g, "'\\''")}'`;
}

/**
 * Builds a deterministic Ken Burns zoompan filter string for still image inputs.
 */
export function buildKenBurnsFilter({
  width,
  height,
  fps = 30,
  durationSec = 5,
  motion = "zoom-in",
}) {
  const frames = Math.max(1, Math.round(durationSec * fps));
  const upW = width * 2;
  const upH = height * 2;

  let zExpr = "min(zoom+0.0012,1.18)";
  let xExpr = "iw/2-(iw/zoom/2)";
  let yExpr = "ih/2-(ih/zoom/2)";

  switch (motion) {
    case "zoom-out":
      zExpr = `if(lte(on,1),1.18,max(1.00,zoom-0.0012))`;
      break;
    case "pan-right":
      zExpr = "1.12";
      xExpr = `min(iw-iw/zoom,(on/${frames})*(iw-iw/zoom))`;
      break;
    case "pan-left":
      zExpr = "1.12";
      xExpr = `max(0,(1-on/${frames})*(iw-iw/zoom))`;
      break;
    case "zoom-in":
    default:
      break;
  }

  return (
    `scale=${upW}:${upH}:force_original_aspect_ratio=increase,` +
    `crop=${upW}:${upH},` +
    `zoompan=z='${zExpr}':x='${xExpr}':y='${yExpr}':d=${frames}:s=${width}x${height}:fps=${fps},` +
    `setsar=1`
  );
}

/**
 * Builds a complete FFmpeg export specification (args array, filterComplex, and shell command).
 */
export function buildFfmpegExport(options) {
  if (!options || typeof options.inputPath !== "string" || options.inputPath.trim().length === 0) {
    throw new Error("'inputPath' is required to build an FFmpeg export command.");
  }

  const aspectRatio = options.aspectRatio ?? "9:16";
  const profile = EXPORT_PROFILES[aspectRatio];
  if (!profile) {
    throw new Error(
      `Unsupported aspectRatio '${aspectRatio}'. Supported: ${Object.keys(EXPORT_PROFILES).join(", ")}.`
    );
  }

  const mode = options.mode ?? "pillarbox";
  if (!["pillarbox", "cover", "kenburns"].includes(mode)) {
    throw new Error(`Unsupported framing mode '${mode}'. Use 'pillarbox', 'cover', or 'kenburns'.`);
  }

  const fps = options.fps ?? 30;
  const durationSec = options.durationSec ?? 6;
  const blurSigma = options.blurSigma ?? 20;
  const crf = options.crf ?? 18;
  const preset = options.preset ?? "medium";
  const musicVolume = options.musicVolume ?? 0.28;
  const duckThreshold = options.duckThreshold ?? 0.03;
  const duckRatio = options.duckRatio ?? 8;

  const outputPath =
    options.outputPath ??
    options.inputPath.replace(/\.[^/.]+$/, "") + `_${profile.suffix}.mp4`;

  const args = ["-y"];

  // Input 0: Video or Still Image
  if (mode === "kenburns") {
    args.push("-loop", "1", "-t", String(durationSec), "-i", options.inputPath);
  } else {
    args.push("-i", options.inputPath);
  }

  // Optional Input 1 / 2: Voiceover & Background Music
  let nextInputIdx = 1;
  let voInputIdx = null;
  let musicInputIdx = null;

  if (options.voiceoverPath) {
    voInputIdx = nextInputIdx++;
    args.push("-i", options.voiceoverPath);
  }
  if (options.musicPath) {
    musicInputIdx = nextInputIdx++;
    args.push("-stream_loop", "-1", "-i", options.musicPath);
  }

  // Build video filtergraph
  const filterChains = [];
  const { width, height } = profile;

  if (mode === "kenburns") {
    const kb = buildKenBurnsFilter({
      width,
      height,
      fps,
      durationSec,
      motion: options.kenBurnsMotion ?? "zoom-in",
    });
    filterChains.push(`[0:v]${kb}[v_base]`);
  } else if (mode === "cover") {
    filterChains.push(
      `[0:v]scale=${width}:${height}:force_original_aspect_ratio=increase,` +
        `crop=${width}:${height},fps=${fps},setsar=1[v_base]`
    );
  } else {
    // Blurred pillarbox/letterbox fallback — prevents black bars across aspect ratios
    filterChains.push(
      `[0:v]split=2[fg_src][bg_src]`,
      `[bg_src]scale=${width}:${height}:force_original_aspect_ratio=increase,` +
        `crop=${width}:${height},boxblur=${blurSigma}:5,setsar=1[bg_blur]`,
      `[fg_src]scale=${width}:${height}:force_original_aspect_ratio=decrease,setsar=1[fg_scaled]`,
      `[bg_blur][fg_scaled]overlay=(W-w)/2:(H-h)/2:shortest=1,fps=${fps}[v_base]`
    );
  }

  // Subtitle burn-in (ASS preferred for Cairo RTL styling; SRT supported with force_style)
  let videoOutLabel = "v_base";
  if (options.subtitlePath) {
    const escapedSub = escapeFilterPath(options.subtitlePath);
    if (options.subtitlePath.toLowerCase().endsWith(".ass")) {
      filterChains.push(`[v_base]ass='${escapedSub}'[v_out]`);
    } else {
      filterChains.push(
        `[v_base]subtitles='${escapedSub}':force_style='FontName=Cairo,FontSize=24,PrimaryColour=&H00FFFFFF,OutlineColour=&H00121212,Outline=2'[v_out]`
      );
    }
    videoOutLabel = "v_out";
  }

  // Audio graph with voice-over music ducking (sidechaincompress)
  let audioMap = null;
  if (voInputIdx !== null && musicInputIdx !== null) {
    filterChains.push(
      `[${voInputIdx}:a]aresample=48000,loudnorm=I=-16:TP=-1.5:LRA=11,asplit=2[vo_sc][vo_mix]`,
      `[${musicInputIdx}:a]aresample=48000,volume=${musicVolume}[bg_lvl]`,
      `[bg_lvl][vo_sc]sidechaincompress=threshold=${duckThreshold}:ratio=${duckRatio}:attack=20:release=300:makeup=1[bg_ducked]`,
      `[vo_mix][bg_ducked]amix=inputs=2:duration=first:dropout_transition=2,alimiter=limit=0.95[a_out]`
    );
    audioMap = "[a_out]";
  } else if (voInputIdx !== null) {
    filterChains.push(
      `[${voInputIdx}:a]aresample=48000,loudnorm=I=-16:TP=-1.5:LRA=11[a_out]`
    );
    audioMap = "[a_out]";
  } else if (musicInputIdx !== null) {
    filterChains.push(
      `[${musicInputIdx}:a]aresample=48000,volume=${musicVolume}[a_out]`
    );
    audioMap = "[a_out]";
  } else if (mode !== "kenburns") {
    audioMap = "0:a?";
  }

  const filterComplex = filterChains.join(";");
  args.push("-filter_complex", filterComplex);
  args.push("-map", `[${videoOutLabel}]`);

  if (audioMap) {
    args.push("-map", audioMap);
  }

  // Platform-universal H.264 + AAC delivery encoding flags
  args.push(
    "-c:v", "libx264",
    "-preset", preset,
    "-crf", String(crf),
    "-maxrate", profile.videoBitrate,
    "-bufsize", `${Number.parseInt(profile.videoBitrate, 10) * 2}M`,
    "-pix_fmt", "yuv420p",
    "-movflags", "+faststart"
  );

  if (audioMap) {
    args.push("-c:a", "aac", "-b:a", "192k", "-ar", "48000");
  }

  if (musicInputIdx !== null) {
    args.push("-shortest");
  }

  args.push(outputPath);

  const command = ["ffmpeg", ...args.map(shellQuote)].join(" ");

  return {
    aspectRatio,
    resolution: `${width}x${height}`,
    platforms: profile.platforms,
    mode,
    outputPath,
    filterComplex,
    args,
    command,
  };
}

/**
 * Generates deterministic FFmpeg export jobs for all 3 social/commercial aspect ratios at once.
 */
export function buildMultiAspectBundle(baseOptions) {
  const ratios = ["9:16", "1:1", "16:9"];
  const bundle = {};

  for (const ratio of ratios) {
    const subOverride =
      baseOptions.subtitlesByAspect && baseOptions.subtitlesByAspect[ratio]
        ? baseOptions.subtitlesByAspect[ratio]
        : baseOptions.subtitlePath;

    bundle[ratio] = buildFfmpegExport({
      ...baseOptions,
      aspectRatio: ratio,
      subtitlePath: subOverride,
      outputPath: baseOptions.outputDir
        ? `${baseOptions.outputDir.replace(/\/$/, "")}/export_${EXPORT_PROFILES[ratio].suffix}.mp4`
        : undefined,
    });
  }

  return bundle;
}
