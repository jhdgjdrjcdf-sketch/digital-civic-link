
import { supabase } from "@/integrations/supabase/client";

export type SecuritySection =
  | "membership"
  | "academy"
  | "news"
  | "offices"
  | "polls"
  | "admin_panel";

export type SecurityAction =
  | "login_failed"
  | "permission_changed"
  | "record_created"
  | "record_updated"
  | "record_deleted"
  | "privileged_action";

type SecurityEventInput = {
  section: SecuritySection;
  action: SecurityAction;
  summary: string;
};

/**
 * Sends an application event to the protected Supabase Edge Function.
 * Call only after the related operation succeeds.
 * Never include passwords, tokens, national IDs, or private user data.
 */
export async function logSecurityEvent(
  event: SecurityEventInput,
): Promise<void> {
  const { error } = await supabase.functions.invoke("security-event", {
    body: event,
  });

  if (error) {
    // Logging failure must not silently change the result
    // of the original business operation.
    console.error("[Security Event] Delivery failed:", error.message);
  }
}
