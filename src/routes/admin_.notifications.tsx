import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { NotificationCenter } from "@/components/admin/notifications/NotificationCenter";

export const Route = createFileRoute("/admin_/notifications")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Notification Center — Administration" },
      { name: "description", content: "Manage notification campaigns and audiences." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: NotificationsRoute,
});

function NotificationsRoute() {
  return (
    <AppShell title="Notification Center" wide>
      <NotificationCenter />
    </AppShell>
  );
}
