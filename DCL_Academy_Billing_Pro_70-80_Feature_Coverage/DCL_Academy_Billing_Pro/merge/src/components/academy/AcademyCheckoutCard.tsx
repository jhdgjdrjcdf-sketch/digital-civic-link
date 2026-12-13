import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { CreditCard, LoaderCircle, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/lib/auth";
import { createAcademyPayment, formatIQD, type AcademyPaymentProvider } from "@/lib/academy-billing";

type Props = { courseId: string };

export function AcademyCheckoutCard({ courseId }: Props) {
  const { data: session } = useSession();
  const [price, setPrice] = useState<number | null>(null);
  const [priceActive, setPriceActive] = useState(true);
  const [hasPrice, setHasPrice] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [provider, setProvider] = useState<AcademyPaymentProvider>("qi_card");

  useEffect(() => {
    let active = true;
    supabase.from("academy_course_prices" as any).select("amount_iqd,is_active")
      .eq("course_id", courseId).maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) toast.error("تعذر تحميل سعر الدورة.");
        setHasPrice(Boolean(data));
        setPriceActive(data ? Boolean(data.is_active) : true);
        setPrice(data ? Number(data.amount_iqd) : 0);
        setLoading(false);
      });
    return () => { active = false; };
  }, [courseId]);

  async function continueToCheckout() {
    if (!session?.user?.id) return;
    setBusy(true);
    try {
      if (!price || price <= 0) {
        const { error } = await supabase.rpc("enroll_course", { _course_id: courseId });
        if (error) throw error;
        toast.success("تم تسجيلك في الدورة.");
        window.location.reload();
      } else {
        const result = await createAcademyPayment({
          courseId, provider, idempotencyKey: crypto.randomUUID(),
        });
        window.location.assign(result.checkout_url);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "تعذر بدء العملية.");
    } finally { setBusy(false); }
  }

  if (loading) return <div className="mt-4 rounded-xl border p-4 text-sm text-muted-foreground">جارٍ تحميل خيارات التسجيل...</div>;
  return (
    <section className="mt-4 space-y-3 rounded-xl border border-border bg-card p-4" dir="rtl">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold">رسوم الالتحاق</p>
          <p className="mt-1 text-lg font-bold">{hasPrice && !priceActive ? "التسجيل مغلق مؤقتاً" : price && price > 0 ? formatIQD(price) : "مجانية"}</p>
        </div>
        <ShieldCheck className="size-6 text-primary" />
      </div>
      {price && price > 0 ? (
        <label className="block text-sm">
          <span className="mb-1 block text-muted-foreground">طريقة الدفع</span>
          <select className="w-full rounded-lg border bg-background px-3 py-2" value={provider}
            onChange={(event) => setProvider(event.target.value as AcademyPaymentProvider)}>
            <option value="qi_card">Qi Card — بطاقة مصرفية</option>
            <option value="zaincash">ZainCash — محفظة</option>
          </select>
        </label>
      ) : null}
      {!session ? (
        <Button asChild className="w-full"><Link to="/auth">سجّل الدخول للمتابعة</Link></Button>
      ) : (
        <Button className="w-full" disabled={busy || !priceActive} onClick={continueToCheckout}>
          {busy ? <LoaderCircle className="ms-2 size-4 animate-spin" /> : <CreditCard className="ms-2 size-4" />}
          {busy ? "جارٍ تجهيز العملية..." : !priceActive ? "التسجيل غير متاح حالياً" : price && price > 0 ? "ادفع وسجّل في الدورة" : "سجّل مجاناً"}
        </Button>
      )}
      <p className="text-xs leading-5 text-muted-foreground">يتم الدفع عبر صفحة مزود الدفع الرسمية. لا تدخل بيانات البطاقة داخل موقع الأكاديمية، ولا تعتبر العودة إلى صفحة الموقع تأكيداً للدفع.</p>
    </section>
  );
}
