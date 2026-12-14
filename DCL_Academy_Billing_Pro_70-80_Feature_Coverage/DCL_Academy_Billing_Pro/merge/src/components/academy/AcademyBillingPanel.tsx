import { useEffect, useMemo, useState } from "react";
import { Download, RefreshCw, ReceiptText } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { createAcademyPayment, formatIQD, manageAcademySubscription, refreshAcademyPayment, type AcademyPaymentProvider } from "@/lib/academy-billing";

type Order = { id: string; description: string; provider: string; status: string; amount_iqd: number; created_at: string };
type Invoice = { id: string; invoice_number: string; amount_iqd: number; status: string; issued_at: string };
type Subscription = { id: string; status: string; current_period_end: string; cancel_at_period_end: boolean; plan?: { name_ar?: string } };
type Plan = { id: string; code: string; name_ar: string; name_en: string; description: string; amount_iqd: number; interval_unit: "month" | "year"; interval_count: number; trial_days: number };

export function AcademyBillingPanel() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [provider, setProvider] = useState<AcademyPaymentProvider>("qi_card");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    const [o, i, s, p] = await Promise.all([
      supabase.from("academy_payment_orders" as any).select("id,description,provider,status,amount_iqd,created_at").order("created_at", { ascending: false }).limit(50),
      supabase.from("academy_billing_invoices" as any).select("id,invoice_number,amount_iqd,status,issued_at").order("issued_at", { ascending: false }).limit(50),
      supabase.from("academy_billing_subscriptions" as any).select("id,status,current_period_end,cancel_at_period_end,plan:academy_billing_plans(name_ar)").order("created_at", { ascending: false }).limit(20),
      supabase.from("academy_billing_plans" as any).select("id,code,name_ar,name_en,description,amount_iqd,interval_unit,interval_count,trial_days").eq("is_active", true).order("amount_iqd", { ascending: true }),
    ]);
    if (o.error || i.error || s.error || p.error) toast.error("تعذر تحميل بعض بيانات الفوترة.");
    setOrders((o.data ?? []) as Order[]); setInvoices((i.data ?? []) as Invoice[]);
    setSubscriptions((s.data ?? []) as unknown as Subscription[]);
    setPlans((p.data ?? []) as Plan[]); setLoading(false);
  }

  useEffect(() => { void load(); }, []);

  const totals = useMemo(() => ({
    paid: orders.filter((o) => o.status === "paid").reduce((sum, o) => sum + Number(o.amount_iqd), 0),
    pending: orders.filter((o) => o.status === "pending").length,
  }), [orders]);

  async function run(action: "cancel_at_period_end" | "cancel_now" | "pause" | "resume", id: string) {
    setBusyId(id);
    try { await manageAcademySubscription({ action, subscriptionId: id }); toast.success("تم تحديث الاشتراك."); await load(); }
    catch (error) { toast.error(error instanceof Error ? error.message : "تعذر تحديث الاشتراك."); }
    finally { setBusyId(null); }
  }

  async function refreshOrder(orderId: string) {
    setBusyId(orderId);
    try { await refreshAcademyPayment(orderId); toast.success("تم تحديث حالة الطلب من مزود الدفع."); await load(); }
    catch (error) { toast.error(error instanceof Error ? error.message : "تعذر التحقق من الطلب."); }
    finally { setBusyId(null); }
  }

  async function buyPlan(plan: Plan) {
    setBusyId(plan.id);
    try {
      const result = await createAcademyPayment({
        planId: plan.id, provider, idempotencyKey: crypto.randomUUID(),
      });
      window.location.assign(result.checkout_url);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "تعذر بدء الاشتراك.");
    } finally { setBusyId(null); }
  }

  async function startTrial(plan: Plan) {
    setBusyId(plan.id);
    try {
      await manageAcademySubscription({ action: "start_trial", planId: plan.id });
      toast.success("تم تفعيل التجربة المحدودة.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "تعذر تفعيل التجربة.");
    } finally { setBusyId(null); }
  }

  function exportCsv() {
    const rows = [["order_id","description","provider","status","amount_iqd","created_at"], ...orders.map(o => [o.id,o.description,o.provider,o.status,String(o.amount_iqd),o.created_at])];
    const csv = "\uFEFF" + rows.map(row => row.map(value => `"${String(value ?? "").replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = "dcl-academy-payments.csv"; anchor.click(); URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5" dir="rtl">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-xl font-bold">الفوترة والمدفوعات</h2><p className="text-sm text-muted-foreground">الاشتراكات والطلبات والفواتير الخاصة بحسابك</p></div>
        <div className="flex gap-2"><Button size="sm" variant="outline" onClick={exportCsv}><Download className="ms-1 size-4"/> CSV</Button><Button size="sm" variant="outline" onClick={() => void load()}><RefreshCw className="ms-1 size-4"/> تحديث</Button></div>
      </header>
      <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-xl border p-4"><p className="text-sm text-muted-foreground">المدفوعات المؤكدة</p><p className="mt-1 text-xl font-bold">{formatIQD(totals.paid)}</p></div><div className="rounded-xl border p-4"><p className="text-sm text-muted-foreground">عمليات قيد الانتظار</p><p className="mt-1 text-xl font-bold">{totals.pending}</p></div></div>
      <section className="space-y-3 rounded-xl border p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h3 className="font-semibold">خطط الأكاديمية</h3><p className="text-xs text-muted-foreground">الخطط المدفوعة تُسدد يدوياً لكل فترة؛ لا يوجد خصم تلقائي.</p></div>
          <label className="text-sm"><span className="mb-1 block text-muted-foreground">بوابة الدفع</span>
            <select className="rounded-lg border bg-background px-3 py-2" value={provider} onChange={e=>setProvider(e.target.value as AcademyPaymentProvider)}>
              <option value="qi_card">Qi Card</option><option value="zaincash">ZainCash</option>
            </select>
          </label>
        </div>
        {plans.length === 0 ? <p className="text-sm text-muted-foreground">لا توجد خطط منشورة بعد.</p> : <div className="grid gap-3 sm:grid-cols-2">
          {plans.map(plan=><article key={plan.id} className="rounded-xl bg-muted/40 p-4">
            <p className="font-semibold">{plan.name_ar}</p><p className="text-xs text-muted-foreground">{plan.name_en} · {plan.interval_count} {plan.interval_unit === "year" ? "سنة" : "شهر"}</p>
            <p className="my-3 text-lg font-bold">{formatIQD(plan.amount_iqd)}</p>
            {plan.trial_days > 0 ? <p className="mb-2 text-xs text-muted-foreground">تجربة لمرة واحدة: {plan.trial_days} يوم</p> : null}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={busyId===plan.id || Number(plan.amount_iqd)<=0} onClick={()=>void buyPlan(plan)}>اشترك الآن</Button>
              {plan.trial_days > 0 ? <Button size="sm" variant="outline" disabled={busyId===plan.id} onClick={()=>void startTrial(plan)}>ابدأ التجربة</Button> : null}
            </div>
          </article>)}
        </div>}
      </section>
      <section className="space-y-3"><h3 className="font-semibold">اشتراكات الأكاديمية</h3>
        {subscriptions.length === 0 ? <p className="rounded-xl border p-4 text-sm text-muted-foreground">لا توجد اشتراكات حالياً. تجديد الخطط يدوي وليس خصماً تلقائياً.</p> : subscriptions.map(s => <article key={s.id} className="rounded-xl border p-4"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="font-semibold">{s.plan?.name_ar ?? "خطة الأكاديمية"}</p><p className="text-xs text-muted-foreground">الحالة: {s.status} · تنتهي: {new Date(s.current_period_end).toLocaleDateString("ar-IQ")}</p></div><div className="flex flex-wrap gap-2">{s.status==="paused" ? <Button size="sm" variant="outline" disabled={busyId===s.id} onClick={()=>void run("resume",s.id)}>استئناف</Button> : null}{["active","trialing"].includes(s.status) ? <><Button size="sm" variant="outline" disabled={busyId===s.id} onClick={()=>void run("pause",s.id)}>إيقاف مؤقت</Button><Button size="sm" variant="outline" disabled={busyId===s.id || s.cancel_at_period_end} onClick={()=>void run("cancel_at_period_end",s.id)}>إلغاء عند نهاية المدة</Button><Button size="sm" variant="destructive" disabled={busyId===s.id} onClick={()=>void run("cancel_now",s.id)}>إلغاء الآن</Button></> : null}</div></div></article>)}
      </section>
      <section className="space-y-3"><h3 className="font-semibold">سجل عمليات الدفع</h3>
        {loading ? <p className="rounded-xl border p-4 text-sm text-muted-foreground">جارٍ التحميل...</p> : orders.length === 0 ? <p className="rounded-xl border p-4 text-sm text-muted-foreground">لا توجد طلبات دفع.</p> : orders.map(o => <article key={o.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4"><div className="min-w-0"><p className="truncate font-medium">{o.description || "طلب أكاديمية"}</p><p className="text-xs text-muted-foreground">{o.provider} · {o.status} · {new Date(o.created_at).toLocaleDateString("ar-IQ")}</p><p className="text-sm font-semibold">{formatIQD(o.amount_iqd)}</p></div>{o.status==="pending" ? <Button size="sm" variant="outline" disabled={busyId===o.id} onClick={()=>void refreshOrder(o.id)}><RefreshCw className="ms-1 size-4"/> تحقق من الدفع</Button> : null}</article>)}
      </section>
      <section className="space-y-3"><h3 className="font-semibold">الفواتير</h3>{invoices.length===0?<p className="rounded-xl border p-4 text-sm text-muted-foreground">لا توجد فواتير بعد.</p>:invoices.map(i=><div key={i.id} className="flex items-center justify-between gap-3 rounded-xl border p-4"><div><p className="font-medium"><ReceiptText className="ms-1 inline size-4"/>{i.invoice_number}</p><p className="text-xs text-muted-foreground">{i.status} · {new Date(i.issued_at).toLocaleDateString("ar-IQ")}</p></div><strong>{formatIQD(i.amount_iqd)}</strong></div>)}</section>
    </div>
  );
}
