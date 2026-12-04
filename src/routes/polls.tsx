import { createFileRoute } from "@tanstack/react-router";

import { AppShell } from "@/components/AppShell";
import { PollsList } from "@/components/PollsList";

export const Route = createFileRoute("/polls")({
  staticData: { sitemap: true },
  head: () => ({
    meta: [
      { title: "Polls — تجمع الفاو زاخو" },
      { name: "description", content: "Vote in open consultations and see the results." },
      { property: "og:title", content: "Polls — تجمع الفاو زاخو" },
      { property: "og:description", content: "Vote in open consultations and see the results." },
      { property: "og:url", content: "https://digital-civic-link.lovable.app/polls" },
    ],
    links: [{ rel: "canonical", href: "https://digital-civic-link.lovable.app/polls" }],
  }),
  component: () => (
    <AppShell title="Polls" subtitle="Public consultations and votes from تجمع الفاو زاخو. Cast your vote on open polls and follow the results.">
      <PollsList />
    </AppShell>
  ),
});
