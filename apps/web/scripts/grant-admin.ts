/**
 * Grant or revoke platform-administrator status for an existing account.
 * Requires a privileged DATABASE_URL — there is deliberately no in-app route
 * that can create administrators.
 *
 *   npm run admin:grant -- someone@example.org
 *   npm run admin:grant -- someone@example.org --revoke
 */
import { getSql, withSystem } from "@/lib/db";

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  const revoke = process.argv.includes("--revoke");
  if (!email || !email.includes("@")) {
    console.error("Usage: npm run admin:grant -- <email> [--revoke]");
    process.exitCode = 1;
    return;
  }
  const updated = await withSystem((tx) => tx<{ id: string }[]>`
    update public.profiles set is_platform_admin = ${!revoke} where lower(email) = ${email} returning id`);
  if (updated.length === 0) {
    console.error(`No account found for ${email}. The user must sign up first.`);
    process.exitCode = 1;
    return;
  }
  console.log(`${revoke ? "Revoked" : "Granted"} platform administrator access for ${email}.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => getSql().end({ timeout: 5 }));
