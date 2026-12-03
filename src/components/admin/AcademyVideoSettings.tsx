import { Captions, ListVideo, Settings2 } from "lucide-react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export type AcademyVideoForm = {
  chapters: string;
  subtitles: string;
  qualities: string;
  completionThreshold: string;
  unlockLessonId: string;
};

export function AcademyVideoSettings({
  values,
  lessons,
  currentLessonId,
  onChange,
}: {
  values: AcademyVideoForm;
  lessons: { id: string; title: string }[];
  currentLessonId: string;
  onChange: <K extends keyof AcademyVideoForm>(key: K, value: AcademyVideoForm[K]) => void;
}) {
  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-4" aria-labelledby="advanced-video-settings">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-lg bg-primary/10 text-primary">
          <Settings2 className="size-5" />
        </span>
        <div>
          <h4 id="advanced-video-settings" className="font-semibold">Advanced video learning</h4>
          <p className="text-xs text-muted-foreground">HLS, chapters, subtitles, quality and completion</p>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="academy-completion-threshold">Automatic completion at (%)</Label>
          <Input
            id="academy-completion-threshold"
            type="number"
            min={50}
            max={100}
            value={values.completionThreshold}
            onChange={(event) => onChange("completionThreshold", event.target.value)}
          />
          <p className="text-xs text-muted-foreground">Applies to direct and HLS videos. Manual completion remains available.</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="academy-unlock-lesson">Prerequisite lesson</Label>
          <select
            id="academy-unlock-lesson"
            value={values.unlockLessonId}
            onChange={(event) => onChange("unlockLessonId", event.target.value)}
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="">No prerequisite</option>
            {lessons.filter((lesson) => lesson.id !== currentLessonId).map((lesson) => (
              <option key={lesson.id} value={lesson.id}>{lesson.title}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="academy-video-chapters" className="flex items-center gap-2">
          <ListVideo className="size-4" /> Chapters
        </Label>
        <Textarea
          id="academy-video-chapters"
          dir="ltr"
          rows={4}
          value={values.chapters}
          onChange={(event) => onChange("chapters", event.target.value)}
          placeholder={"00:00 | Introduction\n05:30 | Main discussion"}
          className="font-mono text-xs"
        />
        <p className="text-xs text-muted-foreground">One per line: MM:SS | Chapter title</p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="academy-video-subtitles" className="flex items-center gap-2">
          <Captions className="size-4" /> WebVTT subtitles
        </Label>
        <Textarea
          id="academy-video-subtitles"
          dir="ltr"
          rows={3}
          value={values.subtitles}
          onChange={(event) => onChange("subtitles", event.target.value)}
          placeholder="English | en | https://example.com/english.vtt"
          className="font-mono text-xs"
        />
        <p className="text-xs text-muted-foreground">One per line: Label | language code | .vtt URL or academy file path. External files must allow cross-origin playback.</p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="academy-video-qualities">Optional quality renditions</Label>
        <Textarea
          id="academy-video-qualities"
          dir="ltr"
          rows={3}
          value={values.qualities}
          onChange={(event) => onChange("qualities", event.target.value)}
          placeholder={"720p | https://example.com/video-720.mp4\n1080p | https://example.com/video-1080.mp4"}
          className="font-mono text-xs"
        />
        <p className="text-xs text-muted-foreground">HLS .m3u8 quality levels are detected automatically. Add direct renditions only when separate files exist.</p>
      </div>
    </section>
  );
}
