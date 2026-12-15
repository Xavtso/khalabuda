import { createHash, randomBytes } from "node:crypto";

/** Випадковий токен для посилання чи сесії. У базу йде лише hashToken від нього. */
export function newToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
