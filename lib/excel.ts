// 엑셀 읽기/쓰기 (브라우저에서 실행. ExcelJS 는 용량이 커서 필요할 때만 불러온다)
// 이 파일은 경로 별칭(@/) 없이 작성 — node 로 직접 테스트할 수 있게

import type { Cell, Workbook } from "exceljs";

async function newWorkbook(): Promise<Workbook> {
  const ExcelJS = (await import("exceljs")).default;
  return new ExcelJS.Workbook();
}

function cellText(cell: Cell): string {
  const v = cell.value;
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if ("richText" in v) return v.richText.map((t) => t.text).join("").trim();
    if ("result" in v) return String(v.result ?? "").trim();
    if ("text" in v) return String(v.text).trim();
  }
  return String(v).trim();
}

function cellNumber(cell: Cell): number {
  const n = Number(cellText(cell).replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
}

// "20261214" / "2026-12-14" / "2026.12.14" → "2026-12-14"
function toIsoDate(text: string): string | null {
  const digits = text.replace(/\D/g, "");
  if (digits.length !== 8) return null;
  return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
}

const strip = (s: string) => s.replace(/\s+/g, "");

// ---------------- 품목별거래원장 ----------------
export type LedgerRow = {
  store_name: string;
  order_date: string | null; // YYYY-MM-DD
  quantity: number;
  amount: number;
};

export type ParsedLedger = {
  rows: LedgerRow[];
  product: string | null;
  orderDates: string[];
  totalQuantity: number;
};

// 전산의 '품목별거래원장' 엑셀: 2행 헤더의 주문거래처(K)/주문일자(N)/주문(Q)/합계금액(W)
export async function parseLedger(data: ArrayBuffer): Promise<ParsedLedger> {
  const wb = await newWorkbook();
  try {
    await wb.xlsx.load(data);
  } catch {
    throw new Error("엑셀 파일을 읽을 수 없습니다. .xlsx 형식인지 확인해 주세요.");
  }
  const ws = wb.worksheets[0];
  if (!ws) throw new Error("시트가 없습니다.");

  // 헤더 행 찾기 (기본: K/N/Q/W/B 열)
  let headerRow = 2;
  const col = { store: 11, date: 14, qty: 17, amount: 23, product: 2 };
  for (let r = 1; r <= Math.min(10, ws.rowCount); r++) {
    const row = ws.getRow(r);
    const headers: string[] = [];
    row.eachCell({ includeEmpty: true }, (cell, c) => (headers[c] = strip(cellText(cell))));
    const store = headers.indexOf("주문거래처");
    if (store < 0) continue;
    headerRow = r;
    col.store = store;
    const find = (name: string, fallback: number) => {
      const i = headers.indexOf(name);
      return i >= 0 ? i : fallback;
    };
    col.date = find("주문일자", col.date);
    col.qty = find("주문", col.qty); // '주문박스'/'주문낱개'가 아닌 정확히 '주문'
    col.amount = find("합계금액", col.amount); // 첫 번째 = 거래처주문 합계
    col.product = find("품명", col.product);
    break;
  }

  const rows: LedgerRow[] = [];
  let product: string | null = null;
  for (let r = headerRow + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const storeName = cellText(row.getCell(col.store));
    const first = cellText(row.getCell(1));
    if (!storeName || storeName.startsWith("<") || first.startsWith("<")) continue; // 소계/총계
    product ??= cellText(row.getCell(col.product)) || null;
    rows.push({
      store_name: storeName,
      order_date: toIsoDate(cellText(row.getCell(col.date))),
      quantity: Math.round(cellNumber(row.getCell(col.qty))),
      amount: Math.round(cellNumber(row.getCell(col.amount))),
    });
  }
  if (rows.length === 0) {
    throw new Error("원장에서 지점 데이터를 찾지 못했습니다. '품목별거래원장' 엑셀이 맞는지 확인해 주세요.");
  }

  return {
    rows,
    product,
    orderDates: [...new Set(rows.map((r) => r.order_date).filter((d): d is string => !!d))].sort(),
    totalQuantity: rows.reduce((sum, r) => sum + r.quantity, 0),
  };
}

// ---------------- 일괄환급등록 ----------------
export type ReturnExport = {
  itemName: string;
  returnDate: string; // YYYY-MM-DD
  unitPrice: number;
  reason: string;
  productCode: string;
  rows: { store_name: string; quantity: number }[];
};

// 양식 열: B 거래처명, I 반품요청일, J 품목코드, N 수량, O 단가, P 반품사유 (전산 양식의 실제 열 이름)
const RETURN_COLS = { store: 2, date: 9, code: 10, qty: 14, price: 15, reason: 16 };

export async function fillReturnTemplate(
  template: ArrayBuffer,
  data: ReturnExport,
): Promise<ArrayBuffer> {
  const wb = await newWorkbook();
  await wb.xlsx.load(template);
  const ws = wb.worksheets[0];
  const compactDate = data.returnDate.replaceAll("-", "");
  data.rows.forEach((r, i) => {
    const row = ws.getRow(i + 2);
    row.getCell(RETURN_COLS.store).value = r.store_name;
    row.getCell(RETURN_COLS.date).value = compactDate; // 텍스트 "20261215"
    row.getCell(RETURN_COLS.code).value = data.productCode; // 텍스트 "300694"
    row.getCell(RETURN_COLS.qty).value = r.quantity;
    row.getCell(RETURN_COLS.price).value = data.unitPrice;
    row.getCell(RETURN_COLS.reason).value = data.reason;
    row.commit();
  });
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

export const RETURN_TEMPLATE_URL = "/templates/return-upload-template.xlsx";

export function returnFileName(data: ReturnExport): string {
  const safeItem = data.itemName.replace(/[\\/:*?"<>|]/g, "_");
  // 같은 날 여러 번 받아도 겹치지 않도록 다운로드 시각(HHmm)을 붙인다
  const now = new Date();
  const hhmm =
    String(now.getHours()).padStart(2, "0") + String(now.getMinutes()).padStart(2, "0");
  return `일괄환급등록_${safeItem}_${data.returnDate.replaceAll("-", "")}-${hhmm}.xlsx`;
}

export async function downloadReturnExcel(data: ReturnExport) {
  const res = await fetch(RETURN_TEMPLATE_URL);
  if (!res.ok) throw new Error("환급 양식 파일을 불러오지 못했습니다.");
  const buffer = await fillReturnTemplate(await res.arrayBuffer(), data);
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = returnFileName(data);
  a.click();
  URL.revokeObjectURL(url);
}
