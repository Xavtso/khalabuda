"use client";

import { useEffect } from "react";
import * as telegram from "@/telegram";

function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** Ставить тему з Telegram на <html> і фарбує під неї шапку, фон і нижню смугу Telegram. */
export function useTelegramTheme(): void {
  useEffect(() => {
    const apply = () => {
      document.documentElement.dataset.theme = telegram.colorScheme();
      const ground = token("--ground");
      telegram.paintChrome({ header: ground, background: ground, bottomBar: ground });
    };
    apply();
    telegram.start();
    return telegram.onColorSchemeChange(apply);
  }, []);
}
