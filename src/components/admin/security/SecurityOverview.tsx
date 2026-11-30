
import {
  Activity,
  AlertTriangle,
  ShieldAlert,
  ClipboardCheck,
  RefreshCw,
} from "lucide-react";

import type { SecuritySummary } from "@/lib/security-api";

type Props = {
  summary: SecuritySummary | null;
  loading: boolean;
  onRefresh: () => void;
};

export default function SecurityOverview({
  summary,
  loading,
  onRefresh,
}: Props) {
  const cards = [
    {
      label: "الأحداث خلال 24 ساعة",
      value: summary?.total_24h ?? "—",
      icon: Activity,
    },
    {
      label: "الأحداث عالية الخطورة",
      value: summary?.high_risk ?? "—",
      icon: AlertTriangle,
    },
    {
      label: "الأحداث الحرجة",
      value: summary?.critical_risk ?? "—",
      icon: ShieldAlert,
    },
    {
      label: "بانتظار المراجعة",
      value: summary?.unacknowledged ?? "—",
      icon: ClipboardCheck,
    },
  ];

  return (
    <section className="space-y-4" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">مؤشرات الأمن</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            ملخص الأحداث المسجلة في خدمة الحماية.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm hover:bg-muted disabled:opacity-50"
        >
          <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
          تحديث البيانات
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;

          return (
            <article
              key={card.label}
              className="rounded-2xl border bg-card p-5"
            >
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">
                  {card.label}
                </p>
                <Icon className="size-5 text-primary" />
              </div>

              <p className="mt-4 text-3xl font-bold tabular-nums">
                {card.value}
              </p>
            </article>
          );
        })}
      </div>
    </section>
  );
}
