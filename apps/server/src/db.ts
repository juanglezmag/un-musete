import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
const published = (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
const cache = globalThis as unknown as { musDbPool?: pg.Pool; musDbLocal?: Promise<PGlite> };
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

export type SqlQuery = <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>;

export async function sql<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  if (databaseUrl !== "") {
    cache.musDbPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    return (await cache.musDbPool.query(text, params)).rows as T[];
  }
  const building =
    process.env.npm_lifecycle_event === "build" || process.env.NEXT_PHASE === "phase-production-build";
  if (published && !building) {
    throw new Error("DATABASE_URL is not set: declare the database in cursor-app.json and publish again");
  }
  return (await (await localDb()).query<T>(text, params)).rows;
}

export async function withTransaction<T>(fn: (query: SqlQuery) => Promise<T>): Promise<T> {
  if (databaseUrl !== "") {
    cache.musDbPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    const client = await cache.musDbPool.connect();
    const query: SqlQuery = async (text, params = []) => (await client.query(text, params)).rows;
    try {
      await client.query("begin");
      const result = await fn(query);
      await client.query("commit");
      return result;
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }
  }

  const db = await localDb();
  return db.transaction(async (tx) => {
    const query: SqlQuery = async <T,>(text: string, params: unknown[] = []) =>
      (await tx.query<T>(text, params)).rows;
    return fn(query);
  });
}

async function localDb(): Promise<PGlite> {
  cache.musDbLocal ??= startLocal().catch((error: unknown) => {
    cache.musDbLocal = undefined;
    throw error;
  });
  return cache.musDbLocal;
}

async function startLocal(): Promise<PGlite> {
  const dataDir =
    process.env.NODE_ENV === "production" || process.env.VITEST ? undefined : path.join(repoRoot, ".pglite");
  const db = new PGlite(dataDir);
  try {
    await db.exec("create table if not exists schema_migrations (name text primary key)");
    const done = new Set(
      (await db.query<{ name: string }>("select name from schema_migrations")).rows.map((row) => row.name),
    );
    const migrationsDir = path.join(repoRoot, "migrations");
    const files = (await readdir(migrationsDir).catch(() => [])).filter((file) => file.endsWith(".sql")).sort();
    for (const file of files.filter((name) => !done.has(name))) {
      const migration = await readFile(path.join(migrationsDir, file), "utf8");
      await db.transaction(async (tx) => {
        await tx.exec(migration);
        await tx.query("insert into schema_migrations (name) values ($1)", [file]);
      });
    }
    return db;
  } catch (error) {
    await db.close().catch(() => undefined);
    throw error;
  }
}
