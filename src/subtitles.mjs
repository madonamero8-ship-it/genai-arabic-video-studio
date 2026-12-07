/**
 * RTL Arabic SRT & ASS Subtitle Engine
 *
 * Handles:
 * - Bidirectional Unicode control wrapping (RLE \u202B / PDF \u202C + LRM \u200E isolation)
 *   so mixed Arabic + English brands, URLs, and phone numbers render cleanly without inversion
 * - Mobile 9:16, 1:1, and 16:9 safe-zone line wrapping (respecting word boundaries & max lines)
 * - Automatic proportional subtitle cue segmentation from compiled storyboards
 * - Exact SRT (HH:MM:SS,mmm) and ASS (H:MM:SS.cc) generation with Cairo Bold styling
 */

export const UNICODE_RLE = "\u202B"; // Right-to-Left Embedding
export const UNICODE_PDF = "\u202C"; // Pop Directional Formatting
export const UNICODE_LRM = "\u200E"; // Left-to-Right Mark
export const UNICODE_RLM = "\u200F"; // Right-to-Left Mark

const ARABIC_CHAR_RE = /[\u0600-\u06FF]/;

// Matches embedded LTR runs: URLs, international phone numbers, English brand phrases, aspect ratios
const EMBEDDED_LTR_SPAN_RE =
  /(?:https?:\/\/[^\s]+|[A-Za-z0-9][A-Za-z0-9._:/+-]*(?:\s+[A-Za-z0-9][A-Za-z0-9._:/+-]*)*|\+\d[\d\s-]{5,}\d)/g;

export const SAFE_ZONE_PRESETS = Object.freeze({
  "9:16": {
    playResX: 1080,
    playResY: 1920,
    maxCharsPerLine: 26,
    maxLines: 2,
    fontSize: 58,
    marginL: 84,
    marginR: 130, // Extra right safe margin to clear TikTok/Reels/Shorts action buttons
    marginV: 340, // Elevated above bottom caption/CTA overlay safe zone
  },
  "1:1": {
    playResX: 1080,
    playResY: 1080,
    maxCharsPerLine: 34,
    maxLines: 2,
    fontSize: 52,
    marginL: 70,
    marginR: 70,
    marginV: 110,
  },
  "16:9": {
    playResX: 1920,
    playResY: 1080,
    maxCharsPerLine: 44,
    maxLines: 2,
    fontSize: 56,
    marginL: 120,
    marginR: 120,
    marginV: 85,
  },
});

/**
 * Formats seconds into exact SRT timestamp: `HH:MM:SS,mmm`.
 */
export function formatSrtTimestamp(seconds) {
  const totalMs = Math.max(0, Math.round(Number(seconds) * 1000));
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const s = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);

  return (
    `${String(h).padStart(2, "0")}:` +
    `${String(m).padStart(2, "0")}:` +
    `${String(s).padStart(2, "0")},` +
    `${String(ms).padStart(3, "0")}`
  );
}

/**
 * Formats seconds into exact ASS timestamp: `H:MM:SS.cc` (centiseconds).
 */
export function formatAssTimestamp(seconds) {
  const totalCs = Math.max(0, Math.round(Number(seconds) * 100));
  const cs = totalCs % 100;
  const totalSec = Math.floor(totalCs / 100);
  const s = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);

  return (
    `${h}:` +
    `${String(m).padStart(2, "0")}:` +
    `${String(s).padStart(2, "0")}.` +
    `${String(cs).padStart(2, "0")}`
  );
}

/**
 * Applies proper RTL bidirectional Unicode wrapping (RLE...PDF) to Arabic lines and
 * shields embedded LTR segments (URLs, phone numbers, Latin product names) with LRM marks.
 */
export function applyRtlBidiFormatting(line) {
  const trimmed = String(line ?? "").trim();
  if (!trimmed) return "";

  if (!ARABIC_CHAR_RE.test(trimmed)) {
    return trimmed;
  }

  // Shield embedded LTR spans with LRM boundaries so numbers like "+20 109 803 0332" don't reverse
  const shielded = trimmed.replace(EMBEDDED_LTR_SPAN_RE, (match) => {
    const clean = match.trim();
    return `${UNICODE_LRM}${clean}${UNICODE_LRM}`;
  });

  // Wrap entire line in RLE + PDF so players and libass render punctuation on the correct left edge
  return `${UNICODE_RLE}${shielded}${UNICODE_PDF}`;
}

/**
 * Wraps text into balanced lines fitting within a mobile/desktop safe-zone character limit.
 */
export function wrapSubtitleLines(text, maxCharsPerLine = 26) {
  const words = String(text ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (words.length === 0) return [];

  const lines = [];
  let current = "";

  for (const word of words) {
    if (current.length === 0) {
      current = word;
    } else if (current.length + 1 + word.length <= maxCharsPerLine) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current.length > 0) {
    lines.push(current);
  }

  return lines;
}

/**
 * Segments a scene's voiceover text into timed cues (each <= maxLines) distributed proportionally
 * by word count across [startSec, endSec].
 */
export function buildCuesFromStoryboard(compiledStoryboard, options = {}) {
  const aspectRatio = options.aspectRatio ?? compiledStoryboard.aspectRatio ?? "9:16";
  const preset = SAFE_ZONE_PRESETS[aspectRatio] ?? SAFE_ZONE_PRESETS["9:16"];
  const maxCharsPerLine = options.maxCharsPerLine ?? preset.maxCharsPerLine;
  const maxLines = options.maxLines ?? preset.maxLines;
  const gapSec = options.gapSec ?? 0.06;

  const cues = [];

  for (const scene of compiledStoryboard.scenes) {
    const rawText = (scene.voiceoverAr || scene.onScreenTextAr || scene.voiceoverEn || "").trim();
    if (!rawText) continue;

    const allLines = wrapSubtitleLines(rawText, maxCharsPerLine);
    const groups = [];
    for (let i = 0; i < allLines.length; i += maxLines) {
      groups.push(allLines.slice(i, i + maxLines));
    }

    const totalWeight = groups.reduce(
      (sum, grp) => sum + grp.join(" ").length,
      0
    );
    const usableDuration = Math.max(0.4, scene.durationSec - gapSec * Math.max(0, groups.length - 1));
    let cursor = scene.startSec;

    groups.forEach((grp, idx) => {
      const weight = grp.join(" ").length;
      const share = totalWeight > 0 ? weight / totalWeight : 1 / groups.length;
      const dur = usableDuration * share;
      const startSec = Math.round(cursor * 1000) / 1000;
      const endSec =
        idx === groups.length - 1
          ? scene.endSec
          : Math.round((cursor + dur) * 1000) / 1000;

      cues.push({
        index: cues.length + 1,
        sceneId: scene.id,
        startSec,
        endSec,
        lines: grp,
        text: grp.join("\n"),
      });

      cursor = endSec + gapSec;
    });
  }

  return cues;
}

/**
 * Generates an RTL-safe SRT subtitle string from timed cues.
 */
export function generateSrt(cues, options = {}) {
  const aspectRatio = options.aspectRatio ?? "9:16";
  const preset = SAFE_ZONE_PRESETS[aspectRatio] ?? SAFE_ZONE_PRESETS["9:16"];
  const maxCharsPerLine = options.maxCharsPerLine ?? preset.maxCharsPerLine;
  const includeBom = options.includeBom ?? false;

  const blocks = cues.map((cue, idx) => {
    const rawLines = Array.isArray(cue.lines)
      ? cue.lines
      : wrapSubtitleLines(cue.text ?? "", maxCharsPerLine);
    const bidiLines = rawLines.map((line) => applyRtlBidiFormatting(line));

    return [
      String(idx + 1),
      `${formatSrtTimestamp(cue.startSec)} --> ${formatSrtTimestamp(cue.endSec)}`,
      ...bidiLines,
    ].join("\n");
  });

  const body = `${blocks.join("\n\n")}\n`;
  return includeBom ? `\uFEFF${body}` : body;
}

/**
 * Generates an Advanced SubStation Alpha (.ass) subtitle file configured with
 * Cairo Bold typography, high-contrast shadow/outline, and mobile safe-zone margins.
 */
export function generateAss(cues, options = {}) {
  const aspectRatio = options.aspectRatio ?? "9:16";
  const preset = SAFE_ZONE_PRESETS[aspectRatio] ?? SAFE_ZONE_PRESETS["9:16"];
  const fontName = options.fontName ?? "Cairo";
  const fontSize = options.fontSize ?? preset.fontSize;
  const title = options.title ?? "GenAI Arabic Video Studio Subtitles";
  const maxCharsPerLine = options.maxCharsPerLine ?? preset.maxCharsPerLine;
  const fadeMs = options.fadeMs ?? 100;

  // ASS colors are &HAABBGGRR (alpha, blue, green, red)
  const primaryColor = options.primaryColor ?? "&H00FFFFFF"; // Crisp white
  const secondaryColor = options.secondaryColor ?? "&H00006BFF"; // Brand amber/orange accent
  const outlineColor = options.outlineColor ?? "&H00121212"; // Deep charcoal border
  const backColor = options.backColor ?? "&H80000000"; // 50% translucent dark pill shadow

  const header = [
    "[Script Info]",
    `; Generated by genai-arabic-video-studio (Learn AI Academy — https://tantajobs.com)`,
    `Title: ${title}`,
    "ScriptType: v4.00+",
    "WrapStyle: 2",
    "ScaledBorderAndShadow: yes",
    `PlayResX: ${preset.playResX}`,
    `PlayResY: ${preset.playResY}`,
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: ArabicDefault,${fontName},${fontSize},${primaryColor},${secondaryColor},${outlineColor},${backColor},-1,0,0,0,100,100,0,0,1,3.5,1.8,2,${preset.marginL},${preset.marginR},${preset.marginV},178`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];

  const eventLines = cues.map((cue) => {
    const rawLines = Array.isArray(cue.lines)
      ? cue.lines
      : wrapSubtitleLines(cue.text ?? "", maxCharsPerLine);
    const bidiEscaped = rawLines
      .map((line) => applyRtlBidiFormatting(line).replace(/\\/g, "\\\\").replace(/\{/g, "\\{").replace(/\}/g, "\\}"))
      .join("\\N");
    const fadeTag = fadeMs > 0 ? `{\\fad(${fadeMs},${fadeMs})}` : "";
    return `Dialogue: 0,${formatAssTimestamp(cue.startSec)},${formatAssTimestamp(cue.endSec)},ArabicDefault,,0,0,0,,${fadeTag}${bidiEscaped}`;
  });

  return `${[...header, ...eventLines].join("\n")}\n`;
}
