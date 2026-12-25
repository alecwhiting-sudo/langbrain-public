// Writes every table to <dir>/<table>.json and <dir>/<table>.csv.
// Usage: npm run backup -- <dir>     (uses DATABASE_URL)
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { query } from "../lib/db";
import { TABLES } from "./tables";

const cell = (v: unknown): string => {
  if (v === null || v === undefined) return "";
  const s = v instanceof Date ? v.toISOString() : typeof v === "object" ? JSON.stringify(v) : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

async function main() {
  const dir = process.argv[2] ?? "backups";
  mkdirSync(dir, { recursive: true });
  for (const table of TABLES) {
    const rows = await query<Record<string, unknown>>(`select * from ${table} order by 1`);
    writeFileSync(join(dir, `${table}.json`), JSON.stringify(rows, null, 1) + "\n");
    const cols = rows.length ? Object.keys(rows[0]) : [];
    // The leading BOM makes Excel read Japanese text correctly.
    const csv = [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\n");
    writeFileSync(join(dir, `${table}.csv`), "\uFEFF" + csv + "\n");
    console.log(`${table}: ${rows.length} rows`);
  }
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
