#!/usr/bin/env node
// Apply database migrations.
//
//   npm run db:migrate                          → local embedded database
//   DATABASE_URL=postgres://… npm run db:migrate → any Supabase Postgres (use the
//                                                  *direct* or session-pooler URL)
//
// Against Supabase you may equally use the Supabase CLI (`supabase db push`);
// both record applied versions in supabase_migrations.schema_migrations.
import postgres from "postgres";
import { runMigrations } from "./lib/migrations.mjs";
import { LOCAL_DATABASE_URL, isLocalUrl } from "./lib/local-db-config.mjs";

const url = process.env.MIGRATE_DATABASE_URL ?? process.env.DATABASE_URL ?? LOCAL_DATABASE_URL;
const local = isLocalUrl(url);
const sql = postgres(url, {
  max: 1,
  prepare: false,
  ssl: local ? false : "require",
  onnotice: () => {},
});

try {
  console.log(`Migrating ${local ? "local embedded database" : new URL(url).hostname}…`);
  const result = await runMigrations(sql, { allowShim: local, log: console.log });
  console.log(`Done. ${result.applied} migration(s) applied${result.usedShim ? " (local Supabase shim in use)" : ""}.`);
} catch (error) {
  console.error("Migration failed:", error.message);
  if (error.detail) console.error(error.detail);
  process.exitCode = 1;
} finally {
  await sql.end();
}
