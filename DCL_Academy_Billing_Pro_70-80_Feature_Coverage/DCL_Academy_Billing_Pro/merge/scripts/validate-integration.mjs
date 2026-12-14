import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = new URL("../..", import.meta.url).pathname;
const required = [
  "merge/supabase/migrations/20261213000100_academy_billing_core.sql",
  "merge/supabase/functions/_shared/academy-billing.ts",
  "merge/supabase/functions/academy-payment-create/index.ts",
  "merge/supabase/functions/academy-payment-status/index.ts",
  "merge/supabase/functions/academy-payment-qi-webhook/index.ts",
  "merge/supabase/functions/academy-payment-zaincash-webhook/index.ts",
  "merge/supabase/functions/academy-billing-manage/index.ts",
  "merge/supabase/functions/academy-payment-admin/index.ts",
  "merge/src/lib/academy-billing.ts",
  "merge/src/lib/academy-payment-providers.ts",
  "merge/src/components/academy/AcademyCheckoutCard.tsx",
  "merge/src/components/academy/AcademyBillingPanel.tsx",
  "merge/src/components/admin/AcademyBillingAdminPanel.tsx",
  "merge/src/routes/academy.billing.tsx",
];
let failures = 0;
for (const path of required) {
  if (!existsSync(join(root, path))) { console.error(`MISSING ${path}`); failures++; }
  else console.log(`OK ${path}`);
}
const sql = readFileSync(join(root, required[0]), "utf8");
for (const token of ["academy_payment_orders", "academy_payment_events", "academy_billing_invoices", "row level security", "academy_user_has_course_access", "revoke insert, update on public.course_enrollments from authenticated", "Payment required before enrolling", "academy_reserve_refund", "academy_complete_refund", "academy_start_trial", "ACTIVE_SUBSCRIPTION_EXISTS"]) {
  if (!sql.toLowerCase().includes(token.toLowerCase())) { console.error(`SQL CHECK FAILED: ${token}`); failures++; }
  else console.log(`OK SQL ${token}`);
}
const shared = readFileSync(join(root, "merge/supabase/functions/_shared/academy-billing.ts"), "utf8");
for (const token of ["verifyQiWebhook", "verifyZainCashJwt", "Idempotency", "finalizePaidOrder"]) {
  if (!shared.toLowerCase().includes(token.toLowerCase())) { console.error(`SHARED CHECK FAILED: ${token}`); failures++; }
  else console.log(`OK shared ${token}`);
}
if (failures) process.exit(1);
console.log("Structural validation passed. This does not compile or call payment gateways.");
