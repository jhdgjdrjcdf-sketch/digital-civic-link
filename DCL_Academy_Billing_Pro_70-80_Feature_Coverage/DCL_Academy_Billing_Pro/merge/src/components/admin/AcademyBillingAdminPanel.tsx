import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { formatIQD } from "@/lib/academy-billing";

type Course = { id: string; title: string };
type Price = { course_id: string; amount_iqd: number; is_active: boolean };
type Plan = { id: string; code: string; name_ar: string; name_en: string; amount_iqd: number; interval_unit: string; trial_days: number };
type AdminOrder = { id: string; description: string; provider: string; status: string; amount_iqd: number; refunded_iqd: number; created_at: string };

export function AcademyBillingAdminPanel() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [prices, setPrices] = useState<Record<string, Price>>({});
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [plans, setPlans] = useState<Plan[]>([]);
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [planDraft, setPlanDraft] = useState({ code: "", name_ar: "", name_en: "", amount_iqd: "", interval_unit: "month", trial_days: "0" });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);

  async function loadAdminData() {
    setLoading(true);
    const [c, p, pl, o] = await Promise.all([
      supabase.from("courses").select("id,title").order("created_at", { ascending: true }),
      supabase.from("academy_course_prices" as any).select("course_id,amount_iqd,is_active"),
      supabase.from("academy_billing_plans" as any).select("id,code,name_ar,name_en,amount_iqd,interval_unit,trial_days").order("created_at", { ascending: false }),
      supabase.from("academy_payment_orders" as any).select("id,description,provider,status,amount_iqd,refunded_iqd,created_at").order("created_at", { ascending: false }).limit(30),
    ]);
    if (c.error || p.error || pl.error || o.error) toast.error("تعذر تحميل بيانات الفوترة. تحقق من صلاحية academy_manager وتطبيق الترحيل.");
    setCourses((c.data ?? []) as Course[]);
    const mapped = Object.fromEntries((p.data ?? []).map((row: any) => [row.course_id, row as Price]));
    setPrices(mapped); setAmounts(Object.fromEntries(Object.values(mapped).map(row => [row.course_id, String(row.amount_iqd)])));
    setPlans((pl.data ?? []) as Plan[]); setOrders((o.data ?? []) as AdminOrder[]); setLoading(false);
  }
  useEffect(() => { void loadAdminData(); }, []);

  async function save(courseId: string) {
    const raw = Number(amounts[courseId] ?? 0);
    if (!Number.isSafeInteger(raw) || raw < 0) { toast.error("أدخل مبلغاً صحيحاً بالدينار العراقي."); return; }
    setSaving(courseId);
    const { data: auth } = await supabase.auth.getUser();
    const { error } = await supabase.from("academy_course_prices" as any).upsert({
      course_id: courseId, amount_iqd: raw, is_active: true, updated_by: auth.user?.id ?? null,
    }, { onConflict: "course_id" });
    setSaving(null);
    if (error) toast.error(error.message); else { toast.success("تم حفظ سعر الدورة."); setPrices(prev => ({ ...prev, [courseId]: { course_id: courseId, amount_iqd: raw, is_active: true } })); }
  }

  async function createPlan() {
    const amount = Number(planDraft.amount_iqd);
    const trial = Number(planDraft.trial_days);
    if (!planDraft.code.trim() || !planDraft.name_ar.trim() || !planDraft.name_en.trim() || !Number.isSafeInteger(amount) || amount <= 0 || !Number.isInteger(trial) || trial < 0 || trial > 30) {
      toast.error("أكمل اسم الخطة ورمزها وسعراً صحيحاً، واجعل التجربة بين صفر و30 يوماً."); return;
    }
    const { error } = await supabase.from("academy_billing_plans" as any).insert({
      code: planDraft.code.trim().toLowerCase(), name_ar: planDraft.name_ar.trim(), name_en: planDraft.name_en.trim(),
      amount_iqd: amount, interval_unit: planDraft.interval_unit, interval_count: 1, trial_days: trial,
      includes_all_courses: true, is_active: true,
    });
    if (error) toast.error(error.message);
    else { toast.success("تم إنشاء الخطة."); setPlanDraft({ code: "", name_ar: "", name_en: "", amount_iqd: "", interval_unit: "month", trial_days: "0" }); await loadAdminData(); }
  }

  async function runOrderAction(action: "reconcile" | "refund", order: AdminOrder) {
    if (action === "refund" && !window.confirm(`هل تؤكد استرداد كامل الرصيد المتبقي لهذا الطلب؟ ${formatIQD(Number(order.amount_iqd) - Number(order.refunded_iqd || 0))}`)) return;
    setSaving(order.id);
    try {
      const { data, error } = await supabase.functions.invoke("academy-payment-admin", {
        body: { action, order_id: order.id },
        headers: { "Idempotency-Key": crypto.randomUUID() },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      toast.success(action === "refund" ? `حالة الاسترداد: ${data.refund_status ?? "تم إرسال الطلب"}` : "تمت مطابقة الطلب مع مزود الدفع.");
      await loadAdminData();
    } catch (error) { toast.error(error instanceof Error ? error.message : "تعذر تنفيذ العملية."); }
    finally { setSaving(null); }
  }

  return <section className="space-y-4" dir="rtl"><header><h2 className="text-xl font-bold">إدارة أسعار الأكاديمية</h2><p className="text-sm text-muted-foreground">أدخل المبلغ بالدينار العراقي. اتركه صفراً للدورة المجانية.</p></header>
    {loading ? <p>جارٍ تحميل الدورات...</p> : courses.map(course => <article key={course.id} className="flex flex-wrap items-center gap-3 rounded-xl border p-3"><div className="min-w-[180px] flex-1"><p className="font-medium">{course.title}</p><p className="text-xs text-muted-foreground">{prices[course.id] ? formatIQD(prices[course.id].amount_iqd) : "مجانية (لا يوجد سعر)"}</p></div><Input className="w-36" inputMode="numeric" value={amounts[course.id] ?? "0"} onChange={e=>setAmounts(prev=>({...prev,[course.id]:e.target.value}))} aria-label={`سعر ${course.title}`} /><Button size="sm" disabled={saving===course.id} onClick={()=>void save(course.id)}>حفظ السعر</Button></article>)}
    <section className="space-y-3 rounded-xl border p-4">
      <div><h3 className="font-semibold">خطط الاشتراك</h3><p className="text-xs text-muted-foreground">أنشئ خططاً يشتريها الطلاب عبر Qi Card أو ZainCash.</p></div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Input placeholder="رمز الخطة مثل standard_monthly" value={planDraft.code} onChange={e=>setPlanDraft(v=>({...v,code:e.target.value}))}/>
        <Input placeholder="اسم الخطة بالعربية" value={planDraft.name_ar} onChange={e=>setPlanDraft(v=>({...v,name_ar:e.target.value}))}/>
        <Input placeholder="Plan name" value={planDraft.name_en} onChange={e=>setPlanDraft(v=>({...v,name_en:e.target.value}))}/>
        <Input placeholder="السعر بالدينار العراقي" inputMode="numeric" value={planDraft.amount_iqd} onChange={e=>setPlanDraft(v=>({...v,amount_iqd:e.target.value}))}/>
        <select className="rounded-lg border bg-background px-3 py-2" value={planDraft.interval_unit} onChange={e=>setPlanDraft(v=>({...v,interval_unit:e.target.value}))}><option value="month">شهري</option><option value="year">سنوي</option></select>
        <Input placeholder="أيام التجربة (0-30)" inputMode="numeric" value={planDraft.trial_days} onChange={e=>setPlanDraft(v=>({...v,trial_days:e.target.value}))}/>
      </div>
      <Button size="sm" onClick={()=>void createPlan()}>إنشاء الخطة</Button>
      {plans.map(plan=><div key={plan.id} className="flex flex-wrap justify-between gap-2 border-t pt-2 text-sm"><span>{plan.name_ar} ({plan.code})</span><strong>{formatIQD(plan.amount_iqd)} / {plan.interval_unit}</strong></div>)}
    </section>
    <section className="space-y-3 rounded-xl border p-4">
      <div><h3 className="font-semibold">المدفوعات والاستردادات</h3><p className="text-xs text-muted-foreground">المطابقة تستعلم من المزود؛ الاسترداد يتم على الخادم بسجل يمنع الطلبات المتزامنة المتكررة.</p></div>
      {orders.length===0 ? <p className="text-sm text-muted-foreground">لا توجد طلبات دفع بعد.</p> : orders.map(order=><article key={order.id} className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
        <div className="min-w-[180px] flex-1"><p className="font-medium">{order.description || order.id}</p><p className="text-xs text-muted-foreground">{order.provider} · {order.status} · مسترد {formatIQD(order.refunded_iqd || 0)}</p><strong>{formatIQD(order.amount_iqd)}</strong></div>
        <div className="flex gap-2">{["pending","failed"].includes(order.status) ? <Button size="sm" variant="outline" disabled={saving===order.id} onClick={()=>void runOrderAction("reconcile",order)}>مطابقة</Button> : null}{["paid","partially_refunded"].includes(order.status) ? <Button size="sm" variant="destructive" disabled={saving===order.id} onClick={()=>void runOrderAction("refund",order)}>استرداد الرصيد المتبقي</Button> : null}</div>
      </article>)}
    </section>
  </section>;
}
