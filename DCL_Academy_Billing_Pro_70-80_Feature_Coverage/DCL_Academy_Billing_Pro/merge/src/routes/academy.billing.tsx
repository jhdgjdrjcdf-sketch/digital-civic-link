import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { AcademyBillingPanel } from "@/components/academy/AcademyBillingPanel";

export const Route = createFileRoute("/academy/billing")({
  staticData: { sitemap: false },
  head: () => ({ meta: [
    { title: "الفوترة والمدفوعات — أكاديمية القيادة" },
    { name: "description", content: "اشتراكات الأكاديمية وطلبات الدفع والفواتير." },
    { name: "robots", content: "noindex" },
  ] }),
  component: AcademyBillingRoute,
});

function AcademyBillingRoute() {
  return <AppShell arabicTitle="أكاديمية القيادة" title="Academy billing"><AcademyBillingPanel /></AppShell>;
}
