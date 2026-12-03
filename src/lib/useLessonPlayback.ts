import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef } from "react";

import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/lib/auth";
import { ACADEMY_BUCKET } from "@/components/CourseCover";
import type { VideoQuality, VideoSubtitle } from "@/lib/video-config";

const SAVE_INTERVAL = 10_000;

type Playback = {
  position_seconds: number;
  duration_seconds: number;
  updated_at: string;
};

export function useLessonPlayback(lessonId: string | undefined, enrolled: boolean) {
  const { data: session } = useSession();
  const userId = session?.user.id;
  const queryClient = useQueryClient();
  const latest = useRef({ position: 0, duration: 0 });
  const lastSavedAt = useRef(0);
  const saving = useRef(false);
  const queued = useRef(false);

  const query = useQuery({
    queryKey: ["academy", "playback", userId, lessonId],
    enabled: Boolean(userId && lessonId && enrolled),
    queryFn: async (): Promise<Playback | null> => {
      const { data, error } = await supabase
        .from("lesson_playback")
        .select("position_seconds, duration_seconds, updated_at")
        .eq("lesson_id", lessonId as string)
        .maybeSingle();
      if (error) throw error;
      return data as Playback | null;
    },
  });

  useEffect(() => {
    latest.current = { position: 0, duration: 0 };
    lastSavedAt.current = 0;
    saving.current = false;
    queued.current = false;
  }, [lessonId]);

  const saveLatest = useCallback(async () => {
    if (!lessonId || !enrolled || saving.current) return;
    saving.current = true;
    const snapshot = { ...latest.current };
    try {
      const { error } = await supabase.rpc("save_lesson_playback", {
        _lesson_id: lessonId,
        _position_seconds: snapshot.position,
        _duration_seconds: snapshot.duration,
      });
      if (error) throw error;
      lastSavedAt.current = Date.now();
      queryClient.setQueryData(["academy", "playback", userId, lessonId], {
        position_seconds: snapshot.position,
        duration_seconds: snapshot.duration,
        updated_at: new Date().toISOString(),
      } satisfies Playback);
    } finally {
      saving.current = false;
      if (queued.current) {
        queued.current = false;
        void saveLatest().catch(() => {
          // The next player event retries; playback itself must remain uninterrupted.
        });
      }
    }
  }, [enrolled, lessonId, queryClient, userId]);

  const reportProgress = useCallback(
    (position: number, duration: number, force = false) => {
      if (!lessonId || !enrolled || !Number.isFinite(position) || !Number.isFinite(duration)) return;
      latest.current = {
        position: Math.max(0, Math.min(604800, position)),
        duration: Math.max(0, Math.min(604800, duration)),
      };
      if (!force && Date.now() - lastSavedAt.current < SAVE_INTERVAL) return;
      if (saving.current) {
        queued.current = true;
        return;
      }
      void saveLatest().catch(() => {
        // A transient save failure must not interrupt learning.
      });
    },
    [enrolled, lessonId, saveLatest],
  );

  useEffect(() => {
    return () => {
      if (!lessonId || !enrolled || latest.current.position <= 0) return;
      void supabase.rpc("save_lesson_playback", {
        _lesson_id: lessonId,
        _position_seconds: latest.current.position,
        _duration_seconds: latest.current.duration,
      });
    };
  }, [enrolled, lessonId]);

  return { ...query, reportProgress };
}

export function useResolvedVideoOptions(subtitles: VideoSubtitle[], qualities: VideoQuality[]) {
  const signature = JSON.stringify({ subtitles, qualities });
  return useQuery({
    queryKey: ["academy", "video-options", signature],
    staleTime: 45 * 60_000,
    queryFn: async () => {
      const resolve = async (path: string) => {
        if (/^https?:\/\//i.test(path)) return path;
        const { data, error } = await supabase.storage
          .from(ACADEMY_BUCKET)
          .createSignedUrl(path, 60 * 60);
        if (error) throw error;
        return data.signedUrl;
      };

      const [resolvedSubtitles, resolvedQualities] = await Promise.all([
        Promise.all(subtitles.map(async (track) => ({ ...track, src: await resolve(track.src) }))),
        Promise.all(qualities.map(async (quality) => ({ ...quality, url: await resolve(quality.url) }))),
      ]);
      return { subtitles: resolvedSubtitles, qualities: resolvedQualities };
    },
  });
}
