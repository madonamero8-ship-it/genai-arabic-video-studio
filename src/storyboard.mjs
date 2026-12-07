/**
 * GenAI Commercial Ad Storyboard Validator & Multi-Engine Prompt Compiler
 *
 * Compiles bilingual Arabic + English commercial ad briefs into deterministic,
 * timecoded shot lists with speaking-rate pacing diagnostics and engine-specific
 * prompt packs tailored for Google Veo, Kling AI, and Runway.
 */

export const ASPECT_RATIOS = Object.freeze({
  "9:16": { width: 1080, height: 1920, label: "Vertical Short-Form (Reels / Shorts / TikTok)" },
  "1:1": { width: 1080, height: 1080, label: "Square Social Feed (LinkedIn / Facebook / IG)" },
  "16:9": { width: 1920, height: 1080, label: "Widescreen Commercial (YouTube / Web Hero)" },
});

export const CAMERA_PRESETS = Object.freeze({
  "dolly-in": {
    veo: "smooth cinematic dolly-in toward the focal subject on a 35mm cinema lens",
    kling: "camera_zoom_in, smooth dolly forward",
    runway: "Slow dolly in",
  },
  "push-in": {
    veo: "steady motorized push-in framing the hero element center-frame",
    kling: "camera_push_in, stable studio gimbal",
    runway: "Steady push in",
  },
  "orbit-slow": {
    veo: "graceful 180-degree slow orbital camera sweep with shallow depth of field",
    kling: "camera_orbit_right, smooth arc motion",
    runway: "Slow orbital arc around subject",
  },
  "tracking-right": {
    veo: "fluid lateral tracking shot moving right across the scene with natural parallax",
    kling: "camera_truck_right, cinematic tracking shot",
    runway: "Smooth lateral tracking shot to the right",
  },
  "handheld-dynamic": {
    veo: "subtle energetic handheld commercial camera feel with crisp micro-stabilization",
    kling: "camera_handheld_subtle, dynamic commercial pacing",
    runway: "Energetic stabilized handheld motion",
  },
  "static-macro": {
    veo: "locked-off macro commercial studio tripod shot with ultra-shallow bokeh",
    kling: "camera_static, macro studio product shot",
    runway: "Locked static macro frame",
  },
  "crane-up": {
    veo: "dramatic crane-up reveal rising from subject detail to full wide environment",
    kling: "camera_crane_up, ascending reveal",
    runway: "Smooth upward crane reveal",
  },
});

export class StoryboardValidationError extends Error {
  constructor(errors) {
    super(`Storyboard brief validation failed:\n- ${errors.join("\n- ")}`);
    this.name = "StoryboardValidationError";
    this.errors = errors;
  }
}

/**
 * Formats seconds into SMPTE-like HH:MM:SS.mmm display timecode.
 */
export function formatTimecode(totalSeconds) {
  const safe = Math.max(0, Number(totalSeconds) || 0);
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = Math.floor(safe % 60);
  const millis = Math.round((safe - Math.floor(safe)) * 1000);
  return (
    `${String(hours).padStart(2, "0")}:` +
    `${String(minutes).padStart(2, "0")}:` +
    `${String(seconds).padStart(2, "0")}.` +
    `${String(millis).padStart(3, "0")}`
  );
}

/**
 * Validates a commercial ad brief against the production storyboard schema.
 */
export function validateBrief(brief) {
  const errors = [];
  if (!brief || typeof brief !== "object" || Array.isArray(brief)) {
    throw new StoryboardValidationError(["Brief must be a valid JSON object."]);
  }

  if (typeof brief.campaignTitle !== "string" || brief.campaignTitle.trim().length < 3) {
    errors.push("'campaignTitle' must be a non-empty string (at least 3 characters).");
  }
  if (typeof brief.brand !== "string" || brief.brand.trim().length < 2) {
    errors.push("'brand' must be a non-empty string.");
  }

  const aspect = brief.aspectRatio ?? "9:16";
  if (!Object.hasOwn(ASPECT_RATIOS, aspect)) {
    errors.push(
      `'aspectRatio' must be one of ${Object.keys(ASPECT_RATIOS).join(", ")} (received '${aspect}').`
    );
  }

  const fps = brief.fps ?? 30;
  if (!Number.isInteger(fps) || fps < 12 || fps > 60) {
    errors.push("'fps' must be an integer between 12 and 60.");
  }

  if (!Array.isArray(brief.scenes) || brief.scenes.length === 0) {
    errors.push("'scenes' must be a non-empty array of scene objects.");
  } else {
    const seenIds = new Set();
    brief.scenes.forEach((scene, index) => {
      const label = `scenes[${index}]`;
      if (!scene || typeof scene !== "object") {
        errors.push(`${label} must be an object.`);
        return;
      }
      if (typeof scene.id !== "string" || !/^[a-zA-Z0-9_-]{2,48}$/.test(scene.id)) {
        errors.push(`${label}.id must be 2-48 alphanumeric/underscore/hyphen characters.`);
      } else if (seenIds.has(scene.id)) {
        errors.push(`${label}.id '${scene.id}' is duplicated.`);
      } else {
        seenIds.add(scene.id);
      }

      if (typeof scene.durationSec !== "number" || scene.durationSec < 1 || scene.durationSec > 30) {
        errors.push(`${label}.durationSec must be a number between 1 and 30 seconds.`);
      }

      if (typeof scene.visualPrompt !== "string" || scene.visualPrompt.trim().length < 10) {
        errors.push(`${label}.visualPrompt must be at least 10 characters.`);
      }

      if (scene.camera && !Object.hasOwn(CAMERA_PRESETS, scene.camera)) {
        errors.push(
          `${label}.camera '${scene.camera}' is unknown. Supported presets: ${Object.keys(CAMERA_PRESETS).join(", ")}.`
        );
      }

      const hasVo =
        (typeof scene.voiceoverAr === "string" && scene.voiceoverAr.trim().length > 0) ||
        (typeof scene.voiceoverEn === "string" && scene.voiceoverEn.trim().length > 0);
      if (!hasVo && typeof scene.onScreenTextAr !== "string") {
        errors.push(`${label} must include at least voiceoverAr, voiceoverEn, or onScreenTextAr.`);
      }
    });
  }

  if (errors.length > 0) {
    throw new StoryboardValidationError(errors);
  }
  return true;
}

function countWords(text) {
  if (typeof text !== "string" || text.trim().length === 0) return 0;
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function buildEnginePrompts(scene, brief, aspectRatio) {
  const cameraKey = scene.camera ?? "dolly-in";
  const cameraSpec = CAMERA_PRESETS[cameraKey] ?? CAMERA_PRESETS["dolly-in"];
  const globalStyle = brief.visualStyle ?? "High-end commercial advertising cinema look, 4K sharpness";
  const lighting = scene.lighting ?? "Soft commercial studio key lighting";
  const mood = scene.mood ?? "Modern, crisp, engaging";
  const aspectMeta = ASPECT_RATIOS[aspectRatio];

  const veoPrompt = [
    `${scene.visualPrompt.trim()}.`,
    `Camera: ${cameraSpec.veo}.`,
    `Lighting & Aesthetics: ${lighting}; ${globalStyle}.`,
    `Mood: ${mood}.`,
    `Framing: ${aspectRatio} (${aspectMeta.width}x${aspectMeta.height}), clean negative space in lower third for Arabic captions.`,
    `Constraints: no garbled embedded text, no watermarks, natural human hands and realistic physics.`,
  ].join(" ");

  const klingPrompt = {
    prompt: `${scene.visualPrompt.trim()}, ${lighting}, ${globalStyle}, ${mood}, ${cameraSpec.kling}, photorealistic commercial cinema, 8k detail`,
    negativePrompt:
      "blurry, distorted faces, deformed hands, garbled Arabic letters, watermarks, low-res artifacts, flickering",
    aspectRatio,
    durationSec: scene.durationSec <= 5 ? 5 : 10,
    mode: "pro",
    cfgScale: 0.55,
    cameraControl: cameraKey,
  };

  const runwayPrompt = {
    textPrompt: `${cameraSpec.runway}. ${scene.visualPrompt.trim()}. ${lighting}. ${mood}. ${globalStyle}. Clean lower-third safe zone.`,
    ratio: aspectRatio === "9:16" ? "768:1280" : aspectRatio === "1:1" ? "1024:1024" : "1280:768",
    durationSec: scene.durationSec <= 5 ? 5 : 10,
    motionScore: cameraKey === "static-macro" ? 3 : cameraKey === "handheld-dynamic" ? 7 : 5,
  };

  return {
    veo: {
      model: "veo-3",
      aspectRatio,
      durationSec: scene.durationSec,
      prompt: veoPrompt,
      ambientAudioCue: brief.audioDirection?.musicMood ?? "Subtle modern commercial ambience",
    },
    kling: klingPrompt,
    runway: runwayPrompt,
  };
}

/**
 * Validates and compiles a commercial ad brief into a full production storyboard object.
 */
export function compileStoryboard(brief) {
  validateBrief(brief);

  const aspectRatio = brief.aspectRatio ?? "9:16";
  const fps = brief.fps ?? 30;
  const aspectMeta = ASPECT_RATIOS[aspectRatio];
  const pacingWarnings = [];

  let cursorSec = 0;
  const compiledScenes = brief.scenes.map((scene, index) => {
    const startSec = Math.round(cursorSec * 1000) / 1000;
    const endSec = Math.round((cursorSec + scene.durationSec) * 1000) / 1000;
    cursorSec = endSec;

    const arWordCount = countWords(scene.voiceoverAr ?? "");
    const enWordCount = countWords(scene.voiceoverEn ?? "");
    const arWordsPerSec =
      arWordCount > 0 ? Math.round((arWordCount / scene.durationSec) * 100) / 100 : 0;

    if (arWordsPerSec > 2.8) {
      pacingWarnings.push(
        `Scene '${scene.id}' Arabic voiceover is fast (${arWordsPerSec} words/sec; ideal <= 2.6 words/sec). Consider extending durationSec or tightening script.`
      );
    }

    return {
      order: index + 1,
      id: scene.id,
      beat: scene.beat ?? `scene_${index + 1}`,
      durationSec: scene.durationSec,
      startSec,
      endSec,
      timecodeStart: formatTimecode(startSec),
      timecodeEnd: formatTimecode(endSec),
      frameCount: Math.round(scene.durationSec * fps),
      camera: scene.camera ?? "dolly-in",
      lighting: scene.lighting ?? "Soft commercial studio key lighting",
      mood: scene.mood ?? "Modern, engaging",
      onScreenTextAr: scene.onScreenTextAr ?? "",
      voiceoverAr: scene.voiceoverAr ?? "",
      voiceoverEn: scene.voiceoverEn ?? "",
      pacing: {
        arabicWordCount: arWordCount,
        englishWordCount: enWordCount,
        arabicWordsPerSec: arWordsPerSec,
      },
      prompts: buildEnginePrompts(scene, brief, aspectRatio),
    };
  });

  return {
    schemaVersion: "1.0.0",
    campaignTitle: brief.campaignTitle,
    brand: brief.brand,
    language: brief.language ?? "ar",
    aspectRatio,
    resolution: `${aspectMeta.width}x${aspectMeta.height}`,
    fps,
    totalDurationSec: Math.round(cursorSec * 1000) / 1000,
    totalFrames: Math.round(cursorSec * fps),
    targetPlatforms: brief.targetPlatforms ?? ["Instagram Reels", "YouTube Shorts", "TikTok"],
    brandColors: brief.brandColors ?? { primary: "#FF6B00", secondary: "#0B132B", accent: "#FFFFFF" },
    audioDirection: brief.audioDirection ?? {},
    pacingWarnings,
    scenes: compiledScenes,
  };
}

/**
 * Formats a compiled storyboard into a production-ready Markdown shooting & prompt sheet.
 */
export function formatStoryboardMarkdown(compiled) {
  const lines = [
    `# 🎬 ${compiled.campaignTitle}`,
    "",
    `- **Brand**: ${compiled.brand}`,
    `- **Aspect Ratio**: \`${compiled.aspectRatio}\` (${compiled.resolution} @ ${compiled.fps}fps)`,
    `- **Total Duration**: ${compiled.totalDurationSec}s (${compiled.totalFrames} frames)`,
    `- **Target Platforms**: ${compiled.targetPlatforms.join(", ")}`,
    "",
  ];

  if (compiled.pacingWarnings.length > 0) {
    lines.push("## ⚠️ Voiceover Pacing Warnings", "");
    for (const w of compiled.pacingWarnings) {
      lines.push(`- ${w}`);
    }
    lines.push("");
  }

  lines.push("## 📋 Shot List & Multi-Engine Prompt Pack", "");
  for (const s of compiled.scenes) {
    lines.push(
      `### Scene ${s.order}: \`${s.id}\` (${s.beat}) — ${s.timecodeStart} → ${s.timecodeEnd} (${s.durationSec}s)`
    );
    lines.push(`- **Camera**: \`${s.camera}\` | **Lighting**: ${s.lighting}`);
    if (s.onScreenTextAr) lines.push(`- **On-Screen Arabic Text**: ${s.onScreenTextAr}`);
    if (s.voiceoverAr) lines.push(`- **Voiceover (AR)**: ${s.voiceoverAr}`);
    if (s.voiceoverEn) lines.push(`- **Voiceover (EN)**: ${s.voiceoverEn}`);
    lines.push(`- **Google Veo Prompt**: ${s.prompts.veo.prompt}`);
    lines.push(`- **Kling AI Prompt**: ${s.prompts.kling.prompt}`);
    lines.push(`- **Runway Prompt**: ${s.prompts.runway.textPrompt}`);
    lines.push("");
  }

  return lines.join("\n");
}
