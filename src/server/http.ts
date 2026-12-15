import { NextResponse, type NextRequest } from "next/server";
import type { z } from "zod";
import { DomainError, type DomainErrorCode } from "@/domain/errors";
import { findMembership } from "@/domain/members";
import { authenticate } from "@/domain/session";
import { db } from "./db";
import { reportError } from "./report";

const STATUS: Record<DomainErrorCode, number> = { unauthorized: 401, forbidden: 403, not_found: 404, conflict: 409, invalid: 400 };

export interface Ctx<P> {
  req: NextRequest;
  params: P;
  now: Date;
}

/** Обгортка маршруту: перекладає помилки домену в статуси, решту шле адміністраторові як 500. */
export function route<P = Record<string, never>>(handler: (ctx: Ctx<P>) => Promise<unknown>) {
  return async (req: NextRequest, context: { params: Promise<P> }) => {
    try {
      const data = await handler({ req, params: await context.params, now: new Date() });
      return NextResponse.json(data ?? null, { headers: { "Cache-Control": "private, no-store" } });
    } catch (error) {
      if (error instanceof DomainError) {
        return NextResponse.json({ error: error.code }, { status: STATUS[error.code] });
      }
      await reportError(`${req.method} ${req.nextUrl.pathname}`, error);
      return NextResponse.json({ error: "server" }, { status: 500 });
    }
  };
}

export async function readBody<S extends z.ZodType>(req: NextRequest, schema: S): Promise<z.infer<S>> {
  const raw: unknown = await req.json().catch(() => undefined);
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new DomainError("invalid");
  return parsed.data;
}

/** Людина з токена в заголовку Authorization: Bearer. */
export function requireUser(ctx: Ctx<unknown>) {
  const header = ctx.req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  return authenticate(db, ctx.now, token);
}

/** Кожен маршрут із даними халабуди проходить тут. Чуже й неіснуюче: однакова 404. */
export async function requireMember(ctx: Ctx<unknown>, spaceId: string) {
  const user = await requireUser(ctx);
  const member = await findMembership(db, user.id, spaceId);
  return { user, member };
}
