"use client";

import { useEffect } from "react";
import * as telegram from "@/telegram";

export type ThemePreference = "TELEGRAM" | "LIGHT" | "DARK";

let preference: ThemePreference = "TELEGRAM";
// Темні екрани запрошення й першого запуску фарбують шапку Telegram у свій колір.
let tint: string | null = null;

function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function apply() {
  const scheme = preference === "LIGHT" ? "light" : preference === "DARK" ? "dark" : telegram.colorScheme();
  document.documentElement.dataset.theme = scheme;
  const ground = token("--ground");
  telegram.paintChrome({ header: tint ? token(tint) : ground, background: ground, bottomBar: ground });
}

/** Готовність Telegram і стеження за його темою. Один раз на весь застосунок. */
export function useTelegramTheme(): void {
  useEffect(() => {
    apply();
    telegram.start();
    return telegram.onColorSchemeChange(apply);
  }, []);
}

/** Вигляд, який людина вибрала в «Налаштуваннях». «Як у Telegram» іде за темою Telegram. */
export function useThemePreference(value: ThemePreference | undefined): void {
  useEffect(() => {
    if (!value) return;
    preference = value;
    apply();
  }, [value]);
}

/** Шапка Telegram кольору токена, доки екран відкритий. */
export function useChromeTint(name: string): void {
  useEffect(() => {
    tint = name;
    apply();
    return () => {
      tint = null;
      apply();
    };
  }, [name]);
}
