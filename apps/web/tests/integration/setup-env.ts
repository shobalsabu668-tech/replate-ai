import { inject } from "vitest";

// Configure the server environment before application modules are imported.
process.env.DATABASE_URL = inject("databaseUrl");
process.env.DATABASE_SSL = "disable";
process.env.DATABASE_POOL_MAX = "6";
process.env.AUTH_PROVIDER = "local";
process.env.LOCAL_AUTH_SECRET = "integration-test-secret-0123456789abcdef";
process.env.STORAGE_PROVIDER = "local";
process.env.ML_API_URL = "";
process.env.ANTHROPIC_API_KEY = "";
