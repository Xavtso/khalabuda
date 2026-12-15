import { Prisma } from "@/generated/prisma/client";

// Домен кидає ці помилки, а HTTP-шар перекладає їх у статуси.
export type DomainErrorCode = "unauthorized" | "forbidden" | "not_found" | "conflict" | "invalid";

export class DomainError extends Error {
  constructor(
    readonly code: DomainErrorCode,
    message: string = code,
  ) {
    super(message);
    this.name = "DomainError";
  }
}

export const unauthorized = () => new DomainError("unauthorized");
// Чуже і неіснуюче мусять виглядати однаково, тож тексту не додаємо.
export const notFound = () => new DomainError("not_found");
export const forbidden = () => new DomainError("forbidden");
export const conflict = () => new DomainError("conflict");
export const invalid = () => new DomainError("invalid");

/** Порушено унікальність: зайнята клітинка, той самий запис удруге. */
export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}
