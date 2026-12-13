import { admin, createQiPayment, createZainCashPayment, json, normalizeProvider, options, parseJson, requireUser } from "../_shared/academy-billing.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return options(req);
  if (req.method !== "POST") return json(req, { error: "METHOD_NOT_ALLOWED" }, 405);
  try {
    const { user } = await requireUser(req);
    const body = await parseJson(req);
    const courseId = typeof body.course_id === "string" ? body.course_id : null;
    const planId = typeof body.plan_id === "string" ? body.plan_id : null;
    if (Boolean(courseId) === Boolean(planId)) return json(req, { error: "SUPPLY_ONE_TARGET_ONLY" }, 400);
    const provider = normalizeProvider(body.provider);
    const headerKey = req.headers.get("Idempotency-Key");
    const idempotencyKey = String(headerKey || body.idempotency_key || crypto.randomUUID()).slice(0, 120);

    const { data: existing } = await admin.from("academy_payment_orders").select("id,status,checkout_url,provider_payment_id")
      .eq("user_id", user.id).eq("idempotency_key", idempotencyKey).maybeSingle();
    if (existing) {
      if (existing.checkout_url && existing.status === "pending") return json(req, { order_id: existing.id, checkout_url: existing.checkout_url, reused: true });
      return json(req, { error: "IDEMPOTENCY_KEY_ALREADY_USED", order_id: existing.id, status: existing.status }, 409);
    }

    let amountIqd = 0;
    let description = "";
    if (courseId) {
      const { data: price, error } = await admin.from("academy_course_prices").select("amount_iqd,is_active").eq("course_id", courseId).maybeSingle();
      if (error) throw error;
      if (!price) return json(req, { error: "COURSE_IS_FREE_OR_NOT_PRICED" }, 400);
      if (!price.is_active) return json(req, { error: "COURSE_PRICE_DISABLED" }, 409);
      if (Number(price.amount_iqd) <= 0) return json(req, { error: "COURSE_IS_FREE_OR_NOT_PRICED" }, 400);
      amountIqd = Number(price.amount_iqd);
      const { data: course, error: courseError } = await admin.from("courses")
        .select("id,title,status").eq("id", courseId).single();
      if (courseError || !course || course.status !== "published") return json(req, { error: "COURSE_NOT_AVAILABLE" }, 404);
      description = `Course: ${String(course.title ?? courseId).slice(0, 150)}`;
      const { data: access } = await admin.rpc("academy_user_has_course_access", { _user_id: user.id, _course_id: courseId });
      const { data: priorEnrollment } = await admin.from("course_enrollments").select("id")
        .eq("user_id", user.id).eq("course_id", courseId).maybeSingle();
      if (access || priorEnrollment) return json(req, { error: "ALREADY_HAS_ACCESS" }, 409);
    } else {
      const { data: plan, error } = await admin.from("academy_billing_plans").select("id,name_ar,amount_iqd,is_active").eq("id", planId).single();
      if (error || !plan || !plan.is_active || Number(plan.amount_iqd) <= 0) return json(req, { error: "PLAN_NOT_AVAILABLE" }, 400);
      amountIqd = Number(plan.amount_iqd);
      description = `Plan: ${String(plan.name_ar).slice(0, 150)}`;
    }
    if (!Number.isSafeInteger(amountIqd) || amountIqd <= 0) return json(req, { error: "INVALID_SERVER_PRICE" }, 400);

    const requestId = crypto.randomUUID();
    const { data: order, error: insertError } = await admin.from("academy_payment_orders").insert({
      user_id: user.id, course_id: courseId, plan_id: planId, provider, amount_iqd: amountIqd,
      idempotency_key: idempotencyKey, provider_request_id: requestId, description, status: "pending",
      expires_at: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
    }).select("*").single();
    if (insertError || !order) throw insertError ?? new Error("ORDER_CREATE_FAILED");

    const customerEmail = user.email ?? undefined;
    const customerPhone = typeof body.customer_phone === "string" ? body.customer_phone.slice(0, 30) : undefined;
    const gateway = provider === "qi_card"
      ? await createQiPayment({ orderId: order.id, requestId, amountIqd, customerEmail, customerPhone })
      : await createZainCashPayment({ orderId: order.id, requestId, amountIqd, customerPhone });

    const { error: updateError } = await admin.from("academy_payment_orders").update({
      provider_payment_id: gateway.paymentId, checkout_url: gateway.checkoutUrl,
      provider_status: "CREATED",
    }).eq("id", order.id);
    if (updateError) throw updateError;
    return json(req, { order_id: order.id, checkout_url: gateway.checkoutUrl, provider, amount_iqd: amountIqd });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const status = message === "UNAUTHENTICATED" ? 401 : message === "PROVIDER_NOT_ENABLED" ? 400 : 500;
    return json(req, { error: message }, status);
  }
});
