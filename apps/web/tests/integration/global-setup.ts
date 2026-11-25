import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import postgres from "postgres";
import type { TestProject } from "vitest/node";
import { runMigrations } from "../../../../scripts/lib/migrations.mjs";

/**
 * Boots a throw-away PostgreSQL 17 instance (embedded, no Docker), applies the
 * local Supabase shim plus every migration, and shares the URL with tests.
 * Set TEST_DATABASE_URL to run against an existing database instead.
 */
export default async function setup(project: TestProject) {
  if (process.env.TEST_DATABASE_URL) {
    project.provide("databaseUrl", process.env.TEST_DATABASE_URL);
    return;
  }
  const port = 54400 + Math.floor(Math.random() * 400);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "replate-test-pg-"));
  const pg = new EmbeddedPostgres({
    databaseDir: dir,
    user: "postgres",
    password: "postgres",
    port,
    persistent: false,
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    onLog: () => {},
    onError: () => {},
  });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase("replate_test");
  const url = `postgres://postgres:postgres@127.0.0.1:${port}/replate_test`;
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await runMigrations(sql, { allowShim: true });
  } finally {
    await sql.end();
  }
  project.provide("databaseUrl", url);

  return async () => {
    await pg.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  };
}

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}
