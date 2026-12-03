import {
  AlertCircle,
  Captions,
  LoaderCircle,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import type Hls from "hls.js";

import { cn } from "@/lib/utils";
import {
  formatVideoTime,
  isHlsUrl,
  PLAYBACK_SPEEDS,
  type VideoQuality,
  type VideoSubtitle,
} from "@/lib/video-config";

export type VideoPlayerHandle = {
  seekTo: (seconds: number) => void;
  play: () => void;
};

type VideoPlayerProps = {
  src: string;
  title: string;
  resumePosition?: number | undefined;
  subtitles?: VideoSubtitle[];
  qualities?: VideoQuality[];
  onProgress?: (position: number, duration: number, force?: boolean) => void;
  onEnded?: () => void;
};

type HlsLevel = { index: number; label: string };

export const VideoPlayer = forwardRef<VideoPlayerHandle, VideoPlayerProps>(function VideoPlayer(
  { src, title, resumePosition, subtitles = [], qualities = [], onProgress, onEnded },
  ref,
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const resumeApplied = useRef(false);
  const qualityPosition = useRef<number | null>(null);
  const lastReportedAt = useRef(0);
  const [reloadKey, setReloadKey] = useState(0);
  const [quality, setQuality] = useState("auto");
  const [levels, setLevels] = useState<HlsLevel[]>([]);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [activeSubtitle, setActiveSubtitle] = useState(-1);
  const [fullscreen, setFullscreen] = useState(false);

  const selectedQuality = qualities.find((item) => item.label === quality);
  const activeSrc = selectedQuality?.url ?? src;

  const report = useCallback(
    (force = false) => {
      const video = videoRef.current;
      if (!video || !Number.isFinite(video.currentTime)) return;
      onProgress?.(video.currentTime, Number.isFinite(video.duration) ? video.duration : 0, force);
    },
    [onProgress],
  );

  const applyResumePosition = useCallback(() => {
    const video = videoRef.current;
    if (!video || video.readyState < 1 || resumeApplied.current) return;
    const qualitySeek = qualityPosition.current;
    const target = qualitySeek ?? resumePosition;
    if (target === undefined) return;
    const mediaDuration = Number.isFinite(video.duration) ? video.duration : target;
    const safeTarget = Math.max(0, Math.min(target, Math.max(0, mediaDuration - 2)));
    if (safeTarget > 0) video.currentTime = safeTarget;
    setCurrentTime(safeTarget);
    resumeApplied.current = true;
    qualityPosition.current = null;
  }, [resumePosition]);

  useEffect(() => {
    applyResumePosition();
  }, [applyResumePosition]);

  useEffect(() => {
    let cancelled = false;
    const video = videoRef.current;
    if (!video) return;

    resumeApplied.current = false;
    setLevels([]);
    setError(null);
    setLoading(true);

    const setup = async () => {
      if (isHlsUrl(activeSrc) && !video.canPlayType("application/vnd.apple.mpegurl")) {
        const { default: HlsConstructor } = await import("hls.js");
        if (cancelled) return;
        if (!HlsConstructor.isSupported()) {
          setError("HLS playback is not supported by this browser. Try a current browser or another device.");
          setLoading(false);
          return;
        }
        const hls = new HlsConstructor({
          enableWorker: true,
          backBufferLength: 60,
          maxBufferLength: 30,
        });
        hlsRef.current = hls;
        hls.on(HlsConstructor.Events.MANIFEST_PARSED, () => {
          if (cancelled) return;
          const nextLevels = hls.levels.map((level, index) => ({
            index,
            label: level.height ? `${level.height}p` : `${Math.round(level.bitrate / 1000)} kbps`,
          }));
          setLevels(nextLevels);
        });
        hls.on(HlsConstructor.Events.ERROR, (_event, data) => {
          if (cancelled || !data.fatal) return;
          if (data.type === HlsConstructor.ErrorTypes.NETWORK_ERROR) {
            hls.startLoad();
            return;
          }
          if (data.type === HlsConstructor.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError();
            return;
          }
          setError("This stream could not be loaded. Check your connection and try again.");
          setLoading(false);
        });
        hls.loadSource(activeSrc);
        hls.attachMedia(video);
      } else {
        video.src = activeSrc;
        video.load();
      }
    };

    void setup().catch(() => {
      if (!cancelled) {
        setError("The video player could not be initialized. Please try again.");
        setLoading(false);
      }
    });

    return () => {
      cancelled = true;
      report(true);
      hlsRef.current?.destroy();
      hlsRef.current = null;
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
    // Reporting is intentionally excluded so a parent render never resets the stream.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSrc, reloadKey]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    Array.from(video.textTracks).forEach((track, index) => {
      track.mode = index === activeSubtitle ? "showing" : "disabled";
    });
  }, [activeSubtitle, subtitles, activeSrc]);

  useEffect(() => {
    const onFullscreenChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  useImperativeHandle(ref, () => ({
    seekTo(seconds) {
      const video = videoRef.current;
      if (!video) return;
      video.currentTime = Math.max(0, Math.min(seconds, Number.isFinite(video.duration) ? video.duration : seconds));
      setCurrentTime(video.currentTime);
    },
    play() {
      void videoRef.current?.play().catch(() => setError("Playback couldn't start. Press play to try again."));
    },
  }));

  const togglePlay = async () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      try {
        await video.play();
      } catch {
        setError("Playback couldn't start. Check the video URL and your connection.");
      }
    } else {
      video.pause();
    }
  };

  const seekBy = (seconds: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = Math.max(0, Math.min(video.duration || 0, video.currentTime + seconds));
  };

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (containerRef.current?.requestFullscreen) {
        await containerRef.current.requestFullscreen();
      } else {
        const video = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
        video?.webkitEnterFullscreen?.();
      }
    } catch {
      setError("Fullscreen is unavailable in this browser.");
    }
  };

  const togglePictureInPicture = async () => {
    const video = videoRef.current as (HTMLVideoElement & {
      requestPictureInPicture?: () => Promise<unknown>;
    }) | null;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await video?.requestPictureInPicture?.();
      }
    } catch {
      setError("Picture in picture is unavailable for this video.");
    }
  };

  const changeQuality = (value: string) => {
    if (value.startsWith("hls-")) {
      if (hlsRef.current) hlsRef.current.currentLevel = Number(value.slice(4));
    } else if (value === "auto") {
      if (hlsRef.current) hlsRef.current.currentLevel = -1;
      if (qualities.length && selectedQuality) {
        qualityPosition.current = videoRef.current?.currentTime ?? 0;
      }
    } else {
      qualityPosition.current = videoRef.current?.currentTime ?? 0;
    }
    setQuality(value);
  };

  const onKeyboard = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (["INPUT", "SELECT", "TEXTAREA", "BUTTON"].includes(target.tagName) || target.isContentEditable) return;
    const key = event.key.toLowerCase();
    if (key === " " || key === "k") {
      event.preventDefault();
      void togglePlay();
    } else if (key === "arrowright") {
      event.preventDefault();
      seekBy(10);
    } else if (key === "arrowleft") {
      event.preventDefault();
      seekBy(-10);
    } else if (key === "m") {
      event.preventDefault();
      if (videoRef.current) videoRef.current.muted = !videoRef.current.muted;
    } else if (key === "f") {
      event.preventDefault();
      void toggleFullscreen();
    } else if (key === "c" && subtitles.length) {
      event.preventDefault();
      setActiveSubtitle((current) => current === -1 ? 0 : -1);
    }
  };

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={onKeyboard}
      aria-label={`${title} video player. Press Space to play or pause, arrow keys to seek, M to mute, F for fullscreen.`}
      className="group relative overflow-hidden rounded-2xl bg-primary-deep text-primary-foreground shadow-raised outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
    >
      <div className="relative aspect-video w-full">
        <video
          ref={videoRef}
          aria-label={title}
          className="h-full w-full object-contain"
          playsInline
          preload="metadata"
          crossOrigin="anonymous"
          onClick={() => void togglePlay()}
          onLoadedMetadata={(event) => {
            setDuration(event.currentTarget.duration || 0);
            applyResumePosition();
            setLoading(false);
          }}
          onDurationChange={(event) => setDuration(event.currentTarget.duration || 0)}
          onTimeUpdate={(event) => {
            setCurrentTime(event.currentTarget.currentTime);
            const now = Date.now();
            if (now - lastReportedAt.current > 5000) {
              lastReportedAt.current = now;
              report();
            }
          }}
          onPlay={() => { setPlaying(true); setError(null); }}
          onPlaying={() => { setPlaying(true); setLoading(false); }}
          onWaiting={() => setLoading(true)}
          onPause={() => { setPlaying(false); report(true); }}
          onVolumeChange={(event) => {
            setVolume(event.currentTarget.volume);
            setMuted(event.currentTarget.muted);
          }}
          onEnded={() => { setPlaying(false); report(true); onEnded?.(); }}
          onError={() => {
            if (!hlsRef.current) {
              setError("This video could not be loaded. Check its URL, file format, and connection.");
              setLoading(false);
            }
          }}
        >
          {subtitles.map((track, index) => (
            <track
              key={`${track.srcLang}-${track.src}`}
              kind="subtitles"
              label={track.label}
              srcLang={track.srcLang}
              src={track.src}
              default={index === activeSubtitle}
            />
          ))}
        </video>

        {!playing && !loading && !error ? (
          <button
            type="button"
            onClick={() => void togglePlay()}
            aria-label={currentTime > 0 ? "Resume video" : "Play video"}
            className="absolute inset-0 m-auto grid size-16 place-items-center rounded-full border border-primary-foreground/30 bg-primary/90 text-primary-foreground shadow-raised transition hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Play className="ml-1 size-7 fill-current" />
          </button>
        ) : null}

        {loading && !error ? (
          <div className="pointer-events-none absolute inset-0 grid place-items-center" aria-live="polite">
            <LoaderCircle className="size-8 animate-spin text-accent" />
            <span className="sr-only">Loading video</span>
          </div>
        ) : null}

        {error ? (
          <div className="absolute inset-0 grid place-items-center bg-primary-deep/95 p-6 text-center" role="alert">
            <div className="max-w-sm">
              <AlertCircle className="mx-auto mb-3 size-8 text-accent" />
              <p className="text-sm leading-6">{error}</p>
              <button
                type="button"
                onClick={() => { setError(null); setReloadKey((key) => key + 1); }}
                className="mt-4 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-foreground"
              >
                Try again
              </button>
            </div>
          </div>
        ) : null}
      </div>

      <div className="space-y-2.5 border-t border-primary-foreground/10 bg-primary-deep/95 px-3 py-3 sm:px-4">
        <div className="flex items-center gap-2">
          <input
            type="range"
            min={0}
            max={duration || 0}
            step={0.1}
            value={Math.min(currentTime, duration || 0)}
            onChange={(event) => {
              const value = Number(event.target.value);
              if (videoRef.current) videoRef.current.currentTime = value;
              setCurrentTime(value);
            }}
            onPointerUp={() => report(true)}
            aria-label="Video position"
            aria-valuetext={`${formatVideoTime(currentTime)} of ${formatVideoTime(duration)}`}
            className="h-2 min-w-0 flex-1 cursor-pointer accent-accent"
          />
          <span className="shrink-0 font-mono text-[11px] tabular-nums text-primary-foreground/75">
            {formatVideoTime(currentTime)} / {formatVideoTime(duration)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <PlayerButton label={playing ? "Pause" : "Play"} onClick={() => void togglePlay()}>
            {playing ? <Pause className="size-5 fill-current" /> : <Play className="size-5 fill-current" />}
          </PlayerButton>
          <PlayerButton label="Back 10 seconds" onClick={() => seekBy(-10)} className="hidden sm:inline-flex">
            <RotateCcw className="size-5" />
          </PlayerButton>
          <PlayerButton label="Forward 10 seconds" onClick={() => seekBy(10)} className="hidden sm:inline-flex">
            <RotateCw className="size-5" />
          </PlayerButton>

          <div className="flex items-center gap-1">
            <PlayerButton
              label={muted ? "Unmute" : "Mute"}
              onClick={() => { if (videoRef.current) videoRef.current.muted = !muted; }}
            >
              {muted || volume === 0 ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
            </PlayerButton>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(event) => {
                if (!videoRef.current) return;
                videoRef.current.volume = Number(event.target.value);
                videoRef.current.muted = false;
              }}
              aria-label="Volume"
              className="w-14 cursor-pointer accent-accent sm:w-20"
            />
          </div>

          <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
            <select
              aria-label="Playback speed"
              value={speed}
              onChange={(event) => {
                const value = Number(event.target.value);
                if (videoRef.current) videoRef.current.playbackRate = value;
                setSpeed(value);
              }}
              className="h-9 rounded-lg border border-primary-foreground/15 bg-primary-deep px-2 text-xs text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {PLAYBACK_SPEEDS.map((value) => <option key={value} value={value}>{value}×</option>)}
            </select>

            {qualities.length || levels.length ? (
              <select
                aria-label="Video quality"
                value={quality}
                onChange={(event) => changeQuality(event.target.value)}
                className="h-9 max-w-28 rounded-lg border border-primary-foreground/15 bg-primary-deep px-2 text-xs text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <option value="auto">Auto</option>
                {qualities.map((item) => <option key={item.label} value={item.label}>{item.label}</option>)}
                {!qualities.length ? levels.map((level) => (
                  <option key={level.index} value={`hls-${level.index}`}>{level.label}</option>
                )) : null}
              </select>
            ) : null}

            {subtitles.length ? (
              <label className="relative flex items-center" title="Subtitles">
                <Captions className="pointer-events-none absolute left-2 size-4" />
                <select
                  aria-label="Subtitles"
                  value={activeSubtitle}
                  onChange={(event) => setActiveSubtitle(Number(event.target.value))}
                  className="h-9 max-w-28 rounded-lg border border-primary-foreground/15 bg-primary-deep pl-7 pr-2 text-xs text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <option value={-1}>Off</option>
                  {subtitles.map((track, index) => <option key={`${track.srcLang}-${index}`} value={index}>{track.label}</option>)}
                </select>
              </label>
            ) : null}

            <PlayerButton label="Picture in picture" onClick={() => void togglePictureInPicture()} className="hidden md:inline-flex">
              <PictureInPicture2 className="size-5" />
            </PlayerButton>
            <PlayerButton label={fullscreen ? "Exit fullscreen" : "Fullscreen"} onClick={() => void toggleFullscreen()}>
              {fullscreen ? <Minimize className="size-5" /> : <Maximize className="size-5" />}
            </PlayerButton>
          </div>
        </div>
      </div>
    </div>
  );
});

function PlayerButton({
  label,
  onClick,
  className,
  children,
}: {
  label: string;
  onClick: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        "inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-primary-foreground transition hover:bg-primary-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
        className,
      )}
    >
      {children}
    </button>
  );
}
