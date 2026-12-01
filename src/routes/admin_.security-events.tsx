
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  ShieldCheck,
  RefreshCw,
  AlertTriangle,
  Clock,
  Filter,
  ArrowRight,
} from "lucide-react";

import { AppShell } from "@/components/AppShell";
import { EmptyState, LoadingList } from "@/components/States";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useRoles } from "@/lib/auth";

type SecurityEvent = {
  id: string;
  section: string;
  action: string;
  risk_level: string;
  summary: string;
  created_at: string;
};

const SECTIONS = [
  { value: "all", label: "جميع الأقسام" },
  { value: "membership", label: "العضوية" },
  { value: "academy", label: "الأكاديمية" },
  { value: "news", label: "الأخبار" },
  { value: "offices", label: "المكاتب" },
  { value: "polls", label: "الاستطلاعات" },
  { value: "admin_panel", label: "لوحة الإدارة" },
];

const RISKS = [
  { value: "all", label: "جميع المستويات" },
  { value: "low", label: "منخفض" },
  { value: "medium", label: "متوسط" },
  { value: "high", label: "مرتفع" },
  { value: "critical", label: "حرج" },
];

const RISK_STYLES: Record<string, string> = {
  low: "bg-muted text-muted-foreground",
  medium: "bg-yellow-100 text-yellow-800",
  high: "bg-orange-100 text-orange-800",
  critical: "bg-red-100 text-red-800",
};

const RISK_LABELS: Record<string, string> = {
  low: "منخفض",
  medium: "متوسط",
  high: "مرتفع",
  critical: "حرج",
};

const SECTION_LABELS: Record<string, string> = {
  membership: "العضوية",
  academy: "الأكاديمية",
  news: "الأخبار",
  offices: "المكاتب",
  polls: "الاستطلاعات",
  admin_panel: "لوحة الإدارة",
};

export const Route = createFileRoute("/admin_/security-events")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Security Integration — Digital Civic Link" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SecurityIntegrationPage,
});

function SecurityIntegrationPage() {
  const { isPending: rolesPending, isSignedIn, isSuperAdmin } = useRoles();

  const [section, setSection] = useState("all");
  const [risk, setRisk] = useState("all");

  const eventsQuery = useQuery({
    queryKey: ["security-integration-events", section, risk],
    enabled: isSignedIn && isSuperAdmin,
    refetchInterval: 30_000,
    queryFn: async (): Promise<SecurityEvent[]> => {
      const apiBase = import.meta.env["VITE_PRIVACY_SHIELD_URL"];

      if (!apiBase) {
        throw new Error("Privacy Shield API URL is not configured.");
      }

      const { data, error } = await supabase.auth.getSession();

      if (error || !data.session?.access_token) {
        throw new Error("يجب تسجيل الدخول مجدداً.");
      }

      const params = new URLSearchParams();

      if (section !== "all") params.set("section", section);
      if (risk !== "all") params.set("risk_level", risk);

      params.set("limit", "100");

      const response = await fetch(
        `${apiBase.replace(/\/+$/, "")}/api/v1/security/integration/events?${params}`,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${data.session.access_token}`,
            Accept: "application/json",
          },
        },
      );

      if (!response.ok) {
        if (response.status === 401) {
          throw new Error("انتهت جلسة الدخول أو أن رمز المصادقة غير صالح.");
        }

        if (response.status === 403) {
          throw new Error("لا تملك صلاحية عرض أحداث مركز الأمن.");
        }

        throw new Error(`تعذر تحميل الأحداث: ${response.status}`);
      }

      return response.json() as Promise<SecurityEvent[]>;
    },
  });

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
          title="تسجيل الدخول مطلوب"
          description="سجّل الدخول بحساب إداري للوصول إلى مركز الأمن."
          action={
            <Button asChild>
              <Link to="/auth">تسجيل الدخول</Link>
            </Button>
          }
        />
      </AppShell>
    );
  }

  if (!isSuperAdmin) {
    return (
      <AppShell title="Security Center" wide>
        <EmptyState
          title="غير مصرح"
          description="هذه الصفحة مخصصة لمسؤولي النظام المخولين."
        />
      </AppShell>
    );
  }

  const events = eventsQuery.data ?? [];

  const counts = {
    total: events.length,
    high: events.filter(
      (event) =>
        event.risk_level === "high" ||
        event.risk_level === "critical",
    ).length,
    critical: events.filter(
      (event) => event.risk_level === "critical",
    ).length,
  };

  return (
    <AppShell title="Security Integration" wide>
      <div className="space-y-6">

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="size-6 text-primary" />
              <h1 className="text-xl font-bold">
                مركز التكامل الأمني
              </h1>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              مراقبة الأحداث الأمنية القادمة من أقسام المنصة.
            </p>
          </div>

          <Button
            variant="outline"
            onClick={() => eventsQuery.refetch()}
            disabled={eventsQuery.isFetching}
          >
            <RefreshCw
              className={`me-2 size-4 ${
                eventsQuery.isFetching ? "animate-spin" : ""
              }`}
            />
            تحديث
          </Button>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Metric
            title="الأحداث المعروضة"
            value={counts.total}
            icon={<ShieldCheck className="size-5" />}
          />
          <Metric
            title="أحداث مرتفعة الخطورة"
            value={counts.high}
            icon={<AlertTriangle className="size-5" />}
          />
          <Metric
            title="أحداث حرجة"
            value={counts.critical}
            icon={<AlertTriangle className="size-5" />}
          />
        </div>

        <section className="card-soft space-y-4 p-4">
          <div className="flex items-center gap-2">
            <Filter className="size-4" />
            <h2 className="font-semibold">تصفية الأحداث</h2>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1.5 text-sm">
              <span>القسم</span>
              <select
                value={section}
                onChange={(event) => setSection(event.target.value)}
                className="h-11 w-full rounded-lg border border-input bg-background px-3"
              >
                {SECTIONS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5 text-sm">
              <span>مستوى الخطورة</span>
              <select
                value={risk}
                onChange={(event) => setRisk(event.target.value)}
                className="h-11 w-full rounded-lg border border-input bg-background px-3"
              >
                {RISKS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </section>

        {eventsQuery.isPending ? (
          <LoadingList rows={5} />
        ) : eventsQuery.isError ? (
          <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-5">
            <div className="flex items-center gap-2 font-semibold text-destructive">
              <AlertTriangle className="size-5" />
              تعذر تحميل الأحداث
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              {eventsQuery.error.message}
            </p>
            <Button
              className="mt-4"
              variant="outline"
              onClick={() => eventsQuery.refetch()}
            >
              إعادة المحاولة
            </Button>
          </div>
        ) : events.length === 0 ? (
          <div className="card-soft p-8 text-center">
            <ShieldCheck className="mx-auto size-9 text-muted-foreground" />
            <h3 className="mt-3 font-semibold">
              لا توجد أحداث مطابقة
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              ستظهر الأحداث هنا عندما تصل من الأقسام المتصلة.
            </p>
          </div>
        ) : (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-bold">سجل أحداث الأقسام</h2>
              <span className="text-xs text-muted-foreground">
                تحديث تلقائي كل 30 ثانية
              </span>
            </div>

            <div className="space-y-3">
              {events.map((event) => (
                <article
                  key={event.id}
                  className="card-soft space-y-3 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-full bg-secondary px-3 py-1 text-xs font-semibold">
                      {SECTION_LABELS[event.section] ?? event.section}
                    </span>

                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${
                        RISK_STYLES[event.risk_level] ??
                        "bg-muted text-muted-foreground"
                      }`}
                    >
                      {RISK_LABELS[event.risk_level] ??
                        event.risk_level}
                    </span>
                  </div>

                  <div>
                    <p className="font-semibold">
                      {event.summary}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      نوع العملية: {event.action}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Clock className="size-3.5" />
                    <time dateTime={event.created_at}>
                      {new Date(event.created_at).toLocaleString("ar-IQ")}
                    </time>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        <div className="flex justify-start">
          <Button asChild variant="ghost">
            <Link to="/admin">
              <ArrowRight className="me-2 size-4" />
              العودة إلى لوحة الإدارة
            </Link>
          </Button>
        </div>
      </div>
    </AppShell>
  );
}

function Metric({
  title,
  value,
  icon,
}: {
  title: string;
  value: number;
  icon: React.ReactNode;
}) {
  return (
    <div className="card-soft flex items-center gap-3 p-4">
      <div className="flex size-10 items-center justify-center rounded-lg bg-secondary text-primary">
        {icon}
      </div>
      <div>
        <p className="text-2xl font-bold tabular-nums">{value}</p>
        <p className="text-xs text-muted-foreground">{title}</p>
      </div>
    </div>
  );
}
