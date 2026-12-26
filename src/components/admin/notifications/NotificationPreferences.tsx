import { useCallback, useEffect, useState } from "react";
import { Bell, LoaderCircle } from "lucide-react";

import { useSession } from "@/lib/auth";
import { cncDb } from "@/lib/notification-center/client";
import {
  NOTIFICATION_CATEGORY_LABELS,
  type NotificationCategory,
} from "@/lib/notification-center/types";

const categories = Object.entries(NOTIFICATION_CATEGORY_LABELS) as [NotificationCategory, string][];

type PreferenceRow = {
  category: NotificationCategory;
  in_app_enabled: boolean;
  web_push_enabled: boolean;
};

/** Drop this component into the signed-in user's account/settings page. */
export function NotificationPreferences() {
  const { data: session } = useSession();
  const userId = session?.user.id;
  const [preferences, setPreferences] = useState<Record<string, PreferenceRow>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    if (!userId) {
      setLoading(false);
      return;
    }
    const { data, error: queryError } = await cncDb
      .from("notification_preferences")
      .select("category,in_app_enabled,web_push_enabled")
      .eq("user_id", userId);
    if (queryError) {
      setError("تعذر تحميل تفضيلات الإشعارات.");
    } else {
      const next: Record<string, PreferenceRow> = {};
      for (const row of (data ?? []) as PreferenceRow[]) next[row.category] = row;
      setPreferences(next);
    }
    setLoading(false);
  }, [userId]);

  useEffect(() => { void refresh(); }, [refresh]);

  async function changeCategory(category: NotificationCategory, enabled: boolean) {
    if (!userId) return;
    setSaving(category);
    setError("");
    const current = preferences[category];
    const next: PreferenceRow = {
      category,
      in_app_enabled: enabled,
      web_push_enabled: current?.web_push_enabled ?? true,
    };
    try {
      const { error: updateError } = await cncDb
        .from("notification_preferences")
        .upsert({ user_id: userId, ...next }, { onConflict: "user_id,category" });
      if (updateError) {
        setError("تعذر حفظ التفضيل. حاول مرة أخرى.");
      } else {
        setPreferences((value) => ({ ...value, [category]: next }));
      }
    } catch {
      setError("تعذر الاتصال لحفظ التفضيل. تحقق من الاتصال وحاول مجدداً.");
    } finally {
      setSaving(null);
    }
  }

  if (!userId) return null;
  return (
    <section dir="rtl" className="rounded-2xl border bg-card p-4 sm:p-6">
      <header className="mb-4 flex items-center gap-2">
        <Bell className="size-5 text-primary" />
        <h2 className="font-bold">تفضيلات الإشعارات</h2>
      </header>
      <p className="mb-4 text-sm leading-6 text-muted-foreground">اختر فئات الإشعارات الاختيارية التي تريد استقبالها داخل التطبيق. الإعداد الافتراضي مفعّل إذا لم تحفظ تفضيلاً خاصاً. تبقى التنبيهات الأمنية الإلزامية مصنّفة بشكل منفصل ولا تتأثر بإيقاف الفئة.</p>
      {error && <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>}
      {loading ? <div className="flex justify-center p-5"><LoaderCircle className="size-5 animate-spin" /></div> : (
        <ul className="divide-y">
          {categories.map(([category, label]) => {
            const enabled = preferences[category]?.in_app_enabled ?? true;
            return (
              <li key={category} className="flex items-center justify-between gap-4 py-3">
                <span className="text-sm font-medium">{label}</span>
                <label className="inline-flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={enabled}
                    disabled={saving !== null}
                    onChange={(event) => void changeCategory(category, event.target.checked)}
                    className="size-4 accent-primary"
                  />
                  <span>{enabled ? "مفعّل" : "متوقف"}</span>
                  {saving === category && <LoaderCircle className="size-4 animate-spin" />}
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
