import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { CncDatabase } from "@/lib/notification-center/types";

/**
 * Narrow, schema-aware view of the CNC tables and RPCs. The main generated
 * Supabase types are maintained by the host repository; this local schema
 * avoids `any` until those generated types are refreshed after migrations.
 */
export const cncDb = supabase as unknown as SupabaseClient<CncDatabase>;
