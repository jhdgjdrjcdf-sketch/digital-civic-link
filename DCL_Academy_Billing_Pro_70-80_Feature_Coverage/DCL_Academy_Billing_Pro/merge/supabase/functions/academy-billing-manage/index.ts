import { admin, json, options, parseJson, requireUser } from "../_shared/academy-billing.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return options(req);
  if (req.method !== "POST") return json(req, { error: "METHOD_NOT_ALLOWED" }, 405);
  try {
    const { user } = await requireUser(req);
    const body = await parseJson(req);
    const action = String(body.action ?? "");
    const subscriptionId = String(body.subscription_id ?? "");
    if (action === "start_trial") {
      const planId = String(body.plan_id ?? "");
      if (!planId) return json(req, { error: "PLAN_ID_REQUIRED" }, 400);
      const { data, error } = await admin.rpc("academy_start_trial", {
        _user_id: user.id, _plan_id: planId,
      });
      if (error) {
        if (String(error.message).includes("academy_billing_trials_pkey") || String(error.message).includes("duplicate key")) {
          return json(req, { error: "TRIAL_ALREADY_USED" }, 409);
        }
        if (String(error.message).includes("TRIAL_NOT_AVAILABLE")) return json(req, { error: "TRIAL_NOT_AVAILABLE" }, 400);
        throw error;
      }
      return json(req, data);
    }

    if (!subscriptionId) return json(req, { error: "SUBSCRIPTION_ID_REQUIRED" }, 400);
    const { data: sub, error: subError } = await admin.from("academy_billing_subscriptions").select("*")
      .eq("id", subscriptionId).eq("user_id", user.id).single();
    if (subError || !sub) return json(req, { error: "SUBSCRIPTION_NOT_FOUND" }, 404);
    const now = new Date();
    let update: Record<string, unknown> = {};
    if (action === "cancel_at_period_end") {
      if (!["active", "trialing"].includes(sub.status)) return json(req, { error: "SUBSCRIPTION_NOT_CANCELLABLE" }, 409);
      update = { cancel_at_period_end: true };
    } else if (action === "cancel_now") {
      if (!["active", "trialing", "paused"].includes(sub.status)) return json(req, { error: "SUBSCRIPTION_NOT_CANCELLABLE" }, 409);
      update = { status: "canceled", cancel_at_period_end: false };
    } else if (action === "pause") {
      if (!["active", "trialing"].includes(sub.status)) return json(req, { error: "SUBSCRIPTION_NOT_PAUSABLE" }, 409);
      update = { status: "paused", paused_at: now.toISOString() };
    } else if (action === "resume") {
      if (sub.status !== "paused") return json(req, { error: "SUBSCRIPTION_NOT_PAUSED" }, 409);
      if (new Date(sub.current_period_end).getTime() <= now.getTime()) return json(req, { error: "SUBSCRIPTION_EXPIRED" }, 409);
      update = { status: "active", paused_at: null, resumed_at: now.toISOString() };
    } else if (action === "change_plan") {
      return json(req, { error: "PLAN_CHANGE_REQUIRES_NEW_CHECKOUT", use: "academy-payment-create" }, 409);
    } else return json(req, { error: "UNKNOWN_ACTION" }, 400);
    const { error: updateError } = await admin.from("academy_billing_subscriptions").update(update).eq("id", subscriptionId);
    if (updateError) throw updateError;
    return json(req, { success: true, action });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return json(req, { error: message }, message === "UNAUTHENTICATED" ? 401 : 500);
  }
});
