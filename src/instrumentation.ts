import type { Instrumentation } from "next";

// Помилки рендеру й маршрутів, які не пройшли через route() у src/server/http.ts.
export const onRequestError: Instrumentation.onRequestError = async (error, request) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { reportError } = await import("@/server/report");
  // Лише метод і шлях: тіла й заголовки можуть містити тексти людей і токени.
  await reportError(`app ${request.method} ${request.path.split("?")[0]}`, error);
};
