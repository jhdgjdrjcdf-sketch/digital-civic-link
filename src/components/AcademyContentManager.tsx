
import { useMemo, useState } from "react";
import {
  BookOpen,
  GraduationCap,
  Layers3,
  Plus,
  Search,
  Pencil,
  Clock3,
  Video,
  FileText,
  X,
  Save,
  RefreshCw,
  Sparkles,
  ChevronDown,
  PlayCircle,
  BookMarked,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import {
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { uploadAcademyFile } from "@/components/CourseCover";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type Course = {
  id: string;
  title: string;
};

type Module = {
  id: string;
  title: string;
  position: number;
};

type Lesson = {
  id: string;
  course_id: string;
  module_id: string | null;
  title: string;
  content: string;
  video_url: string | null;
  position: number;
  duration_minutes: number;
  is_required: boolean;
};

const VIDEO_LIMIT = 50 * 1024 * 1024;

const initialForm = {
  title: "",
  content: "",
  moduleId: "",
  duration: "10",
  videoUrl: "",
  required: true,
};

export function AcademyContentManager() {
  const qc = useQueryClient();

  const [courseId, setCourseId] = useState("");
  const [moduleTitle, setModuleTitle] = useState("");
  const [lessonId, setLessonId] = useState("");
  const [form, setForm] = useState(initialForm);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [showEditor, setShowEditor] = useState(false);
  const [showModuleForm, setShowModuleForm] = useState(false);

  const courses = useQuery({
    queryKey: ["academy-admin-courses"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("courses")
        .select("id, title")
        .order("created_at", { ascending: false });

      if (error) throw error;
      return (data ?? []) as Course[];
    },
  });

  const modules = useQuery({
    queryKey: ["academy-admin-modules", courseId],
    enabled: Boolean(courseId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("course_modules")
        .select("id, title, position")
        .eq("course_id", courseId)
        .order("position");

      if (error) throw error;
      return (data ?? []) as Module[];
    },
  });

  const lessons = useQuery({
    queryKey: ["academy-admin-lessons", courseId],
    enabled: Boolean(courseId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("lessons")
        .select("*")
        .eq("course_id", courseId)
        .order("position");

      if (error) throw error;
      return (data ?? []) as Lesson[];
    },
  });

  const selectedCourse = courses.data?.find(
    (course) => course.id === courseId
  );

  const filteredLessons = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();

    if (!term) return lessons.data ?? [];

    return (lessons.data ?? []).filter((lesson) =>
      lesson.title.toLowerCase().includes(term)
    );
  }, [lessons.data, searchTerm]);

  const totalDuration = useMemo(
    () =>
      (lessons.data ?? []).reduce(
        (total, lesson) => total + (lesson.duration_minutes || 0),
        0
      ),
    [lessons.data]
  );

  function resetLesson() {
    setLessonId("");
    setForm(initialForm);
    setVideoFile(null);
    setShowEditor(false);
  }

  function updateForm<K extends keyof typeof initialForm>(
    key: K,
    value: (typeof initialForm)[K]
  ) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function selectCourse(id: string) {
    setCourseId(id);
    setSearchTerm("");
    setShowModuleForm(false);
    resetLesson();
  }

  function editLesson(lesson: Lesson) {
    setLessonId(lesson.id);
    setForm({
      title: lesson.title,
      content: lesson.content ?? "",
      moduleId: lesson.module_id ?? "",
      duration: String(lesson.duration_minutes ?? 10),
      videoUrl: lesson.video_url ?? "",
      required: lesson.is_required,
    });
    setVideoFile(null);
    setShowEditor(true);

    document
      .getElementById("academy-lesson-editor")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const addModule = useMutation({
    mutationFn: async () => {
      if (!courseId) {
        throw new Error("اختر دورة أولاً");
      }

      if (!moduleTitle.trim()) {
        throw new Error("اكتب اسم الوحدة التعليمية");
      }

      const { error } = await supabase
        .from("course_modules")
        .insert({
          course_id: courseId,
          title: moduleTitle.trim(),
          position: (modules.data?.length ?? 0) + 1,
        });

      if (error) throw error;
    },
    onSuccess: async () => {
      setModuleTitle("");
      setShowModuleForm(false);

      await qc.invalidateQueries({
        queryKey: ["academy-admin-modules", courseId],
      });

      toast.success("تم إنشاء الوحدة التعليمية");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const saveLesson = useMutation({
    mutationFn: async () => {
      if (!courseId) {
        throw new Error("اختر دورة تعليمية");
      }

      if (!form.title.trim()) {
        throw new Error("عنوان الدرس مطلوب");
      }

      const durationValue = Number(form.duration);

      if (
        !Number.isFinite(durationValue) ||
        durationValue < 1 ||
        durationValue > 600
      ) {
        throw new Error("مدة الدرس يجب أن تكون بين 1 و600 دقيقة");
      }

      let finalVideoUrl = form.videoUrl.trim() || null;

      if (videoFile) {
        if (!["video/mp4", "video/webm"].includes(videoFile.type)) {
          throw new Error("صيغة الفيديو يجب أن تكون MP4 أو WebM");
        }

        if (videoFile.size > VIDEO_LIMIT) {
          throw new Error("حجم الفيديو يتجاوز الحد الحالي وهو 50 MB");
        }

        finalVideoUrl = await uploadAcademyFile(
          courseId,
          "lessons",
          videoFile
        );
      }

      const currentLesson = lessons.data?.find(
        (lesson) => lesson.id === lessonId
      );

      const payload = {
        course_id: courseId,
        module_id: form.moduleId || null,
        title: form.title.trim(),
        content: form.content.trim(),
        video_url: finalVideoUrl,
        duration_minutes: durationValue,
        position: currentLesson
          ? currentLesson.position
          : (lessons.data?.length ?? 0) + 1,
        is_required: form.required,
      };

      const result = lessonId
        ? await supabase
            .from("lessons")
            .update(payload)
            .eq("id", lessonId)
        : await supabase.from("lessons").insert(payload);

      if (result.error) throw result.error;
    },
    onSuccess: async () => {
      resetLesson();

      await Promise.all([
        qc.invalidateQueries({
          queryKey: ["academy-admin-lessons", courseId],
        }),
        qc.invalidateQueries({ queryKey: ["academy"] }),
      ]);

      toast.success("تم حفظ الدرس بنجاح");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const isSaving = saveLesson.isPending;
  const isAddingModule = addModule.isPending;

  return (
    <section
      dir="rtl"
      className="space-y-6"
      aria-label="إدارة محتوى أكاديمية القيادة"
    >
      {/* Academy heading */}
      <div className="relative overflow-hidden rounded-2xl border border-border bg-gradient-to-br from-[#0B1F3A] via-[#102B4C] to-[#173B5D] p-5 text-white shadow-lg sm:p-7">
        <div className="pointer-events-none absolute -left-12 -top-16 size-56 rounded-full border border-white/10" />
        <div className="pointer-events-none absolute -left-4 -top-8 size-40 rounded-full border border-white/10" />

        <div className="relative flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs text-white/80">
              <Sparkles className="size-3.5 text-amber-300" />
              ACADEMY MANAGEMENT CENTER
            </div>

            <div>
              <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
                مركز إدارة الأكاديمية
              </h2>
              <p className="mt-2 max-w-xl text-sm leading-7 text-white/70">
                إدارة المناهج والوحدات والدروس والمواد التعليمية من مساحة
                عمل موحدة.
              </p>
            </div>
          </div>

          <div className="flex size-16 shrink-0 items-center justify-center rounded-2xl border border-white/15 bg-white/10 shadow-inner sm:size-20">
            <GraduationCap className="size-9 text-amber-300 sm:size-11" />
          </div>
        </div>
      </div>

      {/* Loading and errors */}
      {courses.isPending && (
        <div className="flex items-center justify-center gap-3 rounded-xl border bg-card p-8 text-sm text-muted-foreground">
          <RefreshCw className="size-4 animate-spin" />
          جارٍ تحميل الدورات التعليمية...
        </div>
      )}

      {courses.isError && (
        <div
          className="flex flex-col items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-6 text-center"
          role="alert"
        >
          <AlertCircle className="size-7 text-destructive" />
          <p className="font-semibold">تعذر تحميل الدورات</p>
          <p className="text-sm text-muted-foreground">
            {courses.error.message}
          </p>
          <Button
            variant="outline"
            onClick={() => courses.refetch()}
          >
            إعادة المحاولة
          </Button>
        </div>
      )}

      {/* Statistics */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard
          icon={BookOpen}
          label="الدورات المتاحة"
          value={courses.data?.length ?? 0}
          detail="الدورات المسجلة في النظام"
        />
        <StatCard
          icon={Layers3}
          label="الوحدات التعليمية"
          value={modules.data?.length ?? 0}
          detail="في الدورة المحددة"
        />
        <StatCard
          icon={PlayCircle}
          label="إجمالي الدروس"
          value={lessons.data?.length ?? 0}
          detail="المحتوى التعليمي"
        />
        <StatCard
          icon={Clock3}
          label="مدة المحتوى"
          value={`${totalDuration} د`}
          detail="مجموع دقائق الدروس"
        />
      </div>

      {/* Course selector */}
      <div className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <BookMarked className="size-5" />
          </div>
          <div>
            <h3 className="font-bold">مساحة العمل التعليمية</h3>
            <p className="text-xs text-muted-foreground">
              اختر الدورة لإدارة محتواها
            </p>
          </div>
        </div>

        <div className="relative">
          <select
            aria-label="اختر الدورة التعليمية"
            className="h-12 w-full appearance-none rounded-xl border border-input bg-background px-4 pl-10 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"
            value={courseId}
            onChange={(event) => selectCourse(event.target.value)}
            disabled={courses.isPending || courses.isError}
          >
            <option value="">اختر دورة تعليمية...</option>
            {courses.data?.map((course) => (
              <option key={course.id} value={course.id}>
                {course.title}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        </div>

        {selectedCourse && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/50 p-3">
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">الدورة المحددة</p>
              <p className="truncate font-semibold">
                {selectedCourse.title}
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="size-3.5" />
              مساحة العمل جاهزة
            </span>
          </div>
        )}
      </div>

      {/* Empty state */}
      {!courses.isPending && !courses.isError && !courses.data?.length && (
        <div className="rounded-2xl border border-dashed p-10 text-center">
          <GraduationCap className="mx-auto mb-3 size-10 text-muted-foreground" />
          <h3 className="font-bold">لا توجد دورات بعد</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            أضف دورة من قسم إدارة الدورات أولاً، ثم ستظهر هنا.
          </p>
        </div>
      )}

      {/* Course workspace */}
      {courseId && (
        <div className="space-y-5">
          {/* Workspace toolbar */}
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h3 className="text-lg font-bold">محتوى الدورة</h3>
              <p className="text-sm text-muted-foreground">
                تنظيم الوحدات وإدارة الدروس والمواد
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={() => setShowModuleForm((value) => !value)}
                className="flex-1 sm:flex-none"
              >
                <Layers3 className="ml-2 size-4" />
                إضافة وحدة
              </Button>

              <Button
                onClick={() => {
                  resetLesson();
                  setShowEditor(true);
                  document
                    .getElementById("academy-lesson-editor")
                    ?.scrollIntoView({ behavior: "smooth" });
                }}
                className="flex-1 sm:flex-none"
              >
                <Plus className="ml-2 size-4" />
                إضافة درس
              </Button>
            </div>
          </div>

          {/* Add module panel */}
          {showModuleForm && (
            <div className="rounded-2xl border border-primary/20 bg-primary/[0.03] p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h4 className="font-bold">إنشاء وحدة تعليمية</h4>
                  <p className="text-xs text-muted-foreground">
                    أضف مرحلة أو فصلاً جديداً إلى الدورة
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="إغلاق"
                  onClick={() => setShowModuleForm(false)}
                  className="rounded-lg p-2 text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <X className="size-4" />
                </button>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  value={moduleTitle}
                  onChange={(event) => setModuleTitle(event.target.value)}
                  placeholder="مثال: الوحدة الأولى - أساسيات القيادة"
                  aria-label="اسم الوحدة التعليمية"
                  maxLength={120}
                />
                <Button
                  disabled={isAddingModule || !moduleTitle.trim()}
                  onClick={() => addModule.mutate()}
                  className="sm:min-w-36"
                >
                  {isAddingModule ? (
                    <RefreshCw className="ml-2 size-4 animate-spin" />
                  ) : (
                    <Plus className="ml-2 size-4" />
                  )}
                  إنشاء الوحدة
                </Button>
              </div>
            </div>
          )}

          {/* Lesson editor */}
          {showEditor && (
            <div
              id="academy-lesson-editor"
              className="scroll-mt-6 overflow-hidden rounded-2xl border border-primary/20 bg-card shadow-sm"
            >
              <div className="flex items-center justify-between gap-3 border-b bg-muted/40 p-4 sm:px-5">
                <div className="flex items-center gap-3">
                  <div className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <FileText className="size-5" />
                  </div>
                  <div>
                    <h3 className="font-bold">
                      {lessonId ? "تحرير الدرس" : "إنشاء درس جديد"}
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      بيانات الدرس والمحتوى والوسائط
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  aria-label="إغلاق محرر الدرس"
                  onClick={resetLesson}
                  className="rounded-lg p-2 text-muted-foreground transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <X className="size-5" />
                </button>
              </div>

              <div className="space-y-5 p-4 sm:p-5">
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2 md:col-span-2">
                    <Label htmlFor="academy-lesson-title">
                      عنوان الدرس *
                    </Label>
                    <Input
                      id="academy-lesson-title"
                      value={form.title}
                      onChange={(event) =>
                        updateForm("title", event.target.value)
                      }
                      placeholder="اكتب عنواناً واضحاً للدرس"
                      maxLength={180}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="academy-lesson-module">
                      الوحدة التعليمية
                    </Label>
                    <select
                      id="academy-lesson-module"
                      className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-primary/20"
                      value={form.moduleId}
                      onChange={(event) =>
                        updateForm("moduleId", event.target.value)
                      }
                    >
                      <option value="">بدون وحدة</option>
                      {modules.data?.map((module) => (
                        <option key={module.id} value={module.id}>
                          {module.title}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="academy-lesson-duration">
                      مدة الدرس بالدقائق
                    </Label>
                    <Input
                      id="academy-lesson-duration"
                      type="number"
                      min="1"
                      max="600"
                      value={form.duration}
                      onChange={(event) =>
                        updateForm("duration", event.target.value)
                      }
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="academy-lesson-content">
                    المحتوى التعليمي
                  </Label>
                  <Textarea
                    id="academy-lesson-content"
                    value={form.content}
                    onChange={(event) =>
                      updateForm("content", event.target.value)
                    }
                    placeholder="اكتب شرح الدرس والأهداف والمعلومات التعليمية..."
                    rows={7}
                    className="resize-y leading-7"
                  />
                  <p className="text-xs text-muted-foreground">
                    يمكنك كتابة شرح الدرس والنقاط الأساسية والمواد النصية.
                  </p>
                </div>

                {/* Video upload */}
                <div className="rounded-xl border border-border bg-muted/20 p-4">
                  <div className="mb-4 flex items-center gap-3">
                    <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <Video className="size-5" />
                    </div>
                    <div>
                      <h4 className="font-semibold">المحتوى المرئي</h4>
                      <p className="text-xs text-muted-foreground">
                        ارفع فيديو أو أضف رابطاً خارجياً
                      </p>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="space-y-2">
                      <Label htmlFor="academy-video-file">
                        رفع ملف فيديو
                      </Label>
                      <Input
                        id="academy-video-file"
                        type="file"
                        accept="video/mp4,video/webm"
                        onChange={(event) =>
                          setVideoFile(
                            event.target.files?.[0] ?? null
                          )
                        }
                        className="cursor-pointer file:ml-3 file:rounded-md file:border-0 file:bg-primary/10 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-primary"
                      />
                      <p className="text-xs text-muted-foreground">
                        MP4 أو WebM — الحد الأقصى الحالي 50 MB.
                      </p>
                      {videoFile && (
                        <div className="flex items-center justify-between gap-2 rounded-lg bg-primary/5 p-3 text-sm">
                          <span className="truncate">{videoFile.name}</span>
                          <span className="shrink-0 text-xs text-muted-foreground">
                            {(videoFile.size / (1024 * 1024)).toFixed(1)} MB
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="relative flex items-center gap-3 py-1">
                      <div className="h-px flex-1 bg-border" />
                      <span className="text-xs text-muted-foreground">
                        أو استخدم رابطاً خارجياً
                      </span>
                      <div className="h-px flex-1 bg-border" />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="academy-video-url">
                        رابط الفيديو
                      </Label>
                      <Input
                        id="academy-video-url"
                        type="url"
                        value={form.videoUrl}
                        onChange={(event) =>
                          updateForm("videoUrl", event.target.value)
                        }
                        placeholder="https://..."
                        dir="ltr"
                      />
                      <p className="text-xs text-muted-foreground">
                        YouTube أو Vimeo أو رابط فيديو مباشر.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Required lesson */}
                <label className="flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition hover:bg-muted/30">
                  <input
                    type="checkbox"
                    checked={form.required}
                    onChange={(event) =>
                      updateForm("required", event.target.checked)
                    }
                    className="mt-1 size-4 accent-primary"
                  />
                  <span>
                    <span className="block text-sm font-semibold">
                      درس إلزامي
                    </span>
                    <span className="mt-1 block text-xs text-muted-foreground">
                      اعتبر هذا الدرس مطلوباً لإكمال الدورة التعليمية.
                    </span>
                  </span>
                </label>

                {/* Editor actions */}
                <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
                  <Button
                    variant="outline"
                    onClick={resetLesson}
                    disabled={isSaving}
                  >
                    إلغاء
                  </Button>

                  <Button
                    onClick={() => saveLesson.mutate()}
                    disabled={isSaving || !form.title.trim()}
                    className="sm:min-w-40"
                  >
                    {isSaving ? (
                      <RefreshCw className="ml-2 size-4 animate-spin" />
                    ) : (
                      <Save className="ml-2 size-4" />
                    )}
                    {isSaving ? "جارٍ الحفظ..." : "حفظ الدرس"}
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* Modules overview */}
          <div className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-bold">الوحدات التعليمية</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  الهيكل التنظيمي للدورة
                </p>
              </div>
              <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                {modules.data?.length ?? 0} وحدة
              </span>
            </div>

            {modules.isPending ? (
              <LoadingMessage text="جارٍ تحميل الوحدات..." />
            ) : modules.isError ? (
              <InlineError
                message={modules.error.message}
                onRetry={() => modules.refetch()}
              />
            ) : modules.data?.length ? (
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {modules.data.map((module, index) => {
                  const moduleLessons =
                    lessons.data?.filter(
                      (lesson) => lesson.module_id === module.id
                    ).length ?? 0;

                  return (
                    <div
                      key={module.id}
                      className="flex items-center gap-3 rounded-xl border bg-background p-3 transition hover:border-primary/30 hover:shadow-sm"
                    >
                      <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <span className="text-sm font-bold">
                          {index + 1}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">
                          {module.title}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {moduleLessons} درس
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <EmptyMessage text="لم تتم إضافة وحدات لهذه الدورة بعد." />
            )}
          </div>

          {/* Lessons list */}
          <div className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
            <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <h3 className="font-bold">مكتبة الدروس</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  عرض وتحرير جميع دروس الدورة
                </p>
              </div>
              <div className="relative w-full sm:max-w-xs">
                <Search className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={searchTerm}
                  onChange={(event) => setSearchTerm(event.target.value)}
                  placeholder="ابحث عن درس..."
                  className="pr-9"
                  aria-label="البحث في الدروس"
                />
              </div>
            </div>

            {lessons.isPending ? (
              <LoadingMessage text="جارٍ تحميل الدروس..." />
            ) : lessons.isError ? (
              <InlineError
                message={lessons.error.message}
                onRetry={() => lessons.refetch()}
              />
            ) : filteredLessons.length ? (
              <div className="space-y-2">
                {filteredLessons.map((lesson, index) => {
                  const module = modules.data?.find(
                    (item) => item.id === lesson.module_id
                  );

                  return (
                    <article
                      key={lesson.id}
                      className="group flex flex-col gap-3 rounded-xl border bg-background p-3 transition hover:border-primary/30 hover:shadow-sm sm:flex-row sm:items-center sm:p-4"
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground transition group-hover:bg-primary/10 group-hover:text-primary">
                          <PlayCircle className="size-5" />
                        </div>

                        <div className="min-w-0 flex-1 sm:hidden">
                          <p className="truncate text-sm font-semibold">
                            {lesson.title}
                          </p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {lesson.duration_minutes} دقيقة
                          </p>
                        </div>
                      </div>

                      <div className="hidden min-w-0 flex-1 sm:block">
                        <p className="truncate text-sm font-semibold">
                          {lesson.title}
                        </p>
                        <p className="mt-1 truncate text-xs text-muted-foreground">
                          {module?.title ?? "بدون وحدة"}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground">
                          <Clock3 className="size-3.5" />
                          {lesson.duration_minutes} د
                        </span>

                        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground">
                          <Video className="size-3.5" />
                          {lesson.video_url ? "فيديو" : "نصي"}
                        </span>

                        <span
                          className={
                            lesson.is_required
                              ? "rounded-full bg-amber-500/10 px-2.5 py-1 text-xs text-amber-700 dark:text-amber-300"
                              : "rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground"
                          }
                        >
                          {lesson.is_required ? "إلزامي" : "اختياري"}
                        </span>

                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => editLesson(lesson)}
                          aria-label={`تعديل الدرس ${lesson.title}`}
                        >
                          <Pencil className="ml-1.5 size-3.5" />
                          تعديل
                        </Button>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <EmptyMessage
                text={
                  searchTerm
                    ? "لا توجد دروس تطابق عبارة البحث."
                    : "لا توجد دروس في هذه الدورة حتى الآن."
                }
              />
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  detail,
}: {
  icon: React.ElementType;
  label: string;
  value: string | number;
  detail: string;
}) {
  return (
    <div className="rounded-2xl border border-border bg-card p-3 shadow-sm sm:p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary sm:size-10">
          <Icon className="size-4 sm:size-5" />
        </div>
        <span className="text-[10px] font-medium text-muted-foreground sm:text-xs">
          ACADEMY
        </span>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-bold tabular-nums sm:text-2xl">
        {value}
      </p>
      <p className="mt-1 line-clamp-1 text-[10px] text-muted-foreground sm:text-xs">
        {detail}
      </p>
    </div>
  );
}

function LoadingMessage({ text }: { text: string }) {
  return (
    <div className="flex items-center justify-center gap-2 rounded-xl bg-muted/30 p-7 text-sm text-muted-foreground">
      <RefreshCw className="size-4 animate-spin" />
      {text}
    </div>
  );
}

function EmptyMessage({ text }: { text: string }) {
  return (
    <div className="rounded-xl border border-dashed bg-muted/20 p-8 text-center">
      <BookOpen className="mx-auto mb-2 size-7 text-muted-foreground" />
      <p className="text-sm text-muted-foreground">{text}</p>
    </div>
  );
}

function InlineError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div
      className="flex flex-col items-center gap-2 rounded-xl bg-destructive/5 p-5 text-center"
      role="alert"
    >
      <AlertCircle className="size-5 text-destructive" />
      <p className="text-sm text-muted-foreground">{message}</p>
      <Button size="sm" variant="outline" onClick={onRetry}>
        إعادة المحاولة
      </Button>
    </div>
  );
}
