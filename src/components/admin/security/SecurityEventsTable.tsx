
import { useState } from "react";
import { CheckCircle2, RefreshCw } from "lucide-react";

import type {
  SecurityEvent,
  SecurityRisk,
} from "@/lib/security-api";

type Props = {
  events: SecurityEvent[];
  loading: boolean;
  onRefresh: () => void;
  onAcknowledge: (id: string) => Promise<void>;
};

const riskLabels: Record<SecurityRisk, string> = {
  low: "منخفض",
  medium: "متوسط",
  high: "مرتفع",
  critical: "حرج",
};

const riskStyles: Record<SecurityRisk, string> = {
  low: "bg-muted text-muted-foreground",
  medium: "bg-yellow-500/10 text-yellow-700 dark:text-yellow-400",
  high: "bg-orange-500/10 text-orange-700 dark:text-orange-400",
  critical: "bg-red-500/10 text-red-700 dark:text-red-400",
};

const eventLabels: Record<string, string> = {
  honeypot_probe: "الوصول إلى نقطة الطُعم",
  auth_failure: "فشل المصادقة",
  admin_access_denied: "رفض الوصول الإداري",
  rate_limit_triggered: "تجاوز حد الطلبات",
};

export default function SecurityEventsTable({
  events,
  loading,
  onRefresh,
  onAcknowledge,
}: Props) {
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");

  async function handleAcknowledge(id: string) {
    setProcessingId(id);
    setActionError("");

    try {
      await onAcknowledge(id);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "تعذرت مراجعة الحدث.",
      );
    } finally {
      setProcessingId(null);
    }
  }

  return (
    <section className="overflow-hidden rounded-2xl border bg-card" dir="rtl">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
        <div>
          <h2 className="font-bold">سجل الأحداث الأمنية</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            آخر الأحداث المسجلة في الخادم.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm hover:bg-muted disabled:opacity-50"
        >
          <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
          تحديث
        </button>
      </header>

      {actionError && (
        <p role="alert" className="m-4 rounded-lg bg-red-500/10 p-3 text-sm text-red-600">
          {actionError}
        </p>
      )}

      {loading ? (
        <p className="p-10 text-center text-muted-foreground">
          جارٍ تحميل الأحداث...
        </p>
      ) : events.length === 0 ? (
        <p className="p-10 text-center text-muted-foreground">
          لا توجد أحداث مسجلة حالياً.
        </p>
      ) : (
        <div className="divide-y">
          {events.map((event) => {
            const risk = event.risk_level;

            return (
              <article key={event.id} className="space-y-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">
                      {eventLabels[event.event_type] ?? event.event_type}
                    </span>

                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                        riskStyles[risk] ?? riskStyles.medium
                      }`}
                    >
                      {riskLabels[risk] ?? "غير محدد"}
                    </span>
                  </div>

                  <time className="text-xs text-muted-foreground" dir="ltr">
                    {new Date(event.created_at).toLocaleString("ar-IQ")}
                  </time>
                </div>

                <p className="text-sm text-muted-foreground">
                  {event.summary}
                </p>

                <div className="flex items-center justify-between gap-3">
                  {event.acknowledged_at ? (
                    <span className="inline-flex items-center gap-1 text-xs text-green-700 dark:text-green-400">
                      <CheckCircle2 className="size-4" />
                      تمت المراجعة
                    </span>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      بانتظار المراجعة
                    </span>
                  )}

                  {!event.acknowledged_at && (
                    <button
                      type="button"
                      onClick={() => handleAcknowledge(event.id)}
                      disabled={processingId === event.id}
                      className="rounded-lg border px-3 py-2 text-xs font-semibold hover:bg-muted disabled:opacity-50"
                    >
                      {processingId === event.id
                        ? "جارٍ التنفيذ..."
                        : "تأكيد المراجعة"}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
