
import { supabase } from "@/integrations/supabase/client";

const ENGINE_URL = import.meta.env["VITE_ACADEMY_ENGINE_URL"] as
  | string
  | undefined;

type RpcName =
  | "course_progress"
  | "complete_lesson"
  | "finalize_course";

async function callAcademyEngine<T>(
  functionName: RpcName,
  argumentsData: Record<string, unknown>,
): Promise<T> {
  if (!ENGINE_URL) {
    throw new Error("Academy engine URL is not configured");
  }

  const {
    data: { session },
    error: sessionError,
  } = await supabase.auth.getSession();

  if (sessionError) {
    throw sessionError;
  }

  if (!session?.access_token) {
    throw new Error("You must sign in first");
  }

  const response = await fetch(
    `${ENGINE_URL.replace(/\/$/, "")}/v1/academy/rpc/${functionName}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify(argumentsData),
    },
  );

  if (!response.ok) {
    throw new Error(`Academy engine error: ${response.status}`);
  }

  return (await response.json()) as T;
}

export function getCourseProgress<T = unknown>(
  courseId: string,
) {
  return callAcademyEngine<T>("course_progress", {
    _course_id: courseId,
  });
}

export function completeAcademyLesson<T = unknown>(
  lessonId: string,
) {
  return callAcademyEngine<T>("complete_lesson", {
    _lesson_id: lessonId,
  });
}

export function finalizeAcademyCourse<T = unknown>(
  courseId: string,
) {
  return callAcademyEngine<T>("finalize_course", {
    _course_id: courseId,
  });
}
