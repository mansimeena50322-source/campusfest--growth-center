import postgres from "postgres";
import { SCHEMA_SQL, SCHEMA_VERSION } from "./schema";
import { seedRaw, seedSimAndDefaults } from "./seed";

type Sql = ReturnType<typeof postgres>;

let _sql: Sql | null = null;
let _ready: Promise<void> | null = null;

/** Keep timestamps/dates as the exact wall-clock strings stored (IST), numerics as JS numbers. */
const passthrough = (x: unknown) => x;
const types = {
  ts: { to: 1114, from: [1114], serialize: passthrough, parse: (x: string) => x.slice(0, 19) },
  tstz: { to: 1184, from: [1184], serialize: passthrough, parse: (x: string) => x },
  date: { to: 1082, from: [1082], serialize: passthrough, parse: (x: string) => x },
  num: { to: 1700, from: [1700], serialize: (x: unknown) => String(x), parse: (x: string) => Number(x) },
  int8: { to: 20, from: [20], serialize: (x: unknown) => String(x), parse: (x: string) => Number(x) },
};

export function db(): Sql {
  if (_sql) return _sql;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Add your Supabase transaction-pooler connection string (see .env.example).");
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  _sql = postgres(url, {
    prepare: false, // required for Supabase's transaction pooler (port 6543)
    max: local ? 5 : 3,
    max_pipeline: 1, // Supavisor-safe
    idle_timeout: 20,
    connect_timeout: 15,
    query_timeout: 30,
    ssl: local || /sslmode=disable/.test(url) ? false : "require",
    onnotice: () => {},
    types,
  } as Parameters<typeof postgres>[1]);
  return _sql;
}

/** Creates tables/functions and loads the original dataset on first use. Idempotent and concurrency-safe. */
export function ensureReady(): Promise<void> {
  if (!_ready) {
    _ready = setup().catch((e) => {
      _ready = null;
      throw e;
    });
  }
  return _ready;
}

async function setup() {
  const sql = db();
  const [m] = await sql`select to_regclass('public.meta')::text as t`;
  if (m.t) {
    const rows = await sql`select key, value from meta where key in ('schema_version','seeded')`;
    const kv = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    if (kv.schema_version === SCHEMA_VERSION && kv.seeded === "yes") return;
  }
  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(424242)`;
    await tx.unsafe(SCHEMA_SQL);
    const [r] = await tx`select count(*)::int as n from raw_interactions`;
    if (r.n === 0) await seedRaw(tx);
    await seedSimAndDefaults(tx, { onlyIfEmpty: true });
    await tx`insert into meta (key, value) values ('schema_version', ${SCHEMA_VERSION})
             on conflict (key) do update set value = excluded.value`;
    await tx`insert into meta (key, value) values ('seeded', 'yes') on conflict (key) do update set value = 'yes'`;
  });
}

/** Reset every app_* table to the seeded defaults. raw_* (original dataset) is never touched. */
export async function resetToOriginal(): Promise<void> {
  await ensureReady();
  const sql = db();
  await sql.begin(async (tx) => {
    await tx`truncate app_brands, app_opportunities, app_opp_history, app_payment_events, app_initiatives,
                      app_tasks, app_budget_moves, app_pending_actions restart identity`;
    await seedSimAndDefaults(tx, { onlyIfEmpty: false });
    await tx`insert into app_change_log (actor, action, detail) values ('user', 'reset_to_original', ${tx.json({ note: "app_* tables cleared and defaults re-seeded; raw_* untouched" })})`;
  });
}

export async function logChange(actor: string, action: string, detail: unknown) {
  const sql = db();
  await sql`insert into app_change_log (actor, action, detail) values (${actor}, ${action}, ${sql.json(detail as never)})`;
}
