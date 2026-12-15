// Тонка обгортка над Telegram.WebApp. Решта коду Telegram напряму не чіпає.
// Скрипт telegram-web-app.js підключає кореневий layout.

type ColorScheme = "light" | "dark";

interface WebApp {
  initData: string;
  initDataUnsafe: { start_param?: string; user?: { allows_write_to_pm?: boolean } };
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
  openTelegramLink(url: string): void;
  openLink(url: string): void;
  showConfirm(message: string, callback: (ok: boolean) => void): void;
  requestWriteAccess?(callback?: (allowed: boolean) => void): void;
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

/** Розгорнути на весь екран і не згортати вікно гортанням аркуша. */
export function start(): void {
  const app = webApp();
  if (!app) return;
  app.expand();
  if (app.isVersionAtLeast("7.7")) app.disableVerticalSwipes();
}

/** Прибрати екран запуску Telegram. Клич, коли перший екран уже з даними, інакше між ними блимне порожнеча. */
export function ready(): void {
  webApp()?.ready();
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

// Аркуш поверх вкладеного екрана: «Назад» закриває лише аркуш, а після нього кнопка знову веде з екрана.
const backStack: (() => void)[] = [];
const pressBack = () => backStack[backStack.length - 1]?.();

/**
 * Рідна кнопка «Назад» на вкладених екранах. Без неї «назад» на Android закриває застосунок.
 * Повертає функцію, що прибирає цей обробник; кнопка ховається, коли обробників не лишилось.
 */
export function showBackButton(onBack: () => void): () => void {
  const app = webApp();
  if (!app) return () => {};
  if (backStack.length === 0) app.BackButton.onClick(pressBack);
  backStack.push(onBack);
  app.BackButton.show();
  return () => {
    const at = backStack.lastIndexOf(onBack);
    if (at >= 0) backStack.splice(at, 1);
    if (backStack.length > 0) return;
    app.BackButton.offClick(pressBack);
    app.BackButton.hide();
  };
}

export function close(): void {
  webApp()?.close();
}

/**
 * Що прийшло в t.me/<бот>?startapp=<...>: у нас це токен запрошення.
 * У браузері під час розробки той самий параметр читаємо з адреси сторінки.
 */
export function startParam(): string {
  const app = webApp();
  if (app) return app.initDataUnsafe.start_param ?? "";
  return new URLSearchParams(window.location.search).get("startapp") ?? "";
}

/** Вікно Telegram «Поділитися» з готовим посиланням. Поза Telegram показуємо посилання, щоб його скопіювати. */
export function shareLink(link: string): void {
  const app = webApp();
  if (app) app.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(link)}`);
  else window.prompt("Посилання", link);
}

/** Сторінка магазину: у Telegram — у його браузері поверх застосунку, щоб не закривати халабуду. */
export function openLink(url: string): void {
  const app = webApp();
  if (app) app.openLink(url);
  else window.open(url, "_blank", "noopener,noreferrer");
}

/** Чат із ботом у самому Telegram. Поза Telegram — та сама адреса в новій вкладці. */
export function openBotChat(bot: string): void {
  const url = `https://t.me/${bot}`;
  const app = webApp();
  if (app) app.openTelegramLink(url);
  else window.open(url, "_blank", "noopener,noreferrer");
}

/** Рідне вікно «Так / Ні». */
export function confirm(message: string): Promise<boolean> {
  const app = webApp();
  if (!app || !app.isVersionAtLeast("6.2")) return Promise.resolve(window.confirm(message));
  return new Promise((resolve) => app.showConfirm(message, resolve));
}

/**
 * Бот пише лише тим, хто дозволив. Хто прийшов за посиланням-запрошенням і бота не запускав,
 * того питаємо один раз після входу (4.8).
 */
export function askWriteAccess(): void {
  const app = webApp();
  if (!app?.requestWriteAccess || app.initDataUnsafe.user?.allows_write_to_pm !== false) return;
  if (!app.isVersionAtLeast("6.9")) return;
  app.requestWriteAccess();
}
