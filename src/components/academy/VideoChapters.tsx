import { ListVideo } from "lucide-react";

import { formatVideoTime, type VideoChapter } from "@/lib/video-config";
import { cn } from "@/lib/utils";

export function VideoChapters({
  chapters,
  currentTime,
  onSelect,
}: {
  chapters: VideoChapter[];
  currentTime?: number;
  onSelect: (start: number) => void;
}) {
  if (!chapters.length) return null;

  return (
    <section aria-labelledby="video-chapters-title" className="card-soft overflow-hidden">
      <div className="flex items-center gap-2 border-b px-4 py-3">
        <ListVideo className="size-4 text-accent" />
        <h2 id="video-chapters-title" className="text-sm font-bold">Chapters</h2>
        <span className="ml-auto text-xs text-muted-foreground">{chapters.length}</span>
      </div>
      <ol className="divide-y divide-border">
        {chapters.map((chapter, index) => {
          const next = chapters[index + 1];
          const active = currentTime !== undefined && currentTime >= chapter.start &&
            (!next || currentTime < next.start);
          return (
            <li key={`${chapter.start}-${chapter.title}`}>
              <button
                type="button"
                onClick={() => onSelect(chapter.start)}
                aria-current={active ? "true" : undefined}
                className={cn(
                  "flex w-full items-center gap-3 px-4 py-3 text-left text-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                  active && "bg-muted font-semibold",
                )}
              >
                <span className="shrink-0 rounded-md bg-muted px-2 py-1 font-mono text-xs text-muted-foreground">
                  {formatVideoTime(chapter.start)}
                </span>
                <span>{chapter.title}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
