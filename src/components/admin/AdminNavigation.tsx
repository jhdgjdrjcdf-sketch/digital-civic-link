
import {
  LayoutDashboard,
  ShieldCheck,
  LockKeyhole,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { ADMIN_GROUPS, type Section } from "@/lib/admin-sections";
import { cn } from "@/lib/utils";

export type AdminView = "overview" | "members" | string;

type Item = {
  id: string;
  label: string;
  sub: string;
  icon: LucideIcon;
};

export function AdminNavigation({
  sections,
  showMembers,
  showSecurity = false,
  active,
  onSelect,
}: {
  sections: Section[];
  showMembers: boolean;
  showSecurity?: boolean;
  active: AdminView;
  onSelect: (id: AdminView) => void;
}) {
  const accessItems: Item[] = [
    ...(showMembers
      ? [
          {
            id: "members",
            label: "الأعضاء والأدوار",
            sub: "Members & roles",
            icon: ShieldCheck,
          },
        ]
      : []),
    ...(showSecurity
      ? [
          {
            id: "security",
            label: "مركز الأمن",
            sub: "Security Center",
            icon: LockKeyhole,
          },
        ]
      : []),
  ];

  const groups: {
    id: string;
    label: string;
    sub: string;
    items: Item[];
  }[] = [
    {
      id: "home",
      label: "عام",
      sub: "General",
      items: [
        {
          id: "overview",
          label: "نظرة عامة",
          sub: "Overview",
          icon: LayoutDashboard,
        },
      ],
    },
    ...ADMIN_GROUPS.map((group) => ({
      ...group,
      items: sections.filter((section) => section.group === group.id),
    })).filter((group) => group.items.length > 0),
    ...(accessItems.length
      ? [
          {
            id: "access",
            label: "الصلاحيات والأمن",
            sub: "Access & Security",
            items: accessItems,
          },
        ]
      : []),
  ];

  const renderItem = (item: Item) => {
    const Icon = item.icon;
    const selected = item.id === active;

    const className = cn(
      "relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors",
      selected
        ? "bg-primary text-primary-foreground"
        : "text-foreground hover:bg-secondary",
    );

    const content = (
      <>
        {selected && (
          <span
            aria-hidden
            className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-accent"
          />
        )}

        <Icon className="size-4 shrink-0" />

        <span className="min-w-0">
          <span className="text-arabic block truncate text-sm font-semibold">
            {item.label}
          </span>
          <span
            className={cn(
              "block truncate text-[11px]",
              selected
                ? "text-primary-foreground/70"
                : "text-muted-foreground",
            )}
          >
            {item.sub}
          </span>
        </span>
      </>
    );

    if (item.id === "security") {
      return (
        <a
          key={item.id}
          href="/admin/security"
          aria-current={selected ? "page" : undefined}
          className={className}
        >
          {content}
        </a>
      );
    }

    return (
      <button
        key={item.id}
        type="button"
        aria-current={selected ? "page" : undefined}
        onClick={() => onSelect(item.id)}
        className={className}
      >
        {content}
      </button>
    );
  };

  return (
    <nav aria-label="Administration sections">
      <div className="-mx-5 overflow-x-auto px-5 pb-1 lg:hidden">
        <ul className="flex w-max items-center gap-1.5">
          {groups.map((group, index) => (
            <li key={group.id} className="flex items-center gap-1.5">
              {index > 0 && (
                <span
                  aria-hidden
                  className="mx-1 h-5 w-px bg-border"
                />
              )}

              {group.items.map((item) => {
                const Icon = item.icon;
                const selected = item.id === active;

                if (item.id === "security") {
                  return (
                    <li key={item.id}>
                      <a
                        href="/admin/security"
                        aria-current={selected ? "page" : undefined}
                        className={cn(
                          "text-arabic flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-semibold transition-colors",
                          selected
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-card text-foreground",
                        )}
                      >
                        <Icon className="size-3.5" />
                        {item.label}
                      </a>
                    </li>
                  );
                }

                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={selected ? "page" : undefined}
                    onClick={() => onSelect(item.id)}
                    className={cn(
                      "text-arabic flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-semibold transition-colors",
                      selected
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-foreground",
                    )}
                  >
                    <Icon className="size-3.5" />
                    {item.label}
                  </button>
                );
              })}
            </li>
          ))}
        </ul>
      </div>

      <div className="card-soft sticky top-28 hidden space-y-4 p-3 lg:block">
        {groups.map((group) => (
          <div key={group.id}>
            <p className="px-2 pb-1 text-[10px] font-semibold tracking-[0.18em] text-muted-foreground uppercase">
              <span className="text-arabic normal-case tracking-normal">
                {group.label}
              </span>{" "}
              · {group.sub}
            </p>

            <ul className="space-y-0.5">
              {group.items.map((item) => (
                <li key={item.id}>{renderItem(item)}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </nav>
  );
}
