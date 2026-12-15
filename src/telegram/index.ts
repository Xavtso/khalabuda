// Тонка обгортка над Telegram.WebApp. Решта коду Telegram напряму не чіпає.
// Скрипт telegram-web-app.js підключає кореневий layout.

type ColorScheme = "light" | "dark";

interface WebApp {
  initData: string;
  colorScheme: ColorScheme;
  version: string;
  isVersionAtLeast(version: string): boolean;
  ready(): void;
  expand(): void;
  close(): void;
  disableVerticalSwipes(): void;
  setHeaderColor(color: string): void;
  setBackgroundColor(color: string): void;
  setBottomBarColor(color: string): void;
  onEvent(event: "themeChanged", handler: () => void): void;
  offEvent(event: "themeChanged", handler: () => void): void;
  BackButton: { show(): void; hide(): void; onClick(handler: () => void): void; offClick(handler: () => void): void };
}

function webApp(): WebApp | null {
  if (typeof window === "undefined") return null;
  const app = (window as unknown as { Telegram?: { WebApp?: WebApp } }).Telegram?.WebApp;
  // Скрипт створює WebApp і поза Telegram, тож справжність видно лише з initData.
  return app?.initData ? app : null;
}

export function isInTelegram(): boolean {
  return webApp() !== null;
}

export function initData(): string {
  return webApp()?.initData ?? "";
}

/** Тема Telegram; поза ним — тема системи, щоб у браузері під час розробки було так само. */
export function colorScheme(): ColorScheme {
  const app = webApp();
  if (app) return app.colorScheme;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function onColorSchemeChange(handler: () => void): () => void {
  const app = webApp();
  if (app) {
    app.onEvent("themeChanged", handler);
    return () => app.offEvent("themeChanged", handler);
  }
  const query = window.matchMedia("(prefers-color-scheme: dark)");
  query.addEventListener("change", handler);
  return () => query.removeEventListener("change", handler);
}

/** Готовність: показати застосунок, розгорнути на весь екран і не згортати вікно гортанням аркуша. */
export function start(): void {
  const app = webApp();
  if (!app) return;
  app.ready();
  app.expand();
  if (app.isVersionAtLeast("7.7")) app.disableVerticalSwipes();
}

/** Фарбує шапку, фон і нижню смугу Telegram під тему застосунку. */
export function paintChrome(colors: { header: string; background: string; bottomBar: string }): void {
  const app = webApp();
  if (!app) return;
  if (app.isVersionAtLeast("6.1")) {
    app.setHeaderColor(colors.header);
    app.setBackgroundColor(colors.background);
  }
  if (app.isVersionAtLeast("7.10")) app.setBottomBarColor(colors.bottomBar);
}

/**
 * Рідна кнопка «Назад» на вкладених екранах. Без неї «назад» на Android закриває застосунок.
 * Повертає функцію, що ховає кнопку.
 */
export function showBackButton(onBack: () => void): () => void {
  const app = webApp();
  if (!app) return () => {};
  app.BackButton.onClick(onBack);
  app.BackButton.show();
  return () => {
    app.BackButton.offClick(onBack);
    app.BackButton.hide();
  };
}

export function close(): void {
  webApp()?.close();
}
