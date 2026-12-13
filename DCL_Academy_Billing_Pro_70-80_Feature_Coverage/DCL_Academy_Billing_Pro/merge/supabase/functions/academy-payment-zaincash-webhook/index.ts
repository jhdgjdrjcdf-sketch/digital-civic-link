import { admin, getZainCashStatus, json, normalizeStatus, processPaymentEvent, remoteAmountAndCurrency, verifyZainCashJwt } from "../_shared/academy-billing.ts";

Deno.serve(async (req) => {
  if (req.method !== "POST" && req.method !== "GET") return json(req, { error: "METHOD_NOT_ALLOWED" }, 405);
  try {
    const url = new URL(req.url);
    let token = url.searchParams.get("token") ?? "";
    if (req.method === "POST") {
      const contentType = req.headers.get("Content-Type") ?? "";
      if (contentType.includes("application/json")) {
        const body = await req.json();
        token = String(body.webhook_token ?? body.token ?? token);
      }
    }
    if (!token) return json(req, { error: "JWT_TOKEN_REQUIRED" }, 400);
    const claims = await verifyZainCashJwt(token);
    if (!claims) return json(req, { error: "INVALID_ZAINCASH_JWT" }, 401);
    const data = claims.data && typeof claims.data === "object"
      ? claims.data as Record<string, any>
      : claims;
    const transactionId = String(data.transactionId ?? data.id ?? "");
    const reference = String(data.merchantReferenceId ?? data.externalReferenceId ?? "");
    const orderReference = String(data.orderId ?? "");
    if (!transactionId) return json(req, { error: "MISSING_TRANSACTION_ID" }, 400);
    const { data: order } = await admin.from("academy_payment_orders").select("*")
      .eq("provider", "zaincash").eq("provider_payment_id", transactionId).maybeSingle();
    if (!order) return json(req, { error: "ORDER_NOT_FOUND" }, 404);
    if ((reference && reference !== order.provider_request_id) || (orderReference && orderReference !== order.id)) {
      return json(req, { error: "REFERENCE_MISMATCH" }, 409);
    }

    // Confirm every event against authenticated inquiry before changing access.
    const remote = await getZainCashStatus(transactionId);
    const { amount, currency } = remoteAmountAndCurrency(remote);
    if (amount !== Number(order.amount_iqd) || currency !== "IQD") {
      return json(req, { error: "AMOUNT_OR_CURRENCY_MISMATCH" }, 409);
    }
    const eventType = String(claims.eventType ?? "STATUS_CHANGED");
    const status = String(remote.status ?? remote.currentStatus ?? data.currentStatus ?? data.status ?? "PENDING");
    const eventId = String(claims.eventId ?? `${transactionId}:${eventType}:${String(claims.timestamp ?? "")}`);
    const result = await processPaymentEvent({
      provider: "zaincash", eventId, order,
      eventType: `payment.${eventType.toLowerCase()}`,
      payload: { callback: claims, inquiry: remote },
      providerStatus: status,
      normalizedStatus: normalizeStatus("zaincash", status),
    });
    return json(req, { received: true, duplicate: result.duplicate });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return json(req, { error: message }, message === "WEBHOOK_EVENT_PROCESSING_RETRY" ? 503 : 500);
  }
});
