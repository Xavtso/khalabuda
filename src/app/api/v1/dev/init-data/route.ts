import { notFound } from "@/domain/errors";
import { signInitData } from "@/domain/session";
import { botToken } from "@/server/env";
import { route } from "@/server/http";

// Лише для `next dev` у звичайному браузері: підписує initData так, як це зробив би Telegram.
export const GET = route(async (ctx) => {
  if (process.env.NODE_ENV !== "development") throw notFound();
  const id = ctx.req.nextUrl.searchParams.get("id") ?? "1";
  const name = ctx.req.nextUrl.searchParams.get("name") ?? "Віталій";
  const initData = signInitData(
    {
      auth_date: String(Math.floor(ctx.now.getTime() / 1000)),
      user: JSON.stringify({ id: Number(id), first_name: name, language_code: "uk" }),
    },
    botToken(),
  );
  return { initData };
});
