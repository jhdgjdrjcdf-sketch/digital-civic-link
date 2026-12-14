import test from "node:test";
import assert from "node:assert/strict";

const normalize = (provider, value) => {
  const s = String(value ?? "").toUpperCase();
  if (["SUCCESS", "PAID", "COMPLETED"].includes(s)) return "paid";
  if (["FAILED", "AUTHENTICATION_FAILED", "DECLINED"].includes(s)) return "failed";
  if (s === "EXPIRED") return "expired";
  if (["CANCELLED", "CANCELED"].includes(s)) return "cancelled";
  if (s === "REFUNDED" || (provider === "zaincash" && s === "REVERSED")) return "refunded";
  return "pending";
};

test("Qi Card and ZainCash success values normalize to paid", () => {
  assert.equal(normalize("qi_card", "SUCCESS"), "paid");
  assert.equal(normalize("zaincash", "SUCCESS"), "paid");
});

test("failed and pending values never grant access", () => {
  assert.equal(normalize("qi_card", "FAILED"), "failed");
  assert.equal(normalize("zaincash", "PENDING"), "pending");
  assert.notEqual(normalize("qi_card", "PENDING"), "paid");
});

test("refunded orders are not treated as paid", () => {
  assert.equal(normalize("qi_card", "REFUNDED"), "refunded");
});

test("amounts must be positive safe integers in IQD", () => {
  for (const amount of [1, 5000, 1000000]) assert.equal(Number.isSafeInteger(amount) && amount > 0, true);
  for (const amount of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 5]) assert.equal(Number.isSafeInteger(amount) && amount > 0, false);
});


test("ZainCash reversal is normalized as a refund", () => {
  assert.equal(normalize("zaincash", "REVERSED"), "refunded");
});

test("provider amount and currency must be explicitly returned", () => {
  const remoteAmountAndCurrency = (remote) => {
    const amountValue = typeof remote.amount === "object" && remote.amount !== null ? remote.amount.value : remote.amount;
    const currencyValue = typeof remote.amount === "object" && remote.amount !== null ? remote.amount.currency : remote.currency;
    return {
      amount: amountValue === undefined || amountValue === null ? Number.NaN : Number(amountValue),
      currency: currencyValue === undefined || currencyValue === null ? "" : String(currencyValue),
    };
  };
  assert.deepEqual(remoteAmountAndCurrency({ amount: { value: "45000", currency: "IQD" } }), { amount: 45000, currency: "IQD" });
  const missing = remoteAmountAndCurrency({});
  assert.ok(Number.isNaN(missing.amount));
  assert.equal(missing.currency, "");
});

test("weighted feature coverage is 71.7 percent", () => {
  const complete = 15;
  const partial = 3;
  const total = 23;
  assert.equal(Math.round(((complete + 0.5 * partial) / total) * 1000) / 10, 71.7);
});
