import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, CheckCircle2, ChevronLeft, PlayCircle } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { AppShell } from "@/components/AppShell";
import { useAcademyFileUrl, videoEmbedUrl } from "@/components/CourseCover";
import { LearnExtras } from "@/components/LearnExtras";
import { CoursePlaylist } from "@/components/academy/CoursePlaylist";
import { VideoChapters } from "@/components/academy/VideoChapters";
import { VideoPlayer, type VideoPlayerHandle } from "@/components/academy/VideoPlayer";
import { EmptyState, ErrorState, LoadingList } from "@/components/States";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { friendlyError } from "@/lib/auth";
import { useAcademyActions, useCourse, useCourseProgress, type Lesson } from "@/lib/academy";
import { useLessonPlayback, useResolvedVideoOptions } from "@/lib/useLessonPlayback";
import {
  formatVideoTime,
  readVideoChapters,
  readVideoQualities,
  readVideoSubtitles,
  shouldAutoComplete,
} from "@/lib/video-config";

export const Route = createFileRoute("/academy/learn/$courseId")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Learning — أكاديمية القيادة" },
      { name: "description", content: "Follow lessons and track your course progress." },
      { property: "og:title", content: "Learning — أكاديمية القيادة" },
      { property: "og:description", content: "Follow lessons and track your course progress." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: LearnPage,
});

function LearnPage() {
  const { courseId } = Route.useParams();
  const navigate = useNavigate();
  const query = useCourse(courseId);
  const progress = useCourseProgress(courseId);
  const { completeLesson, setLastLesson, finalize } = useAcademyActions(courseId);
  const lessons = query.data?.lessons ?? [];
  const modules = query.data?.modules ?? [];
  const done = new Set(progress.data?.completed_lesson_ids ?? []);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const current = lessons.find((lesson) => lesson.id === (currentId ?? progress.data?.last_lesson_id)) ?? lessons[0];
  const currentIndex = current ? lessons.findIndex((lesson) => lesson.id === current.id) : -1;
  const previous = currentIndex > 0 ? lessons[currentIndex - 1] : undefined;
  const next = currentIndex >= 0 ? lessons[currentIndex + 1] : undefined;
  const embed = videoEmbedUrl(current?.video_url);
  const video = useAcademyFileUrl(embed ? null : current?.video_url);
  const chapters = readVideoChapters(current?.video_chapters);
  const subtitles = readVideoSubtitles(current?.video_subtitles);
  const qualities = readVideoQualities(current?.video_quality_urls);
  const options = useResolvedVideoOptions(subtitles, qualities);
  const playback = useLessonPlayback(current?.id, Boolean(progress.data?.enrolled && !embed));
  const playerRef = useRef<VideoPlayerHandle>(null);
  const completionRequested = useRef(new Set<string>());

  const completeCurrent = (lesson: Lesson) => {
    if (done.has(lesson.id) || completionRequested.current.has(lesson.id)) return;
    completionRequested.current.add(lesson.id);
    completeLesson.mutate(lesson.id, {
      onSuccess: () => toast.success("Lesson completed. Your progress is saved."),
      onError: (error) => {
        completionRequested.current.delete(lesson.id);
        toast.error(friendlyError(error));
      },
    });
  };

  const selectLesson = (lesson: Lesson) => {
    if (lesson.unlock_after_lesson_id && !done.has(lesson.unlock_after_lesson_id)) {
      toast.info("Complete the prerequisite lesson first.");
      return;
    }
    setCurrentId(lesson.id);
    setLastLesson.mutate(lesson.id, { onError: () => undefined });
  };

  const reportPlayback = (position: number, duration: number, force = false) => {
    if (!current) return;
    playback.reportProgress(position, duration, force);
    if (shouldAutoComplete(position, duration, current.completion_threshold)) completeCurrent(current);
  };

  return (
    <AppShell
      arabicTitle="أكاديمية القيادة"
      title={query.data?.course?.title ?? "Learning"}
      wide
    >
      {query.isPending ? (
        <LoadingList rows={3} />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : !progress.data?.enrolled ? (
        <EmptyState
          title="You're not enrolled"
          description="Join the course to start learning."
          action={<Button asChild size="sm"><Link to="/academy/$courseId" params={{ courseId }}>View course</Link></Button>}
        />
      ) : (
        <div className="mx-auto max-w-7xl space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              to="/academy/$courseId"
              params={{ courseId }}
              className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground transition hover:text-foreground"
            >
              <ChevronLeft className="size-4" /> Course overview
            </Link>
            <Button asChild variant="outline" size="sm">
              <Link to="/academy/my">My learning</Link>
            </Button>
          </div>

          <section className="card-soft space-y-3 p-4" aria-label="Course progress">
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Your progress</p>
                <p className="mt-1 text-sm font-semibold">
                  {progress.data.lessons_done}/{progress.data.lessons_total} required lessons complete
                </p>
              </div>
              <span className="text-2xl font-bold text-primary">{progress.data.percent}%</span>
            </div>
            <Progress value={progress.data.percent} aria-label="Course completion" />
          </section>

          {current ? (
            <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
              <main className="min-w-0 space-y-5">
                <article className="min-w-0 space-y-4">
                  <div>
                    <p className="mb-1 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                      Lesson {currentIndex + 1} of {lessons.length}
                    </p>
                    <h2 className="text-xl font-bold leading-tight sm:text-2xl">{current.title}</h2>
                  </div>

                  {embed ? (
                    <div className="overflow-hidden rounded-2xl bg-primary-deep shadow-raised">
                      <iframe
                        src={embed}
                        title={current.title}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                        className="aspect-video w-full"
                      />
                    </div>
                  ) : video.data && options.data ? (
                    <VideoPlayer
                      key={current.id}
                      ref={playerRef}
                      src={video.data}
                      title={current.title}
                      resumePosition={playback.data?.position_seconds}
                      subtitles={options.data.subtitles}
                      qualities={options.data.qualities}
                      onProgress={reportPlayback}
                      onEnded={() => completeCurrent(current)}
                    />
                  ) : current.video_url ? (
                    <div className="card-soft grid aspect-video place-items-center p-6 text-center">
                      {video.isError || options.isError ? (
                        <ErrorState
                          error={video.error ?? options.error}
                          onRetry={() => { void video.refetch(); void options.refetch(); }}
                        />
                      ) : (
                        <p className="text-sm text-muted-foreground">Preparing your secure video…</p>
                      )}
                    </div>
                  ) : (
                    <div className="card-soft flex items-center gap-3 p-5">
                      <PlayCircle className="size-6 text-accent" />
                      <p className="text-sm text-muted-foreground">This is a reading lesson. Review the material below, then mark it complete.</p>
                    </div>
                  )}

                  {playback.data && playback.data.position_seconds > 5 && !done.has(current.id) ? (
                    <p className="text-xs text-muted-foreground" role="status">
                      Resume saved at {formatVideoTime(playback.data.position_seconds)}. Playback saves automatically.
                    </p>
                  ) : null}

                  <div className="card-soft p-4 sm:p-5">
                    <h3 className="font-bold">About this lesson</h3>
                    <p className="mt-2 whitespace-pre-line text-sm leading-7 text-muted-foreground">{current.content}</p>
                  </div>

                  <VideoChapters chapters={chapters} onSelect={(start) => playerRef.current?.seekTo(start)} />

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Button
                      variant="outline"
                      disabled={!previous}
                      onClick={() => previous && selectLesson(previous)}
                      className="sm:flex-1"
                    >
                      <ArrowLeft className="size-4" /> Previous
                    </Button>
                    <Button
                      disabled={done.has(current.id) || completeLesson.isPending}
                      onClick={() => completeCurrent(current)}
                      className="sm:flex-[1.4]"
                    >
                      <CheckCircle2 className="size-4" />
                      {done.has(current.id) ? "Lesson completed" : completeLesson.isPending ? "Saving…" : "Mark lesson complete"}
                    </Button>
                    <Button
                      variant="outline"
                      disabled={!next}
                      onClick={() => next && selectLesson(next)}
                      className="sm:flex-1"
                    >
                      Next <ArrowRight className="size-4" />
                    </Button>
                  </div>
                </article>
              </main>

              <div className="xl:sticky xl:top-40">
                <CoursePlaylist
                  lessons={lessons}
                  modules={modules}
                  currentId={current.id}
                  completedIds={done}
                  onSelect={selectLesson}
                />
              </div>
            </div>
          ) : (
            <EmptyState title="No lessons yet" description="An instructor needs to add this course's first lesson." />
          )}

          <LearnExtras courseId={courseId} lessonId={current?.id} />

          {progress.data.percent >= 100 ? (
            <Button
              className="w-full"
              disabled={finalize.isPending}
              onClick={() =>
                finalize.mutate(undefined, {
                  onSuccess: (result) =>
                    result.serial
                      ? navigate({ to: "/academy/certificate/$serial", params: { serial: result.serial } })
                      : toast.error("Some requirements are still incomplete."),
                  onError: (error) => toast.error(friendlyError(error)),
                })
              }
            >
              Get my certificate
            </Button>
          ) : null}
        </div>
      )}
    </AppShell>
  );
}
