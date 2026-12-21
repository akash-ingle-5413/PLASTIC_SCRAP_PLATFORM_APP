import express, { NextFunction, Request, Response } from 'express';
import type { RowDataPacket } from 'mysql2';
import { db } from './db';

type Deps = {
  requireUser: (req: Request, res: Response, next: NextFunction) => unknown;
};

// One row per (user, product). "Product" = the polymer / product name the admin
// adds in the Rates page (rate_items.polymer).
let tableReady: Promise<void> | null = null;
function ensureTable(): Promise<void> {
  if (!tableReady) {
    tableReady = db
      .query(
        `CREATE TABLE IF NOT EXISTS user_product_prefs (
           user_id INT NOT NULL,
           product VARCHAR(100) NOT NULL,
           PRIMARY KEY (user_id, product)
         )`
      )
      .then(() => undefined)
      .catch((err) => {
        tableReady = null;
        throw err;
      });
  }
  return tableReady;
}

// The list the user can choose from: every active product the admin has added
export async function listProductOptions(): Promise<string[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT DISTINCT TRIM(polymer) AS name
     FROM rate_items
     WHERE active = 1 AND polymer IS NOT NULL AND TRIM(polymer) NOT IN ('', '-')
     ORDER BY name`
  );
  return rows.map((r) => String(r.name));
}

// The user's saved choice. Products the admin has since removed are ignored,
// so a user never ends up with an empty screen because of a deleted product.
// An empty result means "show everything".
export async function getUserPrefs(userId: number): Promise<string[]> {
  await ensureTable();
  const [rows] = await db.query<RowDataPacket[]>(
    'SELECT product FROM user_product_prefs WHERE user_id = ?',
    [userId]
  );
  if (rows.length === 0) return [];
  const options = await listProductOptions();
  const valid = new Map(options.map((o) => [o.toLowerCase(), o]));
  const out: string[] = [];
  for (const r of rows) {
    const match = valid.get(String(r.product).toLowerCase());
    if (match) out.push(match);
  }
  return out.sort((a, b) => a.localeCompare(b));
}

// Replaces the user's choice. Names that are not real products are dropped.
export async function saveUserPrefs(userId: number, requested: unknown): Promise<string[]> {
  await ensureTable();
  const options = await listProductOptions();
  const byLower = new Map(options.map((o) => [o.toLowerCase(), o]));

  const chosen = new Set<string>();
  if (Array.isArray(requested)) {
    for (const item of requested.slice(0, 100)) {
      const match = byLower.get(String(item ?? '').trim().toLowerCase());
      if (match) chosen.add(match);
    }
  }

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query('DELETE FROM user_product_prefs WHERE user_id = ?', [userId]);
    if (chosen.size > 0) {
      await conn.query('INSERT INTO user_product_prefs (user_id, product) VALUES ?', [
        [...chosen].map((p) => [userId, p]),
      ]);
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  return [...chosen].sort((a, b) => a.localeCompare(b));
}

export function createPreferences(deps: Deps) {
  const router = express.Router();

  // Public: the Register screen needs this before the user has a token
  router.get('/product-options', async (_req: Request, res: Response) => {
    try {
      res.json({ products: await listProductOptions() });
    } catch (err) {
      console.error('Product options failed:', err);
      res.status(500).json({ error: 'Could not load products.' });
    }
  });

  router.get('/preferences', deps.requireUser, async (_req: Request, res: Response) => {
    try {
      res.json({ polymers: await getUserPrefs(res.locals.userId as number) });
    } catch (err) {
      console.error('Load preferences failed:', err);
      res.status(500).json({ error: 'Could not load your preferences.' });
    }
  });

  router.put('/preferences', deps.requireUser, async (req: Request, res: Response) => {
    if (!Array.isArray(req.body?.polymers)) {
      res.status(400).json({ error: 'Send polymers as a list.' });
      return;
    }
    try {
      const polymers = await saveUserPrefs(res.locals.userId as number, req.body.polymers);
      res.json({ message: 'Preferences saved.', polymers });
    } catch (err) {
      console.error('Save preferences failed:', err);
      res.status(500).json({ error: 'Could not save your preferences.' });
    }
  });

  return { router };
}