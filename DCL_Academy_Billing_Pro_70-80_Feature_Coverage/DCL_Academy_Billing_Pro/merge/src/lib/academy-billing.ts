import { supabase } from "@/integrations/supabase/client";

export type AcademyPaymentProvider = "qi_card" | "zaincash";
export type AcademyOrderStatus = "pending" | "paid" | "failed" | "expired" | "cancelled" | "refunded" | "partially_refunded";

export async function createAcademyPayment(input: {
  courseId?: string;
  planId?: string;
  provider: AcademyPaymentProvider;
  idempotencyKey: string;
}) {
  if (Boolean(input.courseId) === Boolean(input.planId)) throw new Error("اختر دورة واحدة أو خطة واحدة.");
  const { data, error } = await supabase.functions.invoke("academy-payment-create", {
    body: { course_id: input.courseId, plan_id: input.planId, provider: input.provider, idempotency_key: input.idempotencyKey },
    headers: { "Idempotency-Key": input.idempotencyKey },
  });
  if (error) throw error;
  if (!data?.checkout_url) throw new Error(data?.error ?? "لم يتم إنشاء رابط الدفع.");
  return data as { order_id: string; checkout_url: string; provider: AcademyPaymentProvider; amount_iqd: number };
}

export async function refreshAcademyPayment(orderId: string) {
  const { data, error } = await supabase.functions.invoke("academy-payment-status", { body: { order_id: orderId } });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function manageAcademySubscription(input: {
  action: "start_trial" | "cancel_at_period_end" | "cancel_now" | "pause" | "resume";
  subscriptionId?: string;
  planId?: string;
}) {
  const { data, error } = await supabase.functions.invoke("academy-billing-manage", {
    body: { action: input.action, subscription_id: input.subscriptionId, plan_id: input.planId },
  });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
}

export function formatIQD(amount: number | string) {
  return new Intl.NumberFormat("ar-IQ", { maximumFractionDigits: 0 }).format(Number(amount || 0)) + " د.ع";
}
