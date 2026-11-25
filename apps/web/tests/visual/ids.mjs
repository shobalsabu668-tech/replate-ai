// Prints IDs of representative seeded demo records (for visual capture runs).
import postgres from "postgres";

const sql = postgres(process.env.DATABASE_URL ?? "postgres://postgres:postgres@127.0.0.1:54322/replate", { max: 1, onnotice: () => {} });
const one = async (q) => (await q)[0]?.id ?? null;
const out = {
  bizOpen: await one(sql`select l.id from food_listings l join organizations o on o.id = l.organization_id where o.name = 'Demo Campus Dining Hall' and l.status = 'available' order by l.created_at desc limit 1`),
  bizReserved: await one(sql`select l.id from food_listings l join organizations o on o.id = l.organization_id where o.name = 'Demo Campus Dining Hall' and l.status = 'reserved' limit 1`),
  donation: await one(sql`select d.id from donations d join organizations o on o.id = d.recipient_organization_id where o.name = 'Demo Community Kitchen' and d.status = 'pickup_scheduled' limit 1`),
  recipientListing: await one(sql`select l.id from food_listings l join organizations o on o.id = l.organization_id where o.name = 'Demo Corner Bakery' and l.status = 'available' limit 1`),
  pendingOrg: await one(sql`select id from organizations where status = 'pending' and is_demo limit 1`),
};
console.log(JSON.stringify(out));
await sql.end();
