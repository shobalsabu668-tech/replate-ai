#!/usr/bin/env node
// Embedded PostgreSQL for local development — no Docker required.
//
//   npm run db:start   start (initialising on first run) and keep running
//   npm run db:reset   drop + recreate the `replate` database on a running server, then migrate
//
// This is the local alternative to a hosted Supabase project. It runs a real
// PostgreSQL 17 server bound to 127.0.0.1 and stores data in ~/.replate-ai/postgres
// (outside the repository; override with REPLATE_DATA_DIR or LOCAL_DB_DATA_DIR).
import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";
import EmbeddedPostgres from "embedded-postgres";
import { LOCAL_DB, LOCAL_DATABASE_URL } from "./lib/local-db-config.mjs";
import { runMigrations } from "./lib/migrations.mjs";

const command = process.argv[2] ?? "start";

async function ensureDatabase() {
  const admin = postgres({ ...LOCAL_DB, database: "postgres", max: 1, onnotice: () => {} });
  try {
    const rows = await admin`select 1 from pg_database where datname = ${LOCAL_DB.database}`;
    if (rows.length === 0) {
      await admin.unsafe(`create database ${LOCAL_DB.database} encoding 'UTF8' template template0`);
      console.log(`[db] created database "${LOCAL_DB.database}"`);
    }
  } finally {
    await admin.end();
  }
}

async function migrate() {
  const sql = postgres(LOCAL_DATABASE_URL, { max: 1, onnotice: () => {} });
  try {
    const result = await runMigrations(sql, { allowShim: true, log: (m) => console.log(`[db] ${m}`) });
    console.log(`[db] migrations up to date (${result.applied} applied this run)`);
  } finally {
    await sql.end();
  }
}

async function start() {
  fs.mkdirSync(path.dirname(LOCAL_DB.dataDir), { recursive: true });
  const pg = new EmbeddedPostgres({
    databaseDir: LOCAL_DB.dataDir,
    user: LOCAL_DB.user,
    password: LOCAL_DB.password,
    port: LOCAL_DB.port,
    persistent: true,
    // Match Supabase: UTF-8 encoding with a neutral collation (Windows defaults to WIN1252).
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    onLog: () => {},
    onError: (message) => {
      const text = String(message ?? "").trim();
      if (text) console.error(`[db] ${text}`);
    },
  });

  if (!fs.existsSync(path.join(LOCAL_DB.dataDir, "PG_VERSION"))) {
    console.log("[db] initialising a new local PostgreSQL cluster…");
    await pg.initialise();
  }
  await pg.start();
  await ensureDatabase();
  await migrate();
  console.log(`[db] ready → ${LOCAL_DATABASE_URL}`);
  console.log("[db] press Ctrl+C to stop");

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    console.log("\n[db] stopping…");
    try {
      await pg.stop();
    } finally {
      process.exit(0);
    }
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  // Keep the process alive while the server runs.
  setInterval(() => {}, 1 << 30);
}

async function reset() {
  const admin = postgres({ ...LOCAL_DB, database: "postgres", max: 1, onnotice: () => {} });
  try {
    await admin.unsafe(`drop database if exists ${LOCAL_DB.database} with (force)`);
    await admin.unsafe(`create database ${LOCAL_DB.database} encoding 'UTF8' template template0`);
    // Roles are cluster-wide and survive a database drop.
    console.log(`[db] recreated database "${LOCAL_DB.database}"`);
  } catch (error) {
    console.error("[db] reset failed — is the local database running? (npm run db:start)");
    throw error;
  } finally {
    await admin.end();
  }
  await migrate();
}

const commands = { start, reset, migrate };
if (!commands[command]) {
  console.error(`Unknown command "${command}". Use: start | reset | migrate`);
  process.exit(1);
}
commands[command]().catch((error) => {
  console.error(error);
  process.exit(1);
});
