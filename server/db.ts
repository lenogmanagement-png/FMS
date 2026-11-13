import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema";
import pg from "pg";
export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
export const orm = drizzle(pool, { schema });
export const query = async (sql: string, params: any[] = []) =>
  (await pool.query(sql, params)).rows;
export async function transaction<T>(
  fn: (db: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const value = await fn(db);
    await db.query("COMMIT");
    return value;
  } catch (e) {
    await db.query("ROLLBACK");
    throw e;
  } finally {
    db.release();
  }
}
