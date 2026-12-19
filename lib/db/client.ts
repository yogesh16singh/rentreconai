import fs from "fs";
import path from "path";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "@/lib/db/schema";
import { migrate } from "@/lib/db/migrate";
import { resetAndSeed, seed } from "@/lib/db/seed";

export type AppDb = {
  sqlite: Database.Database;
  db: BetterSQLite3Database<typeof schema>;
};

const globalStore = globalThis as unknown as { rentrecon?: AppDb };

export function openDatabase(filename: string): AppDb {
  const sqlite = new Database(filename);
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");
  if (filename !== ":memory:") {
    sqlite.pragma("journal_mode = WAL");
  }
  migrate(sqlite);
  const db = drizzle(sqlite, { schema });
  return { sqlite, db };
}

function databasePath(): string {
  if (process.env.VERCEL) return path.join("/tmp", "rentrecon.db");
  return path.join(process.cwd(), "data", "rentrecon.db");
}

export function getApp(): AppDb {
  if (!globalStore.rentrecon) {
    const file = databasePath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const app = openDatabase(file);
    const count = app.sqlite.prepare("SELECT count(*) AS n FROM tenants").get() as { n: number };
    if (count.n === 0) seed(app);
    globalStore.rentrecon = app;
  }
  return globalStore.rentrecon;
}

export function resetApp(): AppDb {
  const app = getApp();
  resetAndSeed(app);
  return app;
}
