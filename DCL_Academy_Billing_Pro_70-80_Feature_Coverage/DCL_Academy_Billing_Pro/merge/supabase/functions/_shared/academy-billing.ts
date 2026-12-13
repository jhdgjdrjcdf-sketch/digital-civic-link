import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

export type ProviderName = "qi_card" | "zaincash";
export type OrderStatus = "pending" | "paid" | "failed" | "expired" | "cancelled" | "refunded" | "partially_refunded";
export type GatewayPayment = { paymentId: string; checkoutUrl: string; raw: Record<string, unknown> };

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.warn("Academy billing: Supabase service configuration is incomplete.");
}

export const admin: SupabaseClient = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

export function corsHeaders(req?: Request) {
  const configured = Deno.env.get("ACADEMY_BILLING_ALLOWED_ORIGIN");
  const origin = req?.headers.get("Origin") ?? "";
  const allowed = configured && configured.length ? configured : "*";
  return {
    "Access-Control-Allow-Origin": allowed === "*" || allowed === origin ? allowed : configured!,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, idempotency-key, x-signature",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Vary": "Origin",
  };
}

export function json(req: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), "Content-Type": "application/json; charset=utf-8" },
  });
}

export function options(req: Request) {
  return new Response("ok", { status: 200, headers: corsHeaders(req) });
}

export function readBearer(req: Request) {
  const header = req.headers.get("Authorization") ?? "";
  return header.startsWith("Bearer ") ? header.slice(7) : "";
}

export async function requireUser(req: Request) {
  const token = readBearer(req);
  if (!token || !ANON_KEY) throw new Error("UNAUTHENTICATED");
  const client = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) throw new Error("UNAUTHENTICATED");
  return { user: data.user, client };
}

export async function requireAcademyManager(userId: string) {
  const { data, error } = await admin.rpc("can_manage", {
    _user_id: userId,
    _role: "academy_manager",
  });
  if (error || data !== true) throw new Error("FORBIDDEN");
}

export async function parseJson(req: Request) {
  try { return await req.json(); } catch { throw new Error("INVALID_JSON"); }
}

export function normalizeProvider(value: unknown): ProviderName {
  if (value === "zaincash") return "zaincash";
  if (value === "qi_card" || value === undefined || value === null) return "qi_card";
  throw new Error("PROVIDER_NOT_ENABLED");
}

export function normalizeStatus(provider: ProviderName, status: unknown): OrderStatus {
  const s = String(status ?? "").toUpperCase();
  if (s === "SUCCESS" || s === "PAID" || s === "COMPLETED") return "paid";
  if (s === "FAILED" || s === "AUTHENTICATION_FAILED" || s === "DECLINED") return "failed";
  if (s === "EXPIRED") return "expired";
  if (s === "CANCELLED" || s === "CANCELED") return "cancelled";
  if (s === "REFUNDED" || (provider === "zaincash" && s === "REVERSED")) return "refunded";
  if (provider === "zaincash" && s === "STATUS_CHANGED") return "pending";
  return "pending";
}

function required(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`MISSING_SECRET_${name}`);
  return value;
}

async function gatewayJson(url: string, init: RequestInit) {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(20000) });
  const text = await response.text();
  let data: Record<string, unknown> = {};
  try { data = text ? JSON.parse(text) : {}; } catch { throw new Error(`GATEWAY_INVALID_RESPONSE_${response.status}`); }
  if (!response.ok) throw new Error(`GATEWAY_HTTP_${response.status}:${String(data.message ?? data.error ?? "request failed")}`);
  return data;
}

function qiBase() {
  return (Deno.env.get("QI_CARD_BASE_URL") ?? "https://uat-sandbox-3ds-api.qi.iq/api/v1").replace(/\/$/, "");
}

function qiHeaders() {
  const username = required("QI_CARD_USERNAME");
  const password = required("QI_CARD_PASSWORD");
  const terminal = required("QI_CARD_TERMINAL_ID");
  return {
    Authorization: `Basic ${btoa(`${username}:${password}`)}`,
    "X-Terminal-Id": terminal,
    "Content-Type": "application/json",
  };
}

export async function createQiPayment(input: {
  orderId: string; requestId: string; amountIqd: number; customerEmail?: string; customerPhone?: string;
}): Promise<GatewayPayment> {
  const finish = required("ACADEMY_BILLING_RETURN_URL");
  const notification = required("ACADEMY_BILLING_QI_WEBHOOK_URL");
  const payload: Record<string, unknown> = {
    requestId: input.requestId,
    amount: input.amountIqd,
    currency: "IQD",
    locale: "ar_IQ",
    finishPaymentUrl: `${finish}${finish.includes("?") ? "&" : "?"}order=${encodeURIComponent(input.orderId)}`,
    notificationUrl: notification,
    additionalInfo: { dclOrderId: input.orderId, source: "dcl_academy" },
  };
  if (input.customerEmail || input.customerPhone) {
    payload.customerInfo = {
      ...(input.customerEmail ? { email: input.customerEmail } : {}),
      ...(input.customerPhone ? { phone: input.customerPhone } : {}),
    };
  }
  const result = await gatewayJson(`${qiBase()}/payment`, {
    method: "POST", headers: qiHeaders(), body: JSON.stringify(payload),
  });
  const paymentId = String(result.paymentId ?? "");
  const checkoutUrl = String(result.formUrl ?? "");
  if (!paymentId || !checkoutUrl) throw new Error("QI_CARD_MISSING_PAYMENT_ID_OR_FORM_URL");
  return { paymentId, checkoutUrl, raw: result };
}

export async function getQiStatus(paymentId: string) {
  return await gatewayJson(`${qiBase()}/payment/${encodeURIComponent(paymentId)}/status`, {
    method: "GET", headers: qiHeaders(),
  });
}

export async function refundQiPayment(paymentId: string, amountIqd: number, message: string) {
  return await gatewayJson(`${qiBase()}/payment/${encodeURIComponent(paymentId)}/refund`, {
    method: "POST", headers: qiHeaders(),
    body: JSON.stringify({ requestId: crypto.randomUUID(), amount: amountIqd, message }),
  });
}

function zainBase() {
  return (Deno.env.get("ZAINCASH_BASE_URL") ?? "https://pg-api-uat.zaincash.iq").replace(/\/$/, "");
}

async function zainToken() {
  const body = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: required("ZAINCASH_CLIENT_ID"),
    client_secret: required("ZAINCASH_CLIENT_SECRET"),
    scope: "payment:read payment:write reverse:write",
  });
  const response = await fetch(`${zainBase()}/oauth2/token`, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body,
    signal: AbortSignal.timeout(20000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) throw new Error(`ZAINCASH_TOKEN_FAILED_${response.status}`);
  return String(data.access_token);
}

export async function createZainCashPayment(input: {
  orderId: string; requestId: string; amountIqd: number; customerPhone?: string;
}): Promise<GatewayPayment> {
  const token = await zainToken();
  const returnUrl = required("ACADEMY_BILLING_RETURN_URL");
  const payload: Record<string, unknown> = {
    language: "Ar",
    externalReferenceId: input.requestId,
    orderId: input.orderId,
    serviceType: required("ZAINCASH_SERVICE_TYPE"),
    amount: { value: String(input.amountIqd), currency: "IQD" },
    redirectUrls: {
      successUrl: `${returnUrl}${returnUrl.includes("?") ? "&" : "?"}order=${encodeURIComponent(input.orderId)}&result=success`,
      failureUrl: `${returnUrl}${returnUrl.includes("?") ? "&" : "?"}order=${encodeURIComponent(input.orderId)}&result=failure`,
    },
  };
  if (input.customerPhone) payload.customer = { phone: input.customerPhone };
  const result = await gatewayJson(`${zainBase()}/api/v2/payment-gateway/transaction/init`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const paymentId = String(result.transactionId ?? result.id ?? "");
  const checkoutUrl = String(result.redirectUrl ?? "");
  if (!paymentId || !checkoutUrl) throw new Error("ZAINCASH_MISSING_TRANSACTION_ID_OR_REDIRECT_URL");
  return { paymentId, checkoutUrl, raw: result };
}

export async function getZainCashStatus(transactionId: string) {
  const token = await zainToken();
  return await gatewayJson(`${zainBase()}/api/v2/payment-gateway/transaction/inquiry/${encodeURIComponent(transactionId)}`, {
    method: "GET", headers: { Authorization: `Bearer ${token}` },
  });
}

export async function reverseZainCashPayment(transactionId: string, reason: string) {
  const token = await zainToken();
  return await gatewayJson(`${zainBase()}/api/v2/payment-gateway/transaction/reverse`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ transactionId, reason }),
  });
}

export async function verifyQiWebhook(payload: Record<string, unknown>, signature: string) {
  const pem = required("QI_CARD_WEBHOOK_PUBLIC_KEY_PEM").replace(/\\n/g, "\n");
  const base64Key = pem.replace(/-----BEGIN PUBLIC KEY-----|-----END PUBLIC KEY-----|\s/g, "");
  const keyBytes = Uint8Array.from(atob(base64Key), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey(
    "spki", keyBytes, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"],
  );
  const amount = payload.amount === undefined || payload.amount === null ? "-" : `${String(payload.amount)}.000`;
  const canonical = [payload.paymentId ?? "-", amount, payload.currency ?? "-", payload.creationDate ?? "-", payload.status ?? "-"].join("|");
  const signatureBytes = Uint8Array.from(atob(signature), c => c.charCodeAt(0));
  return await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signatureBytes, new TextEncoder().encode(canonical));
}

function base64UrlToBytes(value: string) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  return Uint8Array.from(atob(normalized), c => c.charCodeAt(0));
}

export async function verifyZainCashJwt(token: string) {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(new TextDecoder().decode(base64UrlToBytes(parts[0])));
    if (header.alg !== "HS256") return null;
  } catch { return null; }
  const keyBytes = new TextEncoder().encode(required("ZAINCASH_API_KEY"));
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const valid = await crypto.subtle.verify("HMAC", key, base64UrlToBytes(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  if (!valid) return null;
  try {
    const payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(parts[1])));
    if (payload.exp && Number(payload.exp) * 1000 < Date.now()) return null;
    if (payload.nbf && Number(payload.nbf) * 1000 > Date.now()) return null;
    return payload as Record<string, unknown>;
  } catch { return null; }
}

export function remoteAmountAndCurrency(remote: Record<string, any>) {
  const amountValue = typeof remote.amount === "object" && remote.amount !== null
    ? remote.amount.value
    : remote.amount;
  const currencyValue = typeof remote.amount === "object" && remote.amount !== null
    ? remote.amount.currency
    : remote.currency;
  // Never substitute the locally expected amount or currency. A missing
  // provider field must fail closed rather than accidentally validate a charge.
  return {
    amount: amountValue === undefined || amountValue === null ? Number.NaN : Number(amountValue),
    currency: currencyValue === undefined || currencyValue === null ? "" : String(currencyValue),
  };
}

export async function processPaymentEvent(input: {
  provider: ProviderName;
  eventId: string;
  order: Record<string, any>;
  eventType: string;
  payload: Record<string, unknown>;
  providerStatus: string;
  normalizedStatus: OrderStatus;
}) {
  const { data: event, error: eventError } = await admin.from("academy_payment_events").insert({
    provider: input.provider,
    provider_event_id: input.eventId,
    order_id: input.order.id,
    event_type: input.eventType,
    payload: input.payload,
    processed_at: null,
  }).select("id").single();

  if (eventError?.code === "23505") {
    const { data: existing } = await admin.from("academy_payment_events")
      .select("processed_at").eq("provider", input.provider)
      .eq("provider_event_id", input.eventId).maybeSingle();
    if (existing?.processed_at) return { duplicate: true };
    throw new Error("WEBHOOK_EVENT_PROCESSING_RETRY");
  }
  if (eventError || !event) throw eventError ?? new Error("WEBHOOK_EVENT_CREATE_FAILED");

  try {
    await updateOrderStatus(input.order, input.providerStatus, input.normalizedStatus);
    const { error: markError } = await admin.from("academy_payment_events")
      .update({ processed_at: new Date().toISOString() }).eq("id", event.id);
    if (markError) throw markError;
    return { duplicate: false };
  } catch (error) {
    // A failed handler must not permanently consume the idempotency key. The
    // provider can retry and the event can then complete the order safely.
    await admin.from("academy_payment_events").delete().eq("id", event.id);
    throw error;
  }
}

export async function finalizePaidOrder(order: Record<string, any>, providerStatus: string) {
  const now = new Date();
  const { data: current, error: currentError } = await admin.from("academy_payment_orders")
    .select("status,paid_at,refunded_iqd").eq("id", order.id).single();
  if (currentError || !current) throw currentError ?? new Error("ORDER_NOT_FOUND");
  if (["refunded", "partially_refunded"].includes(current.status)) return;
  const { error: updateError } = await admin.from("academy_payment_orders").update({
    status: "paid", provider_status: providerStatus, paid_at: current.paid_at ?? now.toISOString(),
  }).eq("id", order.id).not("status", "in", '("refunded","partially_refunded")');
  if (updateError) throw updateError;

  const invoiceNumber = `DCL-${now.getUTCFullYear()}-${String(order.id).replace(/-/g, "").slice(0, 10).toUpperCase()}`;
  const { error: invoiceError } = await admin.from("academy_billing_invoices").upsert({
    order_id: order.id, user_id: order.user_id, invoice_number: invoiceNumber,
    amount_iqd: order.amount_iqd, currency: "IQD", status: "paid",
  }, { onConflict: "order_id" });
  if (invoiceError) throw invoiceError;

  if (order.course_id) {
    const { error } = await admin.from("course_enrollments").upsert({
      user_id: order.user_id, course_id: order.course_id, status: "enrolled",
    }, { onConflict: "user_id,course_id" });
    if (error) throw error;
    return;
  }

  if (order.plan_id) {
    const { data: plan, error: planError } = await admin.from("academy_billing_plans")
      .select("interval_unit, interval_count, includes_all_courses").eq("id", order.plan_id).single();
    if (planError || !plan) throw new Error("BILLING_PLAN_NOT_FOUND");
    const end = new Date(now);
    if (plan.interval_unit === "year") end.setUTCFullYear(end.getUTCFullYear() + Number(plan.interval_count));
    else end.setUTCMonth(end.getUTCMonth() + Number(plan.interval_count));
    // A newly purchased plan replaces older live plans. A partial unique index
    // on source_order_id makes retrying this finalization idempotent.
    await admin.from("academy_billing_subscriptions").update({ status: "canceled" })
      .eq("user_id", order.user_id).in("status", ["active", "trialing", "paused"]);
    const { error } = await admin.from("academy_billing_subscriptions").upsert({
      user_id: order.user_id, plan_id: order.plan_id, source_order_id: order.id,
      status: "active", current_period_start: now.toISOString(), current_period_end: end.toISOString(),
      includes_all_courses: Boolean(plan.includes_all_courses), renewal_mode: "manual", trial: false,
    }, { onConflict: "source_order_id" });
    if (error) throw error;
  }
}

export async function updateOrderStatus(order: Record<string, any>, providerStatus: string, normalized: OrderStatus) {
  if (order.status === "refunded" || order.status === "partially_refunded") return;
  if (normalized === "paid") {
    await finalizePaidOrder(order, providerStatus);
    return;
  }
  if (normalized === "refunded") {
    const { error: orderError } = await admin.from("academy_payment_orders").update({
      status: "refunded", refunded_iqd: order.amount_iqd, provider_status: providerStatus,
    }).eq("id", order.id).not("status", "in", '("refunded","partially_refunded")');
    if (orderError) throw orderError;
    const { error: invoiceError } = await admin.from("academy_billing_invoices")
      .update({ status: "refunded" }).eq("order_id", order.id);
    if (invoiceError) throw invoiceError;
    if (order.plan_id) {
      const { error: subError } = await admin.from("academy_billing_subscriptions")
        .update({ status: "canceled", cancel_at_period_end: false }).eq("source_order_id", order.id);
      if (subError) throw subError;
    }
    if (order.course_id) {
      const { data: stillHasAccess, error: accessError } = await admin.rpc("academy_user_has_course_access", {
        _user_id: order.user_id, _course_id: order.course_id,
      });
      if (accessError) throw accessError;
      if (!stillHasAccess) {
        const { error: enrollmentError } = await admin.from("course_enrollments").delete()
          .eq("user_id", order.user_id).eq("course_id", order.course_id);
        if (enrollmentError) throw enrollmentError;
      }
    }
    return;
  }
  if (order.status === "paid") return;
  const { error } = await admin.from("academy_payment_orders").update({
    status: normalized, provider_status: providerStatus,
  }).eq("id", order.id);
  if (error) throw error;
}
