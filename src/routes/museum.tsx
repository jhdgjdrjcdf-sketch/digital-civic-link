import { createFileRoute } from "@tanstack/react-router";
import VirtualMuseum from "@/features/virtual-museum/VirtualMuseum";

export const Route = createFileRoute("/museum")({
  staticData: { sitemap: true },
  component: VirtualMuseum,
});