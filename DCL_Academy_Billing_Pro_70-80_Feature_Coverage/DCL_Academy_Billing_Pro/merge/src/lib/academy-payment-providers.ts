export type AcademyProviderId = "qi_card" | "zaincash" | "fib" | "fastpay" | "asiacell_cash" | "switch" | "nass_wallet";

export type AcademyProviderDescriptor = {
  id: AcademyProviderId;
  name: string;
  kind: "card_gateway" | "wallet" | "switch";
  enabled: boolean;
  note: string;
};

// Only providers with reviewed endpoint contracts and working server adapters
// are enabled. The rest are explicit extension slots, not fake integrations.
export const ACADEMY_PAYMENT_PROVIDERS: readonly AcademyProviderDescriptor[] = [
  { id: "qi_card", name: "Qi Card", kind: "card_gateway", enabled: true, note: "Hosted card checkout; server status lookup; signed webhook; refunds." },
  { id: "zaincash", name: "ZainCash", kind: "wallet", enabled: true, note: "OAuth transaction initialization; inquiry; signed callback; full reversal." },
  { id: "fib", name: "FIB", kind: "card_gateway", enabled: false, note: "Adapter slot; do not enable until official merchant API and sandbox tests exist." },
  { id: "fastpay", name: "FastPay", kind: "wallet", enabled: false, note: "Adapter slot; awaiting verified merchant API contract." },
  { id: "asiacell_cash", name: "AsiaCell Cash", kind: "wallet", enabled: false, note: "Adapter slot; awaiting verified merchant API contract." },
  { id: "switch", name: "Iraqi Switch", kind: "switch", enabled: false, note: "Adapter slot; card routing requires an approved acquiring integration." },
  { id: "nass_wallet", name: "Nass Wallet", kind: "wallet", enabled: false, note: "Adapter slot; awaiting verified merchant API contract." },
] as const;

export function getEnabledAcademyProviders() {
  return ACADEMY_PAYMENT_PROVIDERS.filter((provider) => provider.enabled);
}
