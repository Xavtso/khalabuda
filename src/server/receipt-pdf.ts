import { addReceipt, type AddResult } from "@/domain/receipts";
import type { Member } from "@/domain/members";
import { parseReceiptPdf } from "@/receipts/parse-atb";
import type { Db } from "./db";

// Чек із застосунку магазину важить десятки кілобайт; більше — точно не він.
export const RECEIPT_PDF_MAX_BYTES = 5 * 1024 * 1024;

const isPdf = (bytes: Uint8Array) => Buffer.from(bytes.subarray(0, 5)).toString("latin1") === "%PDF-";

/**
 * PDF-чек з вибору файлу чи з чату бота. Файл живе лише в памʼяті цього запиту:
 * на диск його не пишемо, тож після читання видаляти нічого.
 */
export async function readReceiptPdf(db: Db, now: Date, actor: Member, bytes: Uint8Array): Promise<AddResult> {
  if (bytes.length > RECEIPT_PDF_MAX_BYTES || !isPdf(bytes)) return { state: "unreadable" };
  // Битий чи чужий PDF — не помилка сервера, а «не вийшло прочитати».
  const parsed = await parseReceiptPdf(bytes).catch(() => null);
  if (!parsed) return { state: "unreadable" };
  return addReceipt(db, now, actor, parsed, "PDF");
}
