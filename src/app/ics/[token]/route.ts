import type { NextRequest } from "next/server";
import { DomainError } from "@/domain/errors";
import { appleFeedText } from "@/domain/phone-calendars";
import { db } from "@/server/db";
import { appUrl } from "@/server/env";
import { reportError } from "@/server/report";

// Поза /api: календар телефона чекає текст ICS, а не JSON, і приходить без входу — сам токен і є дозвіл.
export async function GET(req: NextRequest, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  try {
    const text = await appleFeedText(db, new Date(), token);
    // Telegram відкриває лише https. Звідти браузер іде на webcal://, і телефон пропонує підписатися.
    if (req.nextUrl.searchParams.has("subscribe")) {
      const target = new URL(req.nextUrl.pathname, appUrl() || req.nextUrl.origin);
      return new Response(null, { status: 302, headers: { Location: target.toString().replace(/^https:/, "webcal:") } });
    }
    return new Response(text, {
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof DomainError) return new Response(null, { status: 404 });
    await reportError("ics", error);
    return new Response(null, { status: 500 });
  }
}
