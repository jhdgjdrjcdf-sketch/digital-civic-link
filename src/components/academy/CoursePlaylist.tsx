import { CheckCircle2, Circle, LockKeyhole, Play } from "lucide-react";

import type { CourseModule, Lesson } from "@/lib/academy";
import { cn } from "@/lib/utils";

export function CoursePlaylist({
  lessons,
  modules,
  currentId,
  completedIds,
  onSelect,
}: {
  lessons: Lesson[];
  modules: CourseModule[];
  currentId: string | undefined;
  completedIds: Set<string>;
  onSelect: (lesson: Lesson) => void;
}) {
  const groups = [
    ...modules.map((module) => ({
      id: module.id,
      title: module.title,
      lessons: lessons.filter((lesson) => lesson.module_id === module.id),
    })),
    {
      id: "ungrouped",
      title: modules.length ? "Additional lessons" : "Course lessons",
      lessons: lessons.filter((lesson) => !lesson.module_id),
    },
  ].filter((group) => group.lessons.length);

  return (
    <aside className="card-soft overflow-hidden" aria-label="Course playlist">
      <div className="border-b p-4">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Your course</p>
        <h2 className="mt-1 font-bold">Course content</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          {completedIds.size} of {lessons.length} lessons completed
        </p>
      </div>
      <div className="max-h-[32rem] overflow-y-auto xl:max-h-[calc(100vh-19rem)]">
        {groups.map((group) => (
          <section key={group.id} className="border-b last:border-b-0">
            <h3 className="bg-muted/60 px-4 py-2.5 text-xs font-bold">{group.title}</h3>
            <ol className="divide-y divide-border">
              {group.lessons.map((lesson) => {
                const done = completedIds.has(lesson.id);
                const current = currentId === lesson.id;
                const locked = Boolean(lesson.unlock_after_lesson_id && !completedIds.has(lesson.unlock_after_lesson_id));
                return (
                  <li key={lesson.id}>
                    <button
                      type="button"
                      disabled={locked}
                      onClick={() => onSelect(lesson)}
                      aria-current={current ? "true" : undefined}
                      className={cn(
                        "flex w-full items-start gap-3 p-3.5 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-55",
                        current && "bg-primary/5",
                      )}
                    >
                      <span className={cn("mt-0.5", done ? "text-success" : current ? "text-accent" : "text-muted-foreground")}>
                        {locked ? <LockKeyhole className="size-4" /> : done ? <CheckCircle2 className="size-4" /> : current ? <Play className="size-4 fill-current" /> : <Circle className="size-4" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={cn("block text-sm leading-snug", current && "font-semibold")}>{lesson.title}</span>
                        <span className="mt-1 block text-xs text-muted-foreground">
                          {locked ? "Complete the previous lesson to unlock" : `${lesson.duration_minutes} min${lesson.video_url ? " · Video" : " · Reading"}`}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
      </div>
    </aside>
  );
}
