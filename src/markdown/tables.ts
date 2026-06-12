/**
 * GFM tables cannot express rowspan/colspan or nested tables; such tables
 * are downgraded to plain-text lines instead of emitting a broken table.
 */
export function isComplexTable(table: Element): boolean {
  if (table.querySelector('table')) return true;
  for (const cell of Array.from(table.querySelectorAll('td, th'))) {
    const rowspan = parseInt(cell.getAttribute('rowspan') ?? '1', 10);
    const colspan = parseInt(cell.getAttribute('colspan') ?? '1', 10);
    if (rowspan > 1 || colspan > 1) return true;
  }
  return false;
}

/** Fallback rendering: one line per row, cells joined with em dashes. */
export function tableToPlainText(table: Element): string {
  const lines: string[] = [];
  for (const row of Array.from(table.querySelectorAll('tr'))) {
    const cells = Array.from(row.querySelectorAll('td, th'))
      .map((c) => (c.textContent ?? '').replace(/\s+/g, ' ').trim())
      .filter((t) => t.length > 0);
    if (cells.length > 0) lines.push(cells.join(' — '));
  }
  return lines.join('\n');
}
