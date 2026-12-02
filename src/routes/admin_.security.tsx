import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ShieldCheck, AlertCircle } from "lucide-react";

import { AppShell } from "@/components/AppShell";
import { EmptyState, LoadingList } from "@/components/States";
import { Button } from "@/components/ui/button";
import { useRoles } from "@/lib/auth";
import SecurityOverview from "@/components/admin/security/SecurityOverview";
import SecurityEventsTable from "@/components/admin/security/SecurityEventsTable";
import SecurityOperationsPanel from "@/components/admin/security/SecurityOperationsPanel";

import {
  acknowledgeSecurityEvent,
  acknowledgeSecurityAlert,
  getSecurityEvents,
  getSecuritySummary,
  getSecurityAlerts,
  getSecurityAudit,
  type SecurityEvent,
  type SecuritySummary,
  type SecurityAlert,
  type SecurityAuditRecord,
} from "@/lib/security-api";

export const Route = createFileRoute("/admin_/security")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Security Center — Administration" },
      {
        name: "description",
        content: "Authorized administration of security events, alerts, and audit activity.",
      },
      { property: "og:title", content: "Security Center — Administration" },
      {
        property: "og:description",
        content: "Authorized administration of security events, alerts, and audit activity.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SecurityCenterPage,
});

function SecurityCenterPage() {
  const { roles, isPending: rolesPending, isSignedIn } = useRoles();
  const isSecurityAdmin = roles.includes("super_admin");
  const [summary, setSummary] = useState<SecuritySummary | null>(null);
  const [events, setEvents] = useState<SecurityEvent[]>([]);
  const [alerts, setAlerts] = useState<SecurityAlert[]>([]);
  const [audit, setAudit] = useState<SecurityAuditRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadSecurityData = useCallback(
    async (showLoading = true) => {
      if (!isSignedIn || !isSecurityAdmin) return;

      if (showLoading) {
        setLoading(true);
      }

      setError("");

      try {
        const [summaryData, eventData, alertData, auditData] = await Promise.all([
          getSecuritySummary(),
          getSecurityEvents(),
          getSecurityAlerts(),
          getSecurityAudit(),
        ]);

        setSummary(summaryData);
        setEvents(eventData);
        setAlerts(alertData);
        setAudit(auditData);
      } catch (err) {
        setError(err instanceof Error ? err.message : "تعذر تحميل بيانات مركز الأمن.");
      } finally {
        if (showLoading) {
          setLoading(false);
        }
      }
    },
    [isSignedIn, isSecurityAdmin],
  );

  useEffect(() => {
    if (!isSignedIn || !isSecurityAdmin) {
      setLoading(false);
      return;
    }

    void loadSecurityData();

    const intervalId = window.setInterval(() => {
      void loadSecurityData(false);
    }, 30_000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [isSignedIn, isSecurityAdmin, loadSecurityData]);

  async function handleAcknowledge(id: string) {
    await acknowledgeSecurityEvent(id);
    await loadSecurityData(false);
  }

  async function handleAcknowledgeAlert(id: string) {
    await acknowledgeSecurityAlert(id);
    await loadSecurityData(false);
  }

  if (rolesPending) {
    return (
      <AppShell title="Security Center" wide>
        <LoadingList rows={4} />
      </AppShell>
    );
  }

  if (!isSignedIn) {
    return (
      <AppShell title="Security Center" wide>
        <EmptyState
          title="Sign in required"
          description="Sign in with an authorized administrator account to open the Security Center."
          action={
            <Button asChild size="sm">
              <Link to="/auth">Sign in</Link>
            </Button>
          }
        />
      </AppShell>
    );
  }

  if (!isSecurityAdmin) {
    return (
      <AppShell title="Security Center" wide>
        <EmptyState
          title="No access"
          description="The Security Center is available to super administrators only."
          action={
            <Button asChild size="sm" variant="outline">
              <Link to="/admin">Back to Administration</Link>
            </Button>
          }
        />
      </AppShell>
    );
  }

  return (
    <AppShell title="Security Center" wide>
      <div className="space-y-8" dir="rtl">
        <header className="space-y-3">
          <div className="flex items-center gap-3">
            <div className="rounded-2xl bg-primary/10 p-3">
              <ShieldCheck className="size-7 text-primary" />
            </div>

            <div>
              <p className="text-sm text-primary">لوحة الإدارة</p>
              <h1 className="text-2xl font-bold sm:text-3xl">مركز الصلاحيات والأمن</h1>
            </div>
          </div>

          <p className="max-w-3xl text-sm leading-7 text-muted-foreground">
            متابعة الأحداث الأمنية والتنبيهات وسجل العمليات الإدارية المسجلة في خدمة الحماية.
          </p>
        </header>

        <div className="rounded-2xl border bg-card p-4">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-1 size-5 shrink-0 text-primary" />
            <div>
              <p className="font-semibold">حالة مركز الأمن</p>
              <p className="mt-1 text-sm text-muted-foreground">
                يتم تحديث البيانات تلقائياً كل 30 ثانية أثناء فتح الصفحة.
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

        <SecurityOperationsPanel
          alerts={alerts}
          audit={audit}
          loading={loading}
          onAcknowledgeAlert={handleAcknowledgeAlert}
        />
      </div>
    </AppShell>
  );
}
