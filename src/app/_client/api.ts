"use client";

import * as telegram from "@/telegram";

// Токен лише в памʼяті: у Telegram Web застосунок живе в iframe, де сторонні кукі блокують.
let token: string | null = null;
let starting: Promise<void> | null = null;

export class SessionError extends Error {
  constructor(readonly reason: "outside" | "expired") {
    super(reason);
  }
}

export class ApiError extends Error {
  constructor(readonly status: number) {
    super(`api ${status}`);
  }
}

/** Сервер недосяжний. navigator.onLine цього не бачить, коли Wi-Fi є, а інтернету немає. */
export class NetworkError extends Error {
  constructor() {
    super("network");
  }
}

async function request(input: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(input, init);
  } catch {
    throw new NetworkError();
  }
}

async function obtainInitData(): Promise<string> {
  const fromTelegram = telegram.initData();
  if (fromTelegram) return fromTelegram;
  // У звичайному браузері під час розробки initData підписує сервер.
  if (process.env.NODE_ENV === "development") {
    // ?as=2&name=Оля в адресі: друга людина в сусідній вкладці, щоб пройти запрошення без двох телефонів.
    const page = new URLSearchParams(window.location.search);
    const who = new URLSearchParams({ id: page.get("as") ?? "1", name: page.get("name") ?? "Віталій" });
    const res = await request(`/api/v1/dev/init-data?${who}`);
    if (res.ok) return ((await res.json()) as { initData: string }).initData;
  }
  throw new SessionError("outside");
}

async function login(): Promise<void> {
  const initData = await obtainInitData();
  const res = await request("/api/v1/session", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ initData }),
  });
  // initData старший за добу: вікно відкрите давно, лише перезапуск дасть свіжий.
  if (res.status === 401) throw new SessionError("expired");
  if (!res.ok) throw new ApiError(res.status);
  token = ((await res.json()) as { token: string }).token;
}

export function ensureSession(): Promise<void> {
  if (token) return Promise.resolve();
  starting ??= login().finally(() => {
    starting = null;
  });
  return starting;
}

/** Запит до /api/v1 від імені людини. Сесія скінчилась: один раз входимо знову. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  await ensureSession();
  const send = () =>
    request(`/api/v1${path}`, {
      ...init,
      headers: { ...init.headers, authorization: `Bearer ${token}`, ...(typeof init.body === "string" ? { "content-type": "application/json" } : {}) },
    });
  let res = await send();
  if (res.status === 401) {
    token = null;
    await ensureSession();
    res = await send();
    if (res.status === 401) throw new SessionError("expired");
  }
  if (!res.ok) throw new ApiError(res.status);
  return (await res.json()) as T;
}
