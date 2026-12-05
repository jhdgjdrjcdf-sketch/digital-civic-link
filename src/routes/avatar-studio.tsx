import { createFileRoute } from "@tanstack/react-router";
import { AvatarStudio } from "@/components/avatar/AvatarStudio";

export const Route = createFileRoute("/avatar-studio")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Avatar Studio — Digital Civic Link" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AvatarStudio,
});
