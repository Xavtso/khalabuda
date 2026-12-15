import type { NextRequest } from "next/server";
import { checkFileUrl, readStoredFile } from "@/server/files";

// Поза /api: тут не JSON, а картинка, і їй можна лежати в кеші браузера, доки живе посилання.
export async function GET(req: NextRequest, context: { params: Promise<{ name: string }> }) {
  const { name } = await context.params;
  const params = req.nextUrl.searchParams;
  const left = checkFileUrl(name, params.get("e") ?? "", params.get("s") ?? "", new Date());
  if (left === null) return new Response(null, { status: 404 });
  const body = await readStoredFile(name).catch(() => null);
  if (!body) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": `private, max-age=${left}, immutable`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
