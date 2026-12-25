// Rebuilds the database from a backup folder made by scripts/backup.ts.
// Usage: npm run restore -- <dir>     (uses DATABASE_URL)
// Replaces what is in the database, so it asks for --yes.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { query } from "../lib/db";
import { TABLES } from "./tables";

async function main() {
  const dir = process.argv[2];
  if (!dir || !process.argv.includes("--yes")) {
    console.error("Usage: npm run restore -- <backup-folder> --yes\nThis replaces everything in the database.");
    process.exit(1);
  }
  for (const table of [...TABLES].reverse()) await query(`delete from ${table}`);
  for (const table of TABLES) {
    const rows: Record<string, unknown>[] = JSON.parse(readFileSync(join(dir, `${table}.json`), "utf8"));
    for (const row of rows) {
      const cols = Object.keys(row);
      const vals = cols.map((c) => {
        const v = row[c];
        return v !== null && typeof v === "object" && !Array.isArray(v) ? JSON.stringify(v) : v;
      });
      await query(
        `insert into ${table} (${cols.join(",")}) values (${cols.map((_, i) => `$${i + 1}`).join(",")})`, vals);
    }
    console.log(`${table}: ${rows.length} rows restored`);
  }
  for (const table of ["review_events", "occurrences"]) {
    await query(`select setval(pg_get_serial_sequence('${table}', 'id'), coalesce((select max(id) from ${table}), 0) + 1, false)`);
  }
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
