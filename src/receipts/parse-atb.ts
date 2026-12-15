// Розбір PDF-чека АТБ із застосунку. Текст у файлі справжній, тому OCR не потрібен.
// npm i unpdf
import { extractTextItems, getDocumentProxy } from "unpdf";

export interface ReceiptLine {
  index: number;
  rawName: string; // як надруковано
  suggestedName: string; // "Цукерки 210 г Ferrero" -> "Цукерки"
  barcode: string | null;
  quantity: number;
  total: number; // у копійках, уже зі знижкою
  inPantry: boolean; // лише підказка, вирішує людина
}

export interface ParsedReceipt {
  sellerId: string | null;
  fiscalKey: string | null; // захист від повторного внесення
  purchasedAt: string | null; // місцевий час магазину
  total: number | null;
  totalMatches: boolean; // false = чек прочитано не повністю
  lines: ReceiptLine[];
}

interface OpenLine {
  index: number;
  name: string[];
  barcode: string | null;
  quantity: number;
}

const PRICE = /^(.*?)\s*(\d+\.\d{2}) [А-ЯA-Z]$/;
const BARCODE = /^Штрих код (\d{8,14})$/;
const QUANTITY = /^(\d+(?:\.\d+)?) [XХ] (\d+\.\d{2})$/;
const DISCOUNT = /^ЗНИЖКА\s+-(\d+\.\d{2})/;
const NOT_PANTRY = /пакет|для (котів|собак|прання|посуду|миття)|гігієн|серветк|шампун|порошок/i;
const SHORT_FORMS: Record<string, string> = { "Мак.вир.": "Макарони", "Томати тепличні": "Помідори" };

const toCents = (value: string) => Math.round(Number(value) * 100);

// У назвах трапляються латинські літери серед кириличних і навпаки.
// Без цього "Ковбаса" з двох чеків може стати двома різними продуктами.
const LAT = "aceiopxyABCEHIKMOPTXY";
const CYR = "асеіорхуАВСЕНІКМОРТХУ";
export function fixMixedLetters(text: string): string {
  return text.replace(/[\p{L}']+/gu, (word) => {
    const letters = [...word];
    // Рахуємо лише літери, які не мають двійника в іншій абетці.
    const cyrOnly = letters.filter((c) => /\p{Script=Cyrillic}/u.test(c) && !CYR.includes(c)).length;
    const latOnly = letters.filter((c) => /\p{Script=Latin}/u.test(c) && !LAT.includes(c)).length;
    if (cyrOnly === latOnly) return word;
    const [from, to] = cyrOnly > latOnly ? [LAT, CYR] : [CYR, LAT];
    return letters.map((c) => (from.includes(c) ? to[from.indexOf(c)] : c)).join("");
  });
}

export function suggestName(rawName: string): string {
  const base = rawName.split(/\s+\d/)[0].trim();
  return SHORT_FORMS[base] ?? base;
}

export function parseReceiptText(rows: string[]): ParsedReceipt {
  const lines: ReceiptLine[] = [];
  const text = rows.join("\n");
  let open = null as OpenLine | null;
  let pendingBarcode = null as string | null;

  for (const source of rows) {
    if (/^Ідент\. Еквайра|^БЕЗГОТІВКОВА|^ГОТІВКА|^Сума/.test(source)) break;
    let row = source;

    const nextIndex = lines.length + 1;
    const numbered = row.match(/^(\d+) (.+)$/);
    if (numbered && Number(numbered[1]) === nextIndex) {
      // На межі сторінок той самий рядок друкується двічі: починаємо позицію заново.
      const barcode = open?.barcode ?? pendingBarcode;
      open = { index: nextIndex, name: [], barcode, quantity: 1 };
      pendingBarcode = null;
      row = numbered[2];
    }

    const barcode = row.match(BARCODE);
    if (barcode) {
      if (open) open.barcode = barcode[1];
      else pendingBarcode = barcode[1];
      continue;
    }
    const discount = row.match(DISCOUNT);
    if (discount && lines.length) {
      lines[lines.length - 1].total -= toCents(discount[1]);
      continue;
    }
    if (!open || /^УКТЗЕД|^ЦІНА КГ\/ШТ/.test(row)) continue;

    const quantity = row.match(QUANTITY);
    if (quantity) {
      open.quantity = Number(quantity[1]);
      continue;
    }
    const price = row.match(PRICE);
    open.name.push(price ? price[1] : row);
    if (!price) continue;

    const rawName = fixMixedLetters(open.name.join(" ").trim());
    lines.push({
      index: open.index,
      rawName,
      suggestedName: suggestName(rawName),
      barcode: open.barcode,
      quantity: open.quantity,
      total: toCents(price[2]),
      inPantry: !NOT_PANTRY.test(rawName),
    });
    open = null;
  }

  const total = text.match(/^(\d+\.\d{2}) ГРН$/m);
  const date = text.match(/Дата (\d{2})\.(\d{2})\.(\d{4}) (\d{2}:\d{2}:\d{2})/);
  const register = text.match(/ФН (\d{10})/);
  // Саме цей номер (без нулів) стоїть у QR-коді як id, тож фото й PDF дадуть однаковий ключ.
  const number = text.match(/Чек № 0*(\d+)/);
  const sum = lines.reduce((acc, line) => acc + line.total, 0);
  return {
    sellerId: text.match(/ПН (\d+)/)?.[1] ?? null,
    fiscalKey: register && number ? `${register[1]}/${number[1]}` : null,
    purchasedAt: date ? `${date[3]}-${date[2]}-${date[1]}T${date[4]}` : null,
    total: total ? toCents(total[1]) : null,
    totalMatches: total !== null && toCents(total[1]) === sum,
    lines,
  };
}

export async function parseReceiptPdf(data: Uint8Array): Promise<ParsedReceipt> {
  const pdf = await getDocumentProxy(data);
  const { items } = await extractTextItems(pdf);
  const rows: string[] = [];
  for (const page of items) {
    // Збираємо рядки за висотою: номер, назва й ціна лежать окремими шматками.
    const groups: { y: number; parts: { x: number; width: number; str: string }[] }[] = [];
    for (const item of page) {
      if (!item.str.trim()) continue;
      const group = groups.find((g) => Math.abs(g.y - item.y) < 3);
      if (group) group.parts.push(item);
      else groups.push({ y: item.y, parts: [item] });
    }
    groups.sort((a, b) => b.y - a.y);
    for (const g of groups) {
      // Слово зі змішаними абетками PDF ріже на шматки, тож пробіл ставимо лише там, де є проміжок.
      let row = "";
      let end = -Infinity;
      for (const part of g.parts.sort((a, b) => a.x - b.x)) {
        if (row && part.x - end > 1) row += " ";
        row += part.str;
        end = part.x + part.width;
      }
      rows.push(row.replace(/\s+/g, " ").trim());
    }
  }
  return parseReceiptText(rows);
}
