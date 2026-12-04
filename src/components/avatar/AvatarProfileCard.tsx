import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Avatar3DViewer } from "./Avatar3DViewer";
import { DEFAULT_AVATAR, type AvatarConfig } from "./avatar-types";

export function AvatarProfileCard() {
  const [config, setConfig] = useState<AvatarConfig>(DEFAULT_AVATAR);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) { if (active) setLoading(false); return; }
      const { data } = await supabase.from("avatar_profiles" as any).select("avatar_config").eq("user_id", auth.user.id).maybeSingle();
      if (active && data) {
        const row = data as { avatar_config?: Partial<AvatarConfig> };
        setConfig({ ...DEFAULT_AVATAR, ...(row.avatar_config ?? {}) });
      }
      if (active) setLoading(false);
    }
    void load();
    return () => { active = false; };
  }, []);

  return (
    <section className="card-soft space-y-3 p-4" dir="rtl">
      <div className="flex items-center justify-between gap-3">
        <div><h2 className="font-semibold">شخصيتي الافتراضية</h2><p className="text-xs text-muted-foreground">هويتك الرقمية في DCL</p></div>
        <Link to="/avatar-studio" className="text-sm font-medium text-primary">تخصيص الشخصية</Link>
      </div>
      <div className="overflow-hidden rounded-xl">
        {loading ? <div className="grid h-48 place-items-center text-sm text-muted-foreground">جارٍ تحميل الشخصية...</div> : <Avatar3DViewer config={config} compact />}
      </div>
    </section>
  );
}
