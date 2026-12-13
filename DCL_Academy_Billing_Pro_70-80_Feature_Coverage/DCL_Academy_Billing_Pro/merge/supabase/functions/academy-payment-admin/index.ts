import { admin, getQiStatus, getZainCashStatus, json, normalizeStatus, options, parseJson, remoteAmountAndCurrency, requireAcademyManager, requireUser, refundQiPayment, reverseZainCashPayment, updateOrderStatus } from "../_shared/academy-billing.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return options(req);
  if (req.method !== "POST") return json(req, { error: "METHOD_NOT_ALLOWED" }, 405);
  try {
    const { user } = await requireUser(req);
    await requireAcademyManager(user.id);
    const body = await parseJson(req);
    const action = String(body.action ?? "");
    const orderId = String(body.order_id ?? "");
    if (!orderId) return json(req, { error: "ORDER_ID_REQUIRED" }, 400);
    const { data: order, error } = await admin.from("academy_payment_orders").select("*").eq("id", orderId).single();
    if (error || !order) return json(req, { error: "ORDER_NOT_FOUND" }, 404);

    if (action === "reconcile") {
      if (!order.provider_payment_id) return json(req, { error: "NO_PROVIDER_PAYMENT_ID" }, 409);
      const provider = order.provider as "qi_card" | "zaincash";
      if (provider !== "qi_card" && provider !== "zaincash") return json(req, { error: "PROVIDER_NOT_ENABLED" }, 400);
      const remote = provider === "qi_card"
        ? await getQiStatus(order.provider_payment_id)
        : await getZainCashStatus(order.provider_payment_id);
      const { amount, currency } = remoteAmountAndCurrency(remote);
      if (amount !== Number(order.amount_iqd) || currency !== "IQD") return json(req, { error: "GATEWAY_AMOUNT_OR_CURRENCY_MISMATCH" }, 409);
      const providerStatus = String(remote.status ?? "UNKNOWN");
      await updateOrderStatus(order, providerStatus, normalizeStatus(provider, providerStatus));
      const { data: updated } = await admin.from("academy_payment_orders")
        .select("id,status,provider_status,amount_iqd,currency,paid_at,refunded_iqd")
        .eq("id", order.id).single();
      return json(req, { order: updated, reconciled: true });
    }

    if (action === "refund") {
      const idempotencyKey = String(req.headers.get("Idempotency-Key") ?? body.idempotency_key ?? "").slice(0,120);
      if (idempotencyKey.length < 8) return json(req, { error: "IDEMPOTENCY_KEY_REQUIRED" }, 400);
      const { data: prior } = await admin.from("academy_payment_refunds" as any)
        .select("id,status,amount_iqd,provider_refund_id").eq("idempotency_key", idempotencyKey).maybeSingle();
      if (prior) return json(req, { refund_id: prior.id, refund_status: prior.status, amount_iqd: prior.amount_iqd, reused: true });
      const amount = body.amount_iqd === undefined
        ? Number(order.amount_iqd) - Number(order.refunded_iqd ?? 0)
        : Number(body.amount_iqd);
      if (!Number.isSafeInteger(amount) || amount <= 0) return json(req, { error: "INVALID_REFUND_AMOUNT" }, 400);
      if (!order.provider_payment_id) return json(req, { error: "MISSING_PROVIDER_PAYMENT_ID" }, 409);
      if (order.provider !== "qi_card" && order.provider !== "zaincash") return json(req, { error: "PROVIDER_NOT_ENABLED" }, 400);
      const reason = String(body.reason ?? "Academy refund").slice(0,180);
      const { data: reservation, error: reserveError } = await admin.rpc("academy_reserve_refund", {
        _order_id: order.id, _amount_iqd: amount, _reason: reason,
        _created_by: user.id, _idempotency_key: idempotencyKey,
      });
      if (reserveError || !reservation?.refund_id) {
        const message = reserveError?.message ?? "REFUND_RESERVATION_FAILED";
        const code = message.includes("NOT_REFUNDABLE") ? 409 : message.includes("EXCEEDS") || message.includes("REVERSAL_ONLY") ? 400 : 500;
        return json(req, { error: message }, code);
      }

      let result: Record<string, any>;
      try {
        result = order.provider === "qi_card"
          ? await refundQiPayment(order.provider_payment_id, amount, reason)
          : await reverseZainCashPayment(order.provider_payment_id, reason);
      } catch (gatewayError) {
        // Keep the reservation pending when the network outcome is ambiguous.
        // The admin can reconcile with the provider before retrying a refund.
        const message = gatewayError instanceof Error ? gatewayError.message : String(gatewayError);
        return json(req, { error: message, refund_id: reservation.refund_id, refund_status: "pending", reconcile_required: true }, 502);
      }
      const providerResult = String(result.status ?? "").toUpperCase();
      const succeeded = ["SUCCESS", "REFUNDED", "REVERSED"].includes(providerResult);
      const failed = ["FAILED", "DECLINED", "ERROR"].includes(providerResult);
      const finalStatus = succeeded ? "succeeded" : failed ? "failed" : null;
      if (finalStatus) {
        const { error: completeError } = await admin.rpc("academy_complete_refund", {
          _refund_id: reservation.refund_id,
          _provider_refund_id: String(result.refundId ?? result.transactionId ?? ""),
          _final_status: finalStatus,
        });
        if (completeError) throw completeError;
      }
      return json(req, {
        success: succeeded,
        refund_id: reservation.refund_id,
        refund_status: finalStatus ?? "pending",
        provider_status: providerResult || "PENDING",
      });
    }
    return json(req, { error: "UNKNOWN_ACTION" }, 400);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return json(req, { error: message }, message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500);
  }
});
