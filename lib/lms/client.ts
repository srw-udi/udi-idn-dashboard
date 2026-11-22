// lib/lms/client.ts — read-only access to the Launchpad (Action AI LMS) database.
//
//   LMS_READONLY_DATABASE_URL should log in as a role that only has SELECT
//   (scripts/lms-readonly-role.sql). Every query also runs inside a READ ONLY
//   transaction, so a write fails here even if the role were wrong.
import { Pool } from "pg";

const g = globalThis as unknown as { lmsPool?: Pool; lmsUrl?: string };

// The pool follows the variable: `next dev` reloads .env.local without a
// restart, and a pool kept from the old URL would keep using the old login.
function pool(): Pool {
  const url = process.env.LMS_READONLY_DATABASE_URL;
  if (!url) throw new Error("LMS_READONLY_DATABASE_URL is not set");
  if (!g.lmsPool || g.lmsUrl !== url) {
    void g.lmsPool?.end().catch(() => {});
    g.lmsPool = new Pool({ connectionString: url, max: 2, ssl: { rejectUnauthorized: false } });
    g.lmsUrl = url;
  }
  return g.lmsPool;
}

export async function readOnly<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  const c = await pool().connect();
  try {
    await c.query("BEGIN TRANSACTION READ ONLY");
    await c.query("SET LOCAL statement_timeout = '120s'");
    const r = await c.query(sql, params);
    await c.query("ROLLBACK");
    return r.rows as T[];
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

export async function closeLms() {
  await g.lmsPool?.end();
  g.lmsPool = undefined;
  g.lmsUrl = undefined;
}
