
import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ShieldCheck, AlertCircle } from "lucide-react";

import SecurityOverview from "@/components/admin/security/SecurityOverview";
import SecurityEventsTable from "@/components/admin/security/SecurityEventsTable";

import {
  acknowledgeSecurityEvent,
  getSecurityEvents,
  getSecuritySummary,
  type SecurityEvent,
  type SecuritySummary,
} from "@/lib/security-api";

export const Route = createFileRoute("/admin_/security")({
  staticData: { sitemap: false },
  component: SecurityCenterPage,
});

function SecurityCenterPage() {
  const [summary, setSummary] = useState<SecuritySummary | null>(null);
  const [events, setEvents] = useState<SecurityEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadSecurityData = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const [summaryData, eventData] = await Promise.all([
        getSecuritySummary(),
        getSecurityEvents(),
      ]);

      setSummary(summaryData);
      setEvents(eventData);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "تعذر تحميل بيانات مركز الأمن.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSecurityData();
  }, [loadSecurityData]);

  async function handleAcknowledge(id: string) {
    await acknowledgeSecurityEvent(id);
    await loadSecurityData();
  }

  return (
    <main className="min-h-screen space-y-8 p-4 sm:p-8" dir="rtl">
      <header className="space-y-3">
        <div className="flex items-center gap-3">
          <div className="rounded-2xl bg-primary/10 p-3">
            <ShieldCheck className="size-7 text-primary" />
          </div>

          <div>
            <p className="text-sm text-primary">لوحة الإدارة</p>
            <h1 className="text-2xl font-bold sm:text-3xl">
              مركز الصلاحيات والأمن
            </h1>
          </div>
        </div>

        <p className="max-w-3xl text-sm leading-7 text-muted-foreground">
          متابعة الأحداث الأمنية، مراجعة محاولات الوصول غير المصرح بها،
          ومراقبة مؤشرات الحماية المسجلة في الخادم.
        </p>
      </header>

      <div className="rounded-2xl border bg-card p-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-1 size-5 shrink-0 text-primary" />
          <div>
            <p className="font-semibold">حالة مركز الأمن</p>
            <p className="mt-1 text-sm text-muted-foreground">
              البيانات المعروضة تُجلب من خدمة Rust، ولا تُستخدم أرقام تجريبية.
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-400"
        >
          <AlertCircle className="mt-0.5 size-5 shrink-0" />
          <p>{error}</p>
        </div>
      )}

      <SecurityOverview
        summary={summary}
        loading={loading}
        onRefresh={() => void loadSecurityData()}
      />

      <SecurityEventsTable
        events={events}
        loading={loading}
        onRefresh={() => void loadSecurityData()}
        onAcknowledge={handleAcknowledge}
      />
    </main>
  );
}
