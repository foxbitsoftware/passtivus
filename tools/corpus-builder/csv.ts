/** Parses CSV (RFC 4180): quoted fields, doubled quotes, and line breaks inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const endField = () => {
    row.push(field);
    field = "";
  };
  const endRow = () => {
    endField();
    rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i] as string;
    if (quoted) {
      if (char !== '"') field += char;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (char === '"' && field === "") quoted = true;
    else if (char === ",") endField();
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      endRow();
    } else field += char;
  }
  if (field !== "" || row.length > 0) endRow();
  return rows;
}

/** Parses CSV into one object per row, and refuses missing columns and uneven rows. */
export function parseTable<const Column extends string>(
  text: string,
  columns: readonly Column[],
): Record<Column, string>[] {
  const [header = [], ...rows] = parseCsv(text);
  const at = columns.map((column) => {
    const index = header.indexOf(column);
    if (index === -1) throw new Error(`The table has no ${column} column`);
    return index;
  });
  return rows.map((row, i) => {
    if (row.length !== header.length) {
      throw new Error(`Row ${i} has ${row.length} fields instead of ${header.length}`);
    }
    return Object.fromEntries(columns.map((column, c) => [column, row[at[c] as number]])) as Record<
      Column,
      string
    >;
  });
}
