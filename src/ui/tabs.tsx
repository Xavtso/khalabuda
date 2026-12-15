"use client";

import { Basket, CalendarBlank, CookingPot, Gift, Tent } from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentType } from "react";

export type TabKey = "home" | "calendar" | "kitchen" | "shopping" | "wishes";

const TABS: { key: TabKey; href: string; label: string; Icon: ComponentType<{ size?: number; weight?: "regular" | "fill" }> }[] = [
  { key: "home", href: "/", label: "Дім", Icon: Tent },
  { key: "calendar", href: "/calendar", label: "Календар", Icon: CalendarBlank },
  { key: "kitchen", href: "/kitchen", label: "Кухня", Icon: CookingPot },
  { key: "shopping", href: "/shopping", label: "Покупки", Icon: Basket },
  { key: "wishes", href: "/wishes", label: "Вішліст", Icon: Gift },
];

// Розділи вже зроблених етапів. Кожен етап додає сюди свою вкладку.
const BUILT: TabKey[] = ["home", "calendar", "kitchen", "shopping", "wishes"];

/**
 * Нижні вкладки. Показуємо лише розділи вже зроблених етапів; поки розділ один, вкладок немає зовсім.
 * Над ними прозорий перехід у колір екрана, щоб список не різався об край.
 */
export function TabBar({ visible = BUILT }: { visible?: TabKey[] }) {
  const pathname = usePathname();
  const tabs = TABS.filter((tab) => visible.includes(tab.key));
  if (tabs.length < 2) return null;

  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-[5] h-[110px]"
        style={{ background: "linear-gradient(transparent, var(--ground) 62%)" }}
      />
      <nav
        aria-label="Розділи"
        className="fixed inset-x-4 z-[6] box-border flex h-[60px] rounded-[30px] bg-bar p-1 shadow-[0_6px_24px_color-mix(in_srgb,var(--shade)_16%,transparent)]"
        style={{ bottom: "calc(22px + var(--inset-bottom))" }}
      >
        {tabs.map(({ key, href, label, Icon }) => {
          const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <Link
              key={key}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`flex h-[52px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-[26px] text-[11px] leading-[13px] no-underline ${
                active ? "bg-tabsel font-[650] text-ink" : "bg-transparent font-medium text-muted"
              }`}
            >
              <Icon size={24} weight={active ? "fill" : "regular"} />
              {label}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
