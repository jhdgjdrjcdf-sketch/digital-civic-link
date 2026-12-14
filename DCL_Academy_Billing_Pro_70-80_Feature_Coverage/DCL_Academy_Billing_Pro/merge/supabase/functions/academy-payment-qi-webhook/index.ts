import { admin, getQiStatus, json, normalizeStatus, options, processPaymentEvent, remoteAmountAndCurrency, verifyQiWebhook } from "../_shared/academy-billing.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return options(req);
  if (req.method !== "POST") return json(req, { error: "METHOD_NOT_ALLOWED" }, 405);
  try {
    const payload = await req.json();
    const signature = req.headers.get("X-Signature") ?? "";
    if (!signature || !(await verifyQiWebhook(payload, signature))) return json(req, { error: "INVALID_SIGNATURE" }, 401);
    const paymentId = String(payload.paymentId ?? "");
    const requestId = String(payload.requestId ?? "");
    if (!paymentId && !requestId) return json(req, { error: "MISSING_PAYMENT_REFERENCE" }, 400);
    const { data: order } = await admin.from("academy_payment_orders").select("*").eq("provider", "qi_card")
      .or(`provider_payment_id.eq.${paymentId},provider_request_id.eq.${requestId}`).maybeSingle();
    if (!order) return json(req, { error: "ORDER_NOT_FOUND" }, 404);
    if (Number(payload.amount) !== Number(order.amount_iqd) || String(payload.currency) !== "IQD") {
      return json(req, { error: "SIGNED_WEBHOOK_AMOUNT_OR_CURRENCY_MISMATCH" }, 409);
    }
    // Qi Card documents webhook notifications as authoritative but recommends
    // a server-side Get Payment Status confirmation before releasing services.
    const remote = await getQiStatus(String(order.provider_payment_id || paymentId));
    const verified = remoteAmountAndCurrency(remote);
    if (verified.amount !== Number(order.amount_iqd) || verified.currency !== "IQD") {
      return json(req, { error: "GATEWAY_AMOUNT_OR_CURRENCY_MISMATCH" }, 409);
    }
    const status = String(remote.status ?? "UNKNOWN");
    const eventId = `${paymentId || requestId}:${status}:${String(payload.creationDate ?? "")}`;
    const result = await processPaymentEvent({
      provider: "qi_card", eventId, order,
      eventType: `payment.${status.toLowerCase()}`,
      payload: { webhook: payload, inquiry: remote },
      providerStatus: status,
      normalizedStatus: normalizeStatus("qi_card", status),
    });
    return json(req, { received: true, duplicate: result.duplicate });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const status = message === "WEBHOOK_EVENT_PROCESSING_RETRY" ? 503 : 500;
    return json(req, { error: message }, status);
  }
});
