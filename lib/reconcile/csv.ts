export type CsvRow = {
  utr: string;
  date: string;
  amount: string;
  narration: string;
  source: string;
  payer_name: string;
};

export function parseCsv(text: string): CsvRow[] {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];
  const headers = splitCsvLine(lines[0]).map((header) => header.trim().toLowerCase());
  return lines.slice(1).map((line) => {
    const cells = splitCsvLine(line);
    const record: Record<string, string> = {};
    headers.forEach((header, index) => {
      record[header] = (cells[index] ?? "").trim();
    });
    return {
      utr: record.utr ?? "",
      date: record.date ?? "",
      amount: record.amount ?? "",
      narration: record.narration ?? "",
      source: record.source ?? "",
      payer_name: record.payer_name ?? record.payer ?? "",
    };
  });
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      if (quoted && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === "," && !quoted) {
      cells.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  cells.push(current);
  return cells;
}

export function paymentsToCsv(
  rows: Array<{
    utr: string;
    date: string;
    amount: number;
    narration: string;
    source: string;
    payerName: string;
  }>,
): string {
  const header = "utr,date,amount,narration,source,payer_name";
  const body = rows.map((row) =>
    [row.utr, row.date, String(row.amount), csvEscape(row.narration), row.source, csvEscape(row.payerName)].join(","),
  );
  return [header, ...body].join("\n");
}

function csvEscape(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replaceAll('"', '""')}"`;
  return value;
}
