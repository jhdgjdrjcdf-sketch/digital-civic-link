import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  BellRing,
  CalendarClock,
  CheckCircle2,
  CircleAlert,
  Clock3,
  Eye,
  LoaderCircle,
  Megaphone,
  RefreshCw,
  Send,
  Users,
  XCircle,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { EmptyState, LoadingList } from "@/components/States";
import { IRAQ_GOVERNORATES } from "@/lib/governorates";
import { useRoles, useSession } from "@/lib/auth";
import { cncDb } from "@/lib/notification-center/client";
import {
  NOTIFICATION_AUDIENCE_LABELS,
  NOTIFICATION_CATEGORY_LABELS,
  type NotificationAudience,
  type NotificationCampaign,
  type NotificationCategory,
  type NotificationEventClass,
  type CncJson,
} from "@/lib/notification-center/types";

const MANAGER_ROLES = new Set([
  "super_admin",
  "content_admin",
  "news_editor",
  "event_manager",
  "academy_manager",
]);

const audienceOptions = Object.entries(NOTIFICATION_AUDIENCE_LABELS) as [NotificationAudience, string][];
const categoryOptions = Object.entries(NOTIFICATION_CATEGORY_LABELS) as [NotificationCategory, string][];

function StatusLabel({ status }: { status: NotificationCampaign["status"] }) {
  const styles: Record<NotificationCampaign["status"], string> = {
    draft: "border-slate-300 bg-slate-100 text-slate-700",
    scheduled: "border-blue-300 bg-blue-50 text-blue-700",
    sending: "border-amber-300 bg-amber-50 text-amber-700",
    sent: "border-emerald-300 bg-emerald-50 text-emerald-700",
    cancelled: "border-slate-300 bg-slate-100 text-slate-500",
    failed: "border-red-300 bg-red-50 text-red-700",
  };
  const labels: Record<NotificationCampaign["status"], string> = {
    draft: "مسودة",
    scheduled: "مجدول",
    sending: "قيد الإرسال",
    sent: "أُرسل",
    cancelled: "ملغى",
    failed: "فشل",
  };
  return <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${styles[status]}`}>{labels[status]}</span>;
}

export function NotificationCenter() {
  const { roles, isPending: rolesPending, isSignedIn } = useRoles();
  const { data: session } = useSession();
  const canManage = roles.some((role) => MANAGER_ROLES.has(role));

  const [campaigns, setCampaigns] = useState<NotificationCampaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [category, setCategory] = useState<NotificationCategory>("general");
  const [eventClass, setEventClass] = useState<NotificationEventClass>("optional");
  const [audience, setAudience] = useState<NotificationAudience>("all_users");
  const [governorate, setGovernorate] = useState("");
  const [newMemberDays, setNewMemberDays] = useState("30");
  const [userIds, setUserIds] = useState("");
  const [actionUrl, setActionUrl] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [previewCount, setPreviewCount] = useState<number | null>(null);

  const canManageAllCategories = roles.includes("super_admin") || roles.includes("content_admin");
  const canSetMandatory = canManageAllCategories && category === "security";

  const allowedCategories = useMemo(() => {
    if (roles.includes("super_admin") || roles.includes("content_admin")) return categoryOptions;
    const allowed: NotificationCategory[] = [];
    if (roles.includes("news_editor")) allowed.push("news");
    if (roles.includes("event_manager")) allowed.push("events");
    if (roles.includes("academy_manager")) allowed.push("academy");
    return categoryOptions.filter(([value]) => allowed.includes(value));
  }, [roles]);

  useEffect(() => {
    if (allowedCategories.length > 0 && !allowedCategories.some(([value]) => value === category)) {
      setCategory(allowedCategories[0][0]);
    }
  }, [allowedCategories, category]);


  const allowedAudiences = useMemo(() => {
    if (canManageAllCategories) return audienceOptions;
    if (category === "academy" && roles.includes("academy_manager")) {
      return audienceOptions.filter(([value]) => value === "students" || value === "instructors");
    }
    if (category === "news" && roles.includes("news_editor")) {
      return audienceOptions.filter(([value]) => ["all_users", "members", "new_members", "governorate"].includes(value));
    }
    if (category === "events" && roles.includes("event_manager")) {
      return audienceOptions.filter(([value]) => ["all_users", "members", "new_members", "governorate"].includes(value));
    }
    return [];
  }, [canManageAllCategories, category, roles]);

  useEffect(() => {
    if (allowedAudiences.length > 0 && !allowedAudiences.some(([value]) => value === audience)) {
      setAudience(allowedAudiences[0][0]);
      setPreviewCount(null);
    }
  }, [allowedAudiences, audience]);

  useEffect(() => {
    if (!canSetMandatory) setEventClass("optional");
  }, [canSetMandatory]);

  const audienceFilters = useMemo(() => {
    if (audience === "governorate") return { governorate };
    if (audience === "new_members") return { days: Number(newMemberDays) };
    if (audience === "specific_users") {
      return {
        user_ids: userIds
          .split(/[\n,;]+/)
          .map((value) => value.trim())
          .filter(Boolean),
      };
    }
    return {};
  }, [audience, governorate, newMemberDays, userIds]);

  const loadCampaigns = useCallback(async () => {
    if (!isSignedIn || !canManage) {
      setCampaigns([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    const { data, error: queryError } = await cncDb
      .from("notification_campaigns")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(30);
    if (queryError) {
      setError(queryError.message || "تعذر تحميل سجل الإشعارات.");
      setCampaigns([]);
    } else {
      setCampaigns(data ?? []);
    }
    setLoading(false);
  }, [canManage, isSignedIn]);

  useEffect(() => {
    void loadCampaigns();
  }, [loadCampaigns]);

  async function previewAudience() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { data, error: rpcError } = await cncDb.rpc("cnc_preview_audience", {
        p_audience_type: audience,
        p_audience_filters: audienceFilters as CncJson,
        p_category: category,
        p_event_class: eventClass,
      });
      if (rpcError) throw rpcError;
      setPreviewCount(Number(data ?? 0));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر حساب الجمهور المستهدف.");
      setPreviewCount(null);
    } finally {
      setBusy(false);
    }
  }

  async function createCampaign(mode: "draft" | "send" | "schedule") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (mode === "send" && !window.confirm("هل تريد إرسال هذا الإشعار الآن إلى الجمهور المحدد؟ لا يمكن التراجع عن الإرسال.")) {
        return;
      }
      if (!allowedAudiences.some(([value]) => value === audience)) {
        throw new Error("هذا الجمهور غير متاح لصلاحيات حسابك في هذه الفئة.");
      }
      if (!title.trim() || title.trim().length < 3 || title.trim().length > 180) {
        throw new Error("يجب أن يكون عنوان الإشعار بين 3 و180 حرفاً.");
      }
      if (!body.trim() || body.trim().length > 5000) {
        throw new Error("يجب أن يكون نص الإشعار بين حرف واحد و5000 حرف.");
      }
      if (mode === "schedule" && !scheduledAt) {
        throw new Error("حدد موعد الإرسال أولاً.");
      }
      if (audience === "governorate" && !governorate) {
        throw new Error("اختر المحافظة أولاً.");
      }
      if (audience === "new_members") {
        const days = Number(newMemberDays);
        if (!Number.isInteger(days) || days < 1 || days > 3650) {
          throw new Error("أدخل مدة بين يوم واحد و3650 يوماً.");
        }
      }
      if (audience === "specific_users") {
        const ids = (audienceFilters as { user_ids?: string[] }).user_ids ?? [];
        const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        if (!ids.length || ids.length > 1000 || ids.some((id) => !uuidPattern.test(id))) {
          throw new Error("أدخل من 1 إلى 1000 UUID صحيحاً، سطراً لكل UUID.");
        }
      }
      const actionUrlValue = actionUrl.trim();
      if (actionUrlValue && (!/^\/[A-Za-z0-9_./?=&%-]*$/.test(actionUrlValue) || actionUrlValue.startsWith("//"))) {
        throw new Error("استخدم مساراً داخلياً يبدأ بـ / ولا يحتوي على نطاق خارجي أو رمز غير مسموح.");
      }
      if (eventClass === "mandatory" && (!canSetMandatory || category !== "security")) {
        throw new Error("التنبيه الأمني الإلزامي متاح للمسؤول الأعلى ومسؤول المحتوى فقط.");
      }
      const scheduledDate = mode === "schedule" ? new Date(scheduledAt) : null;
      if (scheduledDate && Number.isNaN(scheduledDate.getTime())) {
        throw new Error("موعد الجدولة غير صالح.");
      }
      const scheduledIso = scheduledDate?.toISOString() ?? null;
      if (mode === "schedule" && scheduledIso && new Date(scheduledIso).getTime() <= Date.now()) {
        throw new Error("موعد الجدولة يجب أن يكون في المستقبل.");
      }
      const { data, error: rpcError } = await cncDb.rpc("cnc_create_campaign", {
        p_title: title.trim(),
        p_body: body.trim(),
        p_category: category,
        p_audience_type: audience,
        p_audience_filters: audienceFilters as CncJson,
        p_action_url: actionUrlValue || null,
        p_scheduled_at: scheduledIso,
        p_send_now: mode === "send",
        p_event_class: eventClass,
      });
      if (rpcError) throw rpcError;
      setNotice(mode === "send" ? "تم بدء الإرسال داخل التطبيق على دفعات. سيكمل عامل الجدولة الدفعات المتبقية عند الحاجة." : mode === "schedule" ? "تمت جدولة الحملة." : "تم حفظ الحملة كمسودة.");
      setTitle("");
      setBody("");
      setActionUrl("");
      setScheduledAt("");
      setEventClass("optional");
      setPreviewCount(null);
      await loadCampaigns();
      if (!data) setNotice("تمت العملية، لكن لم يُرجع الخادم معرّف الحملة.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر حفظ الحملة.");
    } finally {
      setBusy(false);
    }
  }

  async function cancelCampaign(campaignId: string) {
    if (!window.confirm("إلغاء هذه الحملة؟ لن تُرسل الحملة بعد الإلغاء.")) return;
    setBusy(true);
    setError("");
    try {
      const { data, error: rpcError } = await cncDb.rpc("cnc_cancel_campaign", { p_campaign_id: campaignId });
      if (rpcError) throw rpcError;
      if (data === false) throw new Error("لا يمكن إلغاء هذه الحملة في حالتها الحالية.");
      setNotice("تم إلغاء الحملة.");
      await loadCampaigns();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر إلغاء الحملة.");
    } finally {
      setBusy(false);
    }
  }

  if (rolesPending) return <LoadingList rows={4} />;
  if (!isSignedIn) return <EmptyState title="تسجيل الدخول مطلوب" description="سجّل الدخول بحساب إداري للوصول إلى مركز الإشعارات." />;
  if (!canManage) return <EmptyState title="لا توجد صلاحية" description="مركز الإشعارات متاح للمسؤولين المخولين فقط." />;

  const sentCount = campaigns.filter((item) => item.status === "sent").length;
  const scheduledCount = campaigns.filter((item) => item.status === "scheduled").length;
  const failedCount = campaigns.filter((item) => item.status === "failed").length;

  return (
    <main className="space-y-6" dir="rtl">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-primary">
            <BellRing className="size-6" />
            <span className="text-sm font-semibold">Civic Notification Center</span>
          </div>
          <h1 className="mt-2 text-2xl font-bold sm:text-3xl">مركز إدارة الإشعارات</h1>
          <p className="mt-2 max-w-3xl text-sm leading-7 text-muted-foreground">
            إنشاء الحملات واستهداف المستخدمين حسب الدور أو بطاقة العضوية، ومتابعة الإرسال والجدولة.
          </p>
          <p className="mt-1 text-xs text-muted-foreground">الحساب الحالي: {session?.user.email ?? "حساب إداري"}</p>
        </div>
        <Button type="button" variant="outline" onClick={() => void loadCampaigns()} disabled={loading || busy}>
          <RefreshCw className="ml-2 size-4" /> تحديث السجل
        </Button>
      </header>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={<Megaphone className="size-5" />} label="الحملات ضمن آخر 30" value={campaigns.length} />
        <StatCard icon={<CheckCircle2 className="size-5" />} label="مرسلة ضمن آخر 30" value={sentCount} />
        <StatCard icon={<CalendarClock className="size-5" />} label="مجدولة ضمن آخر 30" value={scheduledCount} />
        <StatCard icon={<CircleAlert className="size-5" />} label="فاشلة ضمن آخر 30" value={failedCount} />
      </section>

      {error && <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}

      <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
        <div className="mb-5 flex items-center gap-3">
          <div className="rounded-xl bg-primary/10 p-3 text-primary"><Send className="size-5" /></div>
          <div>
            <h2 className="text-lg font-bold">إنشاء إشعار جديد</h2>
            <p className="text-sm text-muted-foreground">يُحفظ الإشعار داخل صندوق المستخدم بعد الإرسال الفوري.</p>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <FormField label="عنوان الإشعار">
            <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={180} required className="w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm shadow-sm outline-none transition focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50" placeholder="مثال: إعلان جديد للأعضاء" />
          </FormField>
          <FormField label="نوع الإشعار">
            <select value={category} onChange={(event) => { setCategory(event.target.value as NotificationCategory); setPreviewCount(null); setEventClass("optional"); }} className="w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm shadow-sm outline-none transition focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50">
              {allowedCategories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </FormField>
          {canSetMandatory && (
            <FormField label="تصنيف أمني">
              <label className="flex items-center gap-2 rounded-xl border px-3 py-3 text-sm">
                <input type="checkbox" checked={eventClass === "mandatory"} onChange={(event) => { setEventClass(event.target.checked ? "mandatory" : "optional"); setPreviewCount(null); }} />
                <span>تنبيه أمني إلزامي لا يتأثر بتفضيلات إيقاف الفئة</span>
              </label>
            </FormField>
          )}
          <FormField label="الجمهور المستهدف">
            <select value={audience} onChange={(event) => { setAudience(event.target.value as NotificationAudience); setPreviewCount(null); }} className="w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm shadow-sm outline-none transition focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50">
              {allowedAudiences.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </FormField>
          {audience === "governorate" && (
            <FormField label="المحافظة — من بيانات بطاقة العضوية">
              <select value={governorate} onChange={(event) => { setGovernorate(event.target.value); setPreviewCount(null); }} className="w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm shadow-sm outline-none transition focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50">
                <option value="">اختر المحافظة</option>
                {IRAQ_GOVERNORATES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </FormField>
          )}
          {audience === "new_members" && (
            <FormField label="مدة إصدار بطاقة العضوية بالأيام">
              <input type="number" min={1} max={3650} value={newMemberDays} onChange={(event) => setNewMemberDays(event.target.value)} className="w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm shadow-sm outline-none transition focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50" />
            </FormField>
          )}
          {audience === "specific_users" && (
            <FormField label="معرّفات المستخدمين UUID — واحد في كل سطر">
              <textarea value={userIds} onChange={(event) => { setUserIds(event.target.value); setPreviewCount(null); }} rows={4} className="w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm shadow-sm outline-none transition focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" />
              <span className="text-xs text-muted-foreground">متاح للمسؤول الأعلى ومسؤول المحتوى فقط، وبحد أقصى 1000 مستخدم.</span>
            </FormField>
          )}
          <FormField label="رابط داخلي اختياري">
            <input value={actionUrl} onChange={(event) => setActionUrl(event.target.value)} className="w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm shadow-sm outline-none transition focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50" placeholder="/news أو /academy" />
          </FormField>
          <div className="lg:col-span-2">
            <FormField label="نص الإشعار">
              <textarea value={body} onChange={(event) => setBody(event.target.value)} maxLength={5000} rows={5} required className="w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm shadow-sm outline-none transition focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50" placeholder="اكتب نص الإشعار هنا..." />
            </FormField>
          </div>
          <FormField label="موعد الإرسال (للجدولة فقط)">
            <input type="datetime-local" value={scheduledAt} onChange={(event) => setScheduledAt(event.target.value)} className="w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm shadow-sm outline-none transition focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50" />
          </FormField>
          <div className="flex flex-wrap items-end gap-2">
            <Button type="button" variant="outline" onClick={() => void previewAudience()} disabled={busy}>
              {busy ? <LoaderCircle className="ml-2 size-4 animate-spin" /> : <Eye className="ml-2 size-4" />}
              معاينة عدد المستلمين
            </Button>
            {previewCount !== null && <span className="rounded-lg bg-primary/10 px-3 py-2 text-sm font-semibold text-primary">المستلمون المتوقعون بعد تطبيق التفضيلات: {previewCount.toLocaleString("ar-IQ")}</span>}
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2 border-t pt-4">
          <Button type="button" onClick={() => void createCampaign("send")} disabled={busy || !title.trim() || !body.trim()}>
            <Send className="ml-2 size-4" /> إرسال الآن
          </Button>
          <Button type="button" variant="outline" onClick={() => void createCampaign("schedule")} disabled={busy || !title.trim() || !body.trim() || !scheduledAt}>
            <Clock3 className="ml-2 size-4" /> جدولة الإرسال
          </Button>
          <Button type="button" variant="ghost" onClick={() => void createCampaign("draft")} disabled={busy || !title.trim() || !body.trim()}>
            حفظ كمسودة
          </Button>
        </div>
        <p className="mt-3 text-xs leading-6 text-muted-foreground">
          الإشعار يُحفظ داخل التطبيق فقط. الحملات الكبيرة تُعالج بدفعات تصل إلى 250 مستلماً في كل دورة؛ لذلك يجب تشغيل عامل جدولة واحد (Python أو Rust) لإكمال الحملات التي تبقى بحالة «قيد الإرسال». لا يوجد Web Push أو FCM في هذه النسخة.
        </p>
      </section>

      <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">سجل الحملات</h2>
            <p className="text-sm text-muted-foreground">آخر 30 حملة محفوظة في قاعدة البيانات.</p>
          </div>
          <Users className="size-5 text-muted-foreground" />
        </div>
        {loading ? <LoadingList rows={3} /> : campaigns.length === 0 ? (
          <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">لا توجد حملات حتى الآن.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-right text-sm">
              <thead><tr className="border-b text-muted-foreground"><th className="p-3">الحملة</th><th className="p-3">الجمهور</th><th className="p-3">الحالة</th><th className="p-3">التسليم داخل التطبيق</th><th className="p-3">التاريخ</th><th className="p-3">إجراء</th></tr></thead>
              <tbody>
                {campaigns.map((campaign) => (
                  <tr key={campaign.id} className="border-b last:border-0">
                    <td className="p-3"><p className="font-semibold">{campaign.title}</p><p className="mt-1 text-xs text-muted-foreground">{NOTIFICATION_CATEGORY_LABELS[campaign.category]}{campaign.event_class === "mandatory" ? " · أمني إلزامي" : ""}</p></td>
                    <td className="p-3">{NOTIFICATION_AUDIENCE_LABELS[campaign.audience_type]}</td>
                    <td className="p-3"><StatusLabel status={campaign.status} /></td>
                    <td className="p-3 tabular-nums">{campaign.delivered_count.toLocaleString("ar-IQ")} / {campaign.recipient_count.toLocaleString("ar-IQ")}</td>
                    <td className="p-3 text-xs text-muted-foreground">{new Date(campaign.created_at).toLocaleString("ar-IQ")}</td>
                    <td className="p-3">{(campaign.status === "draft" || campaign.status === "scheduled") && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void cancelCampaign(campaign.id)}><XCircle className="ml-1 size-3.5" /> إلغاء</Button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <p className="text-xs leading-6 text-muted-foreground">ملاحظة: Delivered هنا تعني إنشاء الإشعار في صندوق المستخدم داخل قاعدة البيانات، ولا تعني تأكيد وصول Push إلى جهازه.</p>
    </main>
  );
}

function StatCard({ icon, label, value }: { icon: ReactNode; label: string; value: number }) {
  return <div className="rounded-xl border bg-card p-4"><div className="flex items-center justify-between text-muted-foreground"><span className="text-sm">{label}</span><span>{icon}</span></div><p className="mt-3 text-2xl font-bold tabular-nums">{value.toLocaleString("ar-IQ")}</p></div>;
}

function FormField({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block space-y-2"><span className="text-sm font-semibold">{label}</span>{children}</label>;
}
