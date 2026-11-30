
import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ClipboardList,
  ShieldAlert,
  CheckCircle2,
  Clock,
  Filter,
} from "lucide-react";

import type {
  SecurityAlert,
  SecurityAuditRecord,
} from "@/lib/security-api";

type Props = {
  alerts: SecurityAlert[];
  audit: SecurityAuditRecord[];
  loading: boolean;
  onAcknowledgeAlert: (id: string) => Promise<void>;
};

type Tab = "alerts" | "audit";
type SeverityFilter = "all" | "high" | "critical";

const actionLabels: Record<string, string> = {
  security_event_acknowledged: "تأكيد مراجعة حدث أمني",
};

function formatDate(value: string) {
  return new Date(value).toLocaleString("ar-IQ");
}

export default function SecurityOperationsPanel({
  alerts,
  audit,
  loading,
  onAcknowledgeAlert,
}: Props) {
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");

  async function handleAcknowledgeAlert(id: string) {
    setProcessingId(id);
    setActionError("");

    try {
      await onAcknowledgeAlert(id);
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : "تعذرت معالجة التنبيه.",
      );
    } finally {
      setProcessingId(null);
    }
  }

  const [activeTab, setActiveTab] = useState<Tab>("alerts");
  const [severity, setSeverity] = useState<SeverityFilter>("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const filteredAlerts = useMemo(() => {
    return alerts.filter((alert) => {
      const matchesSeverity =
        severity === "all" || alert.severity === severity;

      const date = new Date(alert.created_at);
      const matchesFrom =
        !fromDate || date >= new Date(`${fromDate}T00:00:00`);

      const matchesTo =
        !toDate || date <= new Date(`${toDate}T23:59:59.999`);

      return matchesSeverity && matchesFrom && matchesTo;
    });
  }, [alerts, severity, fromDate, toDate]);

  const filteredAudit = useMemo(() => {
    return audit.filter((record) => {
      const date = new Date(record.created_at);
      const matchesFrom =
        !fromDate || date >= new Date(`${fromDate}T00:00:00`);

      const matchesTo =
        !toDate || date <= new Date(`${toDate}T23:59:59.999`);

      return matchesFrom && matchesTo;
    });
  }, [audit, fromDate, toDate]);

  const criticalCount = alerts.filter(
    (alert) => alert.severity === "critical",
  ).length;

  const pendingCount = alerts.filter(
    (alert) => !alert.acknowledged_at,
  ).length;

  return (
    <section className="space-y-5" dir="rtl">
      <div>
        <h2 className="text-xl font-bold">
          العمليات والتنبيهات الأمنية
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          متابعة التنبيهات الأمنية ومراجعة سجل العمليات الإدارية.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <article className="rounded-2xl border bg-card p-4">
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">
              إجمالي التنبيهات
            </span>
            <AlertTriangle className="size-5 text-primary" />
          </div>
          <p className="mt-3 text-2xl font-bold tabular-nums">
            {alerts.length}
          </p>
        </article>

        <article className="rounded-2xl border bg-card p-4">
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">
              تنبيهات حرجة
            </span>
            <ShieldAlert className="size-5 text-red-600" />
          </div>
          <p className="mt-3 text-2xl font-bold tabular-nums">
            {criticalCount}
          </p>
        </article>

        <article className="rounded-2xl border bg-card p-4">
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">
              بانتظار المراجعة
            </span>
            <Clock className="size-5 text-primary" />
          </div>
          <p className="mt-3 text-2xl font-bold tabular-nums">
            {pendingCount}
          </p>
        </article>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setActiveTab("alerts")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold ${
            activeTab === "alerts"
              ? "bg-primary text-primary-foreground"
              : "border hover:bg-muted"
          }`}
        >
          <ShieldAlert className="size-4" />
          التنبيهات الأمنية
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("audit")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold ${
            activeTab === "audit"
              ? "bg-primary text-primary-foreground"
              : "border hover:bg-muted"
          }`}
        >
          <ClipboardList className="size-4" />
          سجل التدقيق
        </button>
      </div>

      <div className="rounded-2xl border bg-card p-4">
        <div className="mb-3 flex items-center gap-2">
          <Filter className="size-4 text-primary" />
          <h3 className="font-semibold">تصفية السجلات</h3>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {activeTab === "alerts" && (
            <label className="space-y-1 text-sm">
              <span className="text-muted-foreground">
                مستوى الخطورة
              </span>
              <select
                value={severity}
                onChange={(event) =>
                  setSeverity(event.target.value as SeverityFilter)
                }
                className="w-full rounded-lg border bg-background p-2.5"
              >
                <option value="all">جميع المستويات</option>
                <option value="high">مرتفع</option>
                <option value="critical">حرج</option>
              </select>
            </label>
          )}

          <label className="space-y-1 text-sm">
            <span className="text-muted-foreground">
              من تاريخ
            </span>
            <input
              type="date"
              value={fromDate}
              onChange={(event) => setFromDate(event.target.value)}
              className="w-full rounded-lg border bg-background p-2.5"
            />
          </label>

          <label className="space-y-1 text-sm">
            <span className="text-muted-foreground">
              إلى تاريخ
            </span>
            <input
              type="date"
              value={toDate}
              onChange={(event) => setToDate(event.target.value)}
              min={fromDate || undefined}
              className="w-full rounded-lg border bg-background p-2.5"
            />
          </label>
        </div>

        <button
          type="button"
          onClick={() => {
            setSeverity("all");
            setFromDate("");
            setToDate("");
          }}
          className="mt-3 text-sm font-semibold text-primary hover:underline"
        >
          مسح عوامل التصفية
        </button>
      </div>

      {activeTab === "alerts" ? (
        <div className="overflow-hidden rounded-2xl border bg-card">
          <div className="border-b p-4">
            <h3 className="font-bold">قائمة التنبيهات</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              {filteredAlerts.length} تنبيه بعد التصفية
            </p>
          </div>

          {loading ? (
            <p className="p-8 text-center text-muted-foreground">
              جارٍ تحميل التنبيهات...
            </p>
          ) : filteredAlerts.length === 0 ? (
            <p className="p-8 text-center text-muted-foreground">
              لا توجد تنبيهات مطابقة للتصفية.
            </p>
          ) : (
            <div className="divide-y">
              {filteredAlerts.map((alert) => (
                <article key={alert.id} className="space-y-3 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {alert.severity === "critical" ? (
                        <ShieldAlert className="size-5 text-red-600" />
                      ) : (
                        <AlertTriangle className="size-5 text-orange-600" />
                      )}

                      <h4 className="font-semibold">
                        {alert.title}
                      </h4>
                    </div>

                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${
                        alert.severity === "critical"
                          ? "bg-red-500/10 text-red-700 dark:text-red-400"
                          : "bg-orange-500/10 text-orange-700 dark:text-orange-400"
                      }`}
                    >
                      {alert.severity === "critical" ? "حرج" : "مرتفع"}
                    </span>
                  </div>

                  <p className="text-sm leading-7 text-muted-foreground">
                    {alert.message}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>
                      رقم الحدث: {alert.event_id}
                    </span>
                    <time dir="ltr">
                      {formatDate(alert.created_at)}
                    </time>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
  {alert.acknowledged_at ? (
    <span className="inline-flex items-center gap-1 text-xs text-green-700 dark:text-green-400">
      <CheckCircle2 className="size-4" />
      تمت المراجعة
    </span>
  ) : (
    <span className="text-xs text-muted-foreground">
      بانتظار المراجعة
    </span>
  )}

  {!alert.acknowledged_at && (
    <button
      type="button"
      onClick={() => handleAcknowledgeAlert(alert.id)}
      disabled={processingId === alert.id}
      className="rounded-lg border px-3 py-2 text-xs font-semibold hover:bg-muted disabled:opacity-50"
    >
      {processingId === alert.id
        ? "جارٍ التأكيد..."
        : "تأكيد معالجة التنبيه"}
    </button>
  )}
</div>
                    {alert.acknowledged_at ? (
                      <span className="inline-flex items-center gap-1 text-green-700 dark:text-green-400">
                        <CheckCircle2 className="size-4" />
                        تمت المراجعة
                      </span>
                    ) : (
                      <span className="text-muted-foreground">
                        بانتظار المراجعة
                      </span>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border bg-card">
          <div className="border-b p-4">
            <h3 className="font-bold">سجل التدقيق الإداري</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              {filteredAudit.length} عملية بعد التصفية
            </p>
          </div>

          {loading ? (
            <p className="p-8 text-center text-muted-foreground">
              جارٍ تحميل سجل التدقيق...
            </p>
          ) : filteredAudit.length === 0 ? (
            <p className="p-8 text-center text-muted-foreground">
              لا توجد عمليات مسجلة مطابقة للتصفية.
            </p>
          ) : (
            <div className="divide-y">
              {filteredAudit.map((record) => (
                <article key={record.id} className="space-y-2 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">
                      {actionLabels[record.action] ?? record.action}
                    </span>
                    <time
                      className="text-xs text-muted-foreground"
                      dir="ltr"
                    >
                      {formatDate(record.created_at)}
                    </time>
                  </div>

                  <p className="break-all text-xs text-muted-foreground">
                    هوية المنفذ: {record.actor_id}
                  </p>

                  {record.target_id && (
                    <p className="break-all text-xs text-muted-foreground">
                      العنصر المستهدف: {record.target_id}
                    </p>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
