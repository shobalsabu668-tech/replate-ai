// Shared migration runner used by `npm run db:migrate` and the integration
// test harness. Applies supabase/migrations/*.sql in filename order and records
// them in supabase_migrations.schema_migrations (the same table the Supabase CLI
// uses, so `supabase db push` recognises already-applied migrations).
//
// The local Supabase compatibility shim (supabase/local/*.sql) is applied only
// when the target database has no `auth` schema — i.e. never on Supabase.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const repoRoot = path.resolve(here, "..", "..");
const migrationsDir = path.join(repoRoot, "supabase", "migrations");
const shimDir = path.join(repoRoot, "supabase", "local");

function sqlFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => ({ name: f, version: f.split("_")[0], file: path.join(dir, f) }));
}

/**
 * @param {import('postgres').Sql} sql
 * @param {{ allowShim?: boolean, log?: (msg: string) => void }} [options]
 */
export async function runMigrations(sql, options = {}) {
  const log = options.log ?? (() => {});
  const [{ has_auth: hasAuth }] = await sql`
    select exists (select 1 from information_schema.schemata where schema_name = 'auth') as has_auth`;

  if (!hasAuth) {
    if (!options.allowShim) {
      throw new Error(
        "Target database has no `auth` schema. This does not look like a Supabase database, and the " +
          "local compatibility shim is only applied to the embedded development database.",
      );
    }
    for (const shim of sqlFiles(shimDir)) {
      log(`  shim   ${shim.name}`);
      await sql.unsafe(fs.readFileSync(shim.file, "utf8"));
    }
  }

  await sql.unsafe(`
    create schema if not exists supabase_migrations;
    create table if not exists supabase_migrations.schema_migrations (
      version text primary key,
      statements text[],
      name text
    );
  `);

  const applied = new Set(
    (await sql`select version from supabase_migrations.schema_migrations`).map((r) => r.version),
  );

  let count = 0;
  for (const migration of sqlFiles(migrationsDir)) {
    if (applied.has(migration.version)) continue;
    const body = fs.readFileSync(migration.file, "utf8");
    log(`  apply  ${migration.name}`);
    await sql.begin(async (tx) => {
      await tx.unsafe(body);
      await tx`
        insert into supabase_migrations.schema_migrations (version, name, statements)
        values (${migration.version}, ${migration.name.replace(/\.sql$/, "")}, ${[]})`;
    });
    count += 1;
  }
  return { applied: count, usedShim: !hasAuth };
}
