import { admin, getQiStatus, getZainCashStatus, json, normalizeStatus, options, parseJson, remoteAmountAndCurrency, requireUser, updateOrderStatus } from "../_shared/academy-billing.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return options(req);
  if (req.method !== "POST") return json(req, { error: "METHOD_NOT_ALLOWED" }, 405);
  try {
    const { user } = await requireUser(req);
    const body = await parseJson(req);
    if (typeof body.order_id !== "string") return json(req, { error: "ORDER_ID_REQUIRED" }, 400);
    const { data: order, error } = await admin.from("academy_payment_orders").select("*").eq("id", body.order_id).eq("user_id", user.id).single();
    if (error || !order) return json(req, { error: "ORDER_NOT_FOUND" }, 404);
    if (["paid", "refunded", "partially_refunded", "cancelled", "expired"].includes(order.status)) {
      return json(req, { order_id: order.id, status: order.status });
    }
    if (!order.provider_payment_id) return json(req, { error: "PROVIDER_PAYMENT_NOT_CREATED" }, 409);

    const provider = order.provider as "qi_card" | "zaincash";
    const remote = provider === "qi_card"
      ? await getQiStatus(order.provider_payment_id)
      : await getZainCashStatus(order.provider_payment_id);
    const remoteStatus = String(remote.status ?? "UNKNOWN");
    const { amount, currency } = remoteAmountAndCurrency(remote);
    if (amount !== Number(order.amount_iqd) || currency !== "IQD") {
      return json(req, { error: "GATEWAY_AMOUNT_OR_CURRENCY_MISMATCH" }, 409);
    }
    await updateOrderStatus(order, remoteStatus, normalizeStatus(provider, remoteStatus));
    const { data: current } = await admin.from("academy_payment_orders").select("id,status,amount_iqd,currency,paid_at").eq("id", order.id).single();
    return json(req, { order: current });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return json(req, { error: message }, message === "UNAUTHENTICATED" ? 401 : 500);
  }
});
