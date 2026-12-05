import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const schema = z.object({
  bucket: z.enum(["office-images", "academy-media"]),
  path: z.string().min(1).max(300),
});

/**
 * Signs a short-lived link for an image that is shown publicly (office photos,
 * candidate portraits, published course covers). Files stay private in storage;
 * only paths referenced by visible records can be signed.
 */
export const getPublicMediaUrl = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => schema.parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let allowed = false;
    if (data.bucket === "office-images") {
      const [o, c] = await Promise.all([
        supabaseAdmin.from("offices").select("id").eq("image_url", data.path).eq("is_active", true).limit(1),
        supabaseAdmin.from("office_candidates").select("id").eq("portrait_url", data.path).eq("is_visible", true).limit(1),
      ]);
      allowed = Boolean(o.data?.length || c.data?.length);
    } else {
      const r = await supabaseAdmin.from("courses").select("id").eq("cover_url", data.path).eq("status", "published").limit(1);
      allowed = Boolean(r.data?.length);
    }
    if (!allowed) return { url: null as string | null };
    const { data: signed, error } = await supabaseAdmin.storage.from(data.bucket).createSignedUrl(data.path, 60 * 60);
    if (error) {
      console.error("Signing media failed", error.message);
      return { url: null as string | null };
    }
    return { url: signed.signedUrl as string | null };
  });
