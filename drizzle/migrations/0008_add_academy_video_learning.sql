ALTER TABLE public.lessons
  ADD COLUMN video_chapters jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN video_subtitles jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN video_quality_urls jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN completion_threshold integer NOT NULL DEFAULT 90;

ALTER TABLE public.lessons
  ADD CONSTRAINT lessons_video_chapters_array CHECK (jsonb_typeof(video_chapters) = 'array'),
  ADD CONSTRAINT lessons_video_subtitles_array CHECK (jsonb_typeof(video_subtitles) = 'array'),
  ADD CONSTRAINT lessons_video_quality_urls_array CHECK (jsonb_typeof(video_quality_urls) = 'array'),
  ADD CONSTRAINT lessons_completion_threshold_range CHECK (completion_threshold BETWEEN 50 AND 100);

CREATE TABLE public.lesson_playback (
  user_id uuid NOT NULL,
  lesson_id uuid NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  position_seconds numeric NOT NULL DEFAULT 0,
  duration_seconds numeric NOT NULL DEFAULT 0,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, lesson_id),
  CONSTRAINT lesson_playback_position_range CHECK (position_seconds BETWEEN 0 AND 604800),
  CONSTRAINT lesson_playback_duration_range CHECK (duration_seconds BETWEEN 0 AND 604800)
);

GRANT SELECT ON public.lesson_playback TO authenticated;
GRANT ALL ON public.lesson_playback TO service_role;

ALTER TABLE public.lesson_playback ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Learners read their own playback"
ON public.lesson_playback
FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.save_lesson_playback(
  _lesson_id uuid,
  _position_seconds numeric,
  _duration_seconds numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  cid uuid;
begin
  if uid is null then
    raise exception 'You must be signed in';
  end if;
  if _position_seconds is null or _duration_seconds is null
    or _position_seconds < 0 or _position_seconds > 604800
    or _duration_seconds < 0 or _duration_seconds > 604800 then
    raise exception 'Invalid playback position';
  end if;

  select course_id into cid from public.lessons where id = _lesson_id;
  if cid is null then
    raise exception 'Lesson not found';
  end if;
  if not exists (
    select 1 from public.course_enrollments
    where user_id = uid and course_id = cid
  ) then
    raise exception 'Enrol in this course first';
  end if;

  insert into public.lesson_playback (user_id, lesson_id, position_seconds, duration_seconds, updated_at)
  values (uid, _lesson_id, _position_seconds, _duration_seconds, now())
  on conflict (user_id, lesson_id) do update set
    position_seconds = excluded.position_seconds,
    duration_seconds = excluded.duration_seconds,
    updated_at = now();

  update public.course_enrollments
  set last_lesson_id = _lesson_id,
      status = case when status = 'enrolled' then 'in_progress' else status end
  where user_id = uid and course_id = cid;

  return jsonb_build_object(
    'lesson_id', _lesson_id,
    'position_seconds', _position_seconds,
    'duration_seconds', _duration_seconds,
    'saved', true
  );
end;
$function$;

REVOKE EXECUTE ON FUNCTION public.save_lesson_playback(uuid, numeric, numeric) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.save_lesson_playback(uuid, numeric, numeric) TO authenticated, service_role;

COMMENT ON TABLE public.lesson_playback IS 'Private resumable video positions; writes require an active enrolment through save_lesson_playback.';
COMMENT ON COLUMN public.lessons.video_chapters IS 'Ordered chapter objects: title and start seconds.';
COMMENT ON COLUMN public.lessons.video_subtitles IS 'WebVTT subtitle tracks: label, language code, and URL or academy-media path.';
COMMENT ON COLUMN public.lessons.video_quality_urls IS 'Optional labelled direct-video renditions; HLS levels are detected automatically.';