// Домен кидає ці помилки, а HTTP-шар перекладає їх у статуси.
export type DomainErrorCode = "unauthorized" | "not_found" | "conflict" | "invalid";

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
