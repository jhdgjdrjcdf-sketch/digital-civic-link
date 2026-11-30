
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const allowedSections = [
  "membership",
  "academy",
  "news",
  "offices",
  "polls",
  "admin_panel",
];

const allowedActions = [
  "login_failed",
  "permission_changed",
  "record_created",
  "record_updated",
  "record_deleted",
  "privileged_action",
];

const allowedRoles = [
  "super_admin",
  "content_admin",
  "news_editor",
  "event_manager",
  "moderator",
  "transparency_manager",
  "academy_manager",
];

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return response({ error: "Method not allowed" }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const privacyShieldUrl = Deno.env.get("PRIVACY_SHIELD_URL");
  const integrationKey = Deno.env.get("SECURITY_INTEGRATION_KEY");

  if (
    !supabaseUrl ||
    !anonKey ||
    !serviceRoleKey ||
    !privacyShieldUrl ||
    !integrationKey
  ) {
    return response({ error: "Server configuration is incomplete" }, 503);
  }

  const authorization = req.headers.get("Authorization");

  if (!authorization?.startsWith("Bearer ")) {
    return response({ error: "Authentication required" }, 401);
  }

  // Validate the caller's access token with Supabase Auth.
  const userClient = createClient(supabaseUrl, anonKey, {
    global: {
      headers: { Authorization: authorization },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const { data: userData, error: userError } =
    await userClient.auth.getUser();

  if (userError || !userData.user) {
    return response({ error: "Invalid session" }, 401);
  }

  // Check the caller's role using a server-only service key.
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const { data: roleRows, error: roleError } = await adminClient
    .from("user_roles")
    .select("role")
    .eq("user_id", userData.user.id);

  if (roleError) {
    return response({ error: "Could not verify permissions" }, 500);
  }

  const hasAllowedRole = (roleRows ?? []).some((row) =>
    allowedRoles.includes(row.role)
  );

  if (!hasAllowedRole) {
    return response({ error: "Insufficient permissions" }, 403);
  }

  let body: {
    section?: string;
    action?: string;
    summary?: string;
  };

  try {
    body = await req.json();
  } catch {
    return response({ error: "Invalid JSON" }, 400);
  }

  if (
    !body.section ||
    !allowedSections.includes(body.section) ||
    !body.action ||
    !allowedActions.includes(body.action) ||
    typeof body.summary !== "string"
  ) {
    return response({ error: "Invalid event data" }, 400);
  }

  const summary = body.summary.trim();

  if (
    summary.length < 1 ||
    summary.length > 160 ||
    /[\u0000-\u001F\u007F]/.test(summary)
  ) {
    return response({ error: "Invalid summary" }, 400);
  }

  try {
    const upstream = await fetch(
      `${privacyShieldUrl.replace(/\/+$/, "")}/api/v1/security/integration/events`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-dcl-integration-key": integrationKey,
        },
        body: JSON.stringify({
          section: body.section,
          action: body.action,
          summary,
          actor_id: userData.user.id,
        }),
        signal: AbortSignal.timeout(8000),
      },
    );

    if (!upstream.ok) {
      return response(
        { error: "Privacy Shield rejected the event" },
        upstream.status,
      );
    }

    return response({ success: true });
  } catch {
    return response({ error: "Privacy Shield is unavailable" }, 502);
  }
});
