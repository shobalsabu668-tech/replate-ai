// Connection settings for the embedded local PostgreSQL used in development.
// These are development-only credentials for a database bound to 127.0.0.1.
import os from "node:os";
import path from "node:path";

// Runtime data lives OUTSIDE the repository: dev servers (Turbopack) watch the
// whole monorepo, and a database writing inside it would trigger constant reloads.
export const LOCAL_DATA_ROOT = process.env.REPLATE_DATA_DIR ?? path.join(os.homedir(), ".replate-ai");

export const LOCAL_DB = {
  host: "127.0.0.1",
  port: Number(process.env.LOCAL_DB_PORT ?? 54322),
  user: "postgres",
  password: "postgres",
  database: "replate",
  dataDir: process.env.LOCAL_DB_DATA_DIR ?? path.join(LOCAL_DATA_ROOT, "postgres"),
};

export const LOCAL_DATABASE_URL = `postgres://${LOCAL_DB.user}:${LOCAL_DB.password}@${LOCAL_DB.host}:${LOCAL_DB.port}/${LOCAL_DB.database}`;

export function isLocalUrl(url) {
  try {
    const host = new URL(url).hostname;
    return host === "127.0.0.1" || host === "localhost" || host === "::1";
  } catch {
    return false;
  }
}
