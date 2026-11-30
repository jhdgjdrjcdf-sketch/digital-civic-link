
import { supabase } from "@/integrations/supabase/client";

export type SecurityRisk = "low" | "medium" | "high" | "critical";

export type SecurityEvent = {
  id: string;
  event_type: string;
  risk_level: SecurityRisk;
  summary: string;
  acknowledged_at: string | null;
  created_at: string;
};

export type SecuritySummary = {
  total_24h: number;
  high_risk: number;
  critical_risk: number;
  unacknowledged: number;
};

export type SecurityAlert = {
  id: string;
  event_id: string;
  severity: "high" | "critical";
  title: string;
  message: string;
  acknowledged_at: string | null;
  created_at: string;
};

export type SecurityAuditRecord = {
  id: string;
  actor_id: string;
  action: string;
  target_id: string | null;
  created_at: string;
};

function getApiBaseUrl(): string {
  const value = import.meta.env["VITE_PRIVACY_SHIELD_URL"];

  if (!value || typeof value !== "string") {
    throw new Error(
      "لم يتم إعداد رابط خدمة الأمن VITE_PRIVACY_SHIELD_URL",
    );
  }

  return value.replace(/\/+$/, "");
}

async function securityFetch<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const { data, error } = await supabase.auth.getSession();

  if (error || !data.session?.access_token) {
    throw new Error("انتهت جلسة الدخول. سجّل الدخول مجدداً.");
  }

  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    ...init,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${data.session.access_token}`,
      ...init?.headers,
    },
  });

  if (!response.ok) {
    const message = await response.text().catch(() => "");

    throw new Error(
      message || `فشل الاتصال بخدمة الأمن (${response.status})`,
    );
  }

  return response.json() as Promise<T>;
}

export function getSecuritySummary() {
  return securityFetch<SecuritySummary>(
    "/api/v1/security/summary",
  );
}

export function getSecurityEvents() {
  return securityFetch<SecurityEvent[]>(
    "/api/v1/security/events?limit=50",
  );
}

export function acknowledgeSecurityEvent(id: string) {
  return securityFetch<{ success: boolean }>(
    `/api/v1/security/events/${encodeURIComponent(id)}/ack`,
    { method: "POST" },
  );
}

export function getSecurityAlerts() {
  return securityFetch<SecurityAlert[]>(
    "/api/v1/security/alerts?limit=100",
  );
}

export function getSecurityAudit() {
  return securityFetch<SecurityAuditRecord[]>(
    "/api/v1/security/audit?limit=100",
  );
}


export function acknowledgeSecurityAlert(id: string) {
  return securityFetch<{
    success: boolean;
    alert_id: string;
    acknowledged_at: string;
  }>(
    `/api/v1/security/alerts/${encodeURIComponent(id)}/ack`,
    { method: "POST" },
  );
}

