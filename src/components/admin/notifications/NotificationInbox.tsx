import { useCallback, useEffect, useState } from "react";
import { Bell, CheckCheck, ExternalLink, LoaderCircle } from "lucide-react";

import { cncDb } from "@/lib/notification-center/client";
import { useSession } from "@/lib/auth";
import type { UserNotification } from "@/lib/notification-center/types";

/** Drop this component into the signed-in account area or AppShell. */
export function NotificationInbox() {
  const { data: session } = useSession();
  const userId = session?.user.id;
  const [items, setItems] = useState<UserNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    if (!userId) {
      setItems([]);
      setUnreadCount(0);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");
    const [listResult, countResult] = await Promise.all([
      cncDb
        .from("user_notifications")
        .select("id,campaign_id,user_id,title,body,category,event_class,action_url,created_at,read_at,archived_at")
        .eq("user_id", userId)
        .is("archived_at", null)
        .order("created_at", { ascending: false })
        .limit(30),
      cncDb
        .from("user_notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .is("archived_at", null)
        .is("read_at", null),
    ]);

    if (listResult.error || countResult.error) {
      setError("تعذر تحميل الإشعارات.");
      setItems([]);
      setUnreadCount(0);
    } else {
      setItems((listResult.data ?? []) as UserNotification[]);
      setUnreadCount(countResult.count ?? 0);
    }
    setLoading(false);
  }, [userId]);

  useEffect(() => { void refresh(); }, [refresh]);

  async function markRead(item: UserNotification): Promise<boolean> {
    if (!userId || item.read_at) return true;
    const now = new Date().toISOString();
    const { error: updateError } = await cncDb
      .from("user_notifications")
      .update({ read_at: now })
      .eq("id", item.id)
      .eq("user_id", userId)
      .is("read_at", null);

    if (updateError) {
      setError("تعذر تحديث حالة الإشعار. لم يتم فتح الرابط.");
      return false;
    }

    setItems((current) => current.map((row) => row.id === item.id ? { ...row, read_at: now } : row));
    setUnreadCount((current) => Math.max(0, current - 1));
    return true;
  }

  async function openNotification(item: UserNotification) {
    const markedRead = await markRead(item);
    if (!markedRead || !item.action_url) return;

    try {
      const target = new URL(item.action_url, window.location.origin);
      if (target.origin !== window.location.origin) {
        setError("تم حظر رابط إشعار خارج نطاق التطبيق.");
        return;
      }
      window.location.assign(`${target.pathname}${target.search}${target.hash}`);
    } catch {
      setError("تعذر فتح رابط الإشعار لأنه غير صالح.");
    }
  }

  async function markAllRead() {
    if (!userId || unreadCount === 0) return;
    setError("");
    const now = new Date().toISOString();
    const { error: updateError } = await cncDb
      .from("user_notifications")
      .update({ read_at: now })
      .eq("user_id", userId)
      .is("read_at", null)
      .is("archived_at", null);

    if (updateError) {
      setError("تعذر تحديد الإشعارات كمقروءة.");
      return;
    }

    setItems((current) => current.map((row) => row.read_at ? row : { ...row, read_at: now }));
    setUnreadCount(0);
  }

  if (!userId) return null;
  return (
    <section dir="rtl" className="rounded-2xl border bg-card p-4">
      <header className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2"><Bell className="size-5 text-primary" /><h2 className="font-bold">الإشعارات</h2><span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">{unreadCount.toLocaleString("ar-IQ")}</span></div>
        <button type="button" onClick={() => void markAllRead()} disabled={unreadCount === 0} className="inline-flex items-center gap-1 text-xs font-semibold text-primary disabled:opacity-40"><CheckCheck className="size-4" /> تحديد الكل كمقروء</button>
      </header>
      {error && <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>}
      {loading ? <div className="flex justify-center p-6"><LoaderCircle className="size-5 animate-spin" /></div> : items.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">لا توجد إشعارات جديدة.</p> : (
        <>
          <ul className="divide-y">
            {items.map((item) => (
              <li key={item.id} className={`py-3 ${item.read_at ? "opacity-70" : ""}`}>
                <button type="button" onClick={() => void openNotification(item)} className="w-full text-right">
                  <span className="flex items-start justify-between gap-3"><span className="font-semibold">{item.title}{item.event_class === "mandatory" && <span className="mr-2 rounded-md bg-destructive/10 px-1.5 py-0.5 text-[10px] text-destructive">أمني إلزامي</span>}</span>{!item.read_at && <span className="mt-1 size-2 shrink-0 rounded-full bg-primary" />}</span>
                  <span className="mt-1 block whitespace-pre-wrap text-sm leading-6 text-muted-foreground">{item.body}</span>
                  <span className="mt-2 flex items-center gap-1 text-[11px] text-muted-foreground">{new Date(item.created_at).toLocaleString("ar-IQ")}{item.action_url && <ExternalLink className="size-3" />}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-center text-xs text-muted-foreground">يعرض الصندوق أحدث 30 إشعاراً؛ عدد غير المقروء يشمل جميع الإشعارات غير المؤرشفة.</p>
        </>
      )}
    </section>
  );
}
