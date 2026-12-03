export type VideoChapter = {
  title: string;
  start: number;
};

export type VideoSubtitle = {
  label: string;
  srcLang: string;
  src: string;
};

export type VideoQuality = {
  label: string;
  url: string;
};

export const PLAYBACK_SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;

export function formatVideoTime(value: number) {
  if (!Number.isFinite(value) || value < 0) return "0:00";
  const seconds = Math.floor(value);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  return hours
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`
    : `${minutes}:${String(remainder).padStart(2, "0")}`;
}

export function parseVideoTimestamp(value: string) {
  const parts = value.trim().split(":");
  if (!parts.length || parts.length > 3 || parts.some((part) => !/^\d+(?:\.\d+)?$/.test(part))) {
    throw new Error(`Invalid chapter time “${value}”. Use MM:SS or HH:MM:SS.`);
  }
  const numbers = parts.map(Number);
  const seconds = numbers.reduce((total, part) => total * 60 + part, 0);
  if (!Number.isFinite(seconds) || seconds > 604800) {
    throw new Error("Chapter times must be between 0 and 168 hours.");
  }
  return seconds;
}

export function isHlsUrl(url: string) {
  return /\.m3u8(?:$|[?#])/i.test(url);
}

export function shouldAutoComplete(position: number, duration: number, threshold: number) {
  return duration > 0 && position >= 0 && threshold >= 50 && threshold <= 100
    ? (position / duration) * 100 >= threshold
    : false;
}

export function readVideoChapters(value: unknown): VideoChapter[] {
  if (!Array.isArray(value)) return [];
  return value
    .flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const row = item as Record<string, unknown>;
      const title = typeof row["title"] === "string" ? row["title"].trim() : "";
      const start = Number(row["start"]);
      return title && Number.isFinite(start) && start >= 0 ? [{ title, start }] : [];
    })
    .sort((a, b) => a.start - b.start);
}

export function readVideoSubtitles(value: unknown): VideoSubtitle[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as Record<string, unknown>;
    const label = typeof row["label"] === "string" ? row["label"].trim() : "";
    const srcLang = typeof row["srcLang"] === "string" ? row["srcLang"].trim() : "";
    const src = typeof row["src"] === "string" ? row["src"].trim() : "";
    return label && /^[a-z]{2,3}(?:-[A-Za-z0-9]+)?$/i.test(srcLang) && src
      ? [{ label, srcLang, src }]
      : [];
  });
}

export function readVideoQualities(value: unknown): VideoQuality[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as Record<string, unknown>;
    const label = typeof row["label"] === "string" ? row["label"].trim() : "";
    const url = typeof row["url"] === "string" ? row["url"].trim() : "";
    return label && url ? [{ label, url }] : [];
  });
}

export function parseChapterLines(value: string): VideoChapter[] {
  const chapters = value
    .split("\n")
    .map((line, index) => ({ line: line.trim(), lineNumber: index + 1 }))
    .filter((item) => item.line)
    .map(({ line, lineNumber }) => {
      const separator = line.indexOf("|");
      if (separator < 1) {
        throw new Error(`Chapter line ${lineNumber} must use “MM:SS | Chapter title”.`);
      }
      const start = parseVideoTimestamp(line.slice(0, separator));
      const title = line.slice(separator + 1).trim();
      if (!title) throw new Error(`Chapter line ${lineNumber} needs a title.`);
      return { start, title };
    })
    .sort((a, b) => a.start - b.start);

  if (new Set(chapters.map((chapter) => chapter.start)).size !== chapters.length) {
    throw new Error("Each chapter must have a unique start time.");
  }
  return chapters;
}

export function parseSubtitleLines(value: string): VideoSubtitle[] {
  return value
    .split("\n")
    .map((line, index) => ({ line: line.trim(), lineNumber: index + 1 }))
    .filter((item) => item.line)
    .map(({ line, lineNumber }) => {
      const parts = line.split("|").map((part) => part.trim());
      if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
        throw new Error(`Subtitle line ${lineNumber} must use “Label | language | WebVTT URL or path”.`);
      }
      if (!/^[a-z]{2,3}(?:-[A-Za-z0-9]+)?$/i.test(parts[1])) {
        throw new Error(`Subtitle line ${lineNumber} needs a valid language code, such as en or ar.`);
      }
      if (!/\.vtt(?:$|[?#])/i.test(parts[2])) {
        throw new Error(`Subtitle line ${lineNumber} must point to a .vtt file.`);
      }
      return { label: parts[0], srcLang: parts[1], src: parts[2] };
    });
}

export function parseQualityLines(value: string): VideoQuality[] {
  const qualities = value
    .split("\n")
    .map((line, index) => ({ line: line.trim(), lineNumber: index + 1 }))
    .filter((item) => item.line)
    .map(({ line, lineNumber }) => {
      const separator = line.indexOf("|");
      if (separator < 1) {
        throw new Error(`Quality line ${lineNumber} must use “720p | video URL or path”.`);
      }
      const label = line.slice(0, separator).trim();
      const url = line.slice(separator + 1).trim();
      if (!label || !url) throw new Error(`Quality line ${lineNumber} needs a label and URL.`);
      return { label, url };
    });

  if (new Set(qualities.map((quality) => quality.label.toLowerCase())).size !== qualities.length) {
    throw new Error("Each quality label must be unique.");
  }
  return qualities;
}

export function serializeChapters(chapters: VideoChapter[]) {
  return chapters.map((chapter) => `${formatVideoTime(chapter.start)} | ${chapter.title}`).join("\n");
}

export function serializeSubtitles(subtitles: VideoSubtitle[]) {
  return subtitles.map((track) => `${track.label} | ${track.srcLang} | ${track.src}`).join("\n");
}

export function serializeQualities(qualities: VideoQuality[]) {
  return qualities.map((quality) => `${quality.label} | ${quality.url}`).join("\n");
}
