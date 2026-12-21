import express, { Request, Response } from 'express';
import type { RowDataPacket } from 'mysql2';
import { db } from './db';

// Things that live in server.ts are passed in, so there is no circular import
type Deps = {
  publishRates: (
    entries: { id: number; rate: number }[],
    adminName: string
  ) => Promise<{ published: number; changed: number }>;
  sendPushToAllUsers: (title: string, body: string, data?: Record<string, unknown>) => unknown;
  addAuditLog: (action: string, target: string, adminName: string) => void;
};

type ProviderRate = { name: string; price: number; unit: 'kg' | 'tonne' };

const FEED_NAME = 'External API';

// ---------------------------------------------------------------------------
// THE ONLY FUNCTION TO CHANGE WHEN YOU BUY THE REAL API.
// It must return a list of { name, price, unit }. Set RATES_API_URL and
// RATES_API_KEY in backend/.env. With no URL it uses the built-in test API.
// ---------------------------------------------------------------------------
async function fetchProviderRates(): Promise<ProviderRate[]> {
  const url =
    process.env.RATES_API_URL || `http://localhost:${process.env.PORT || 4000}/api/mock-rates`;
  const key = process.env.RATES_API_KEY || '';

  const resp = await fetch(url, {
    headers: {
      Accept: 'application/json',
      ...(key ? { Authorization: `Bearer ${key}` } : {}),
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!resp.ok) throw new Error(`Rates API answered with status ${resp.status}`);

  const json: any = await resp.json();
  const list: any[] = Array.isArray(json?.rates) ? json.rates : [];
  const out: ProviderRate[] = [];
  for (const r of list) {
    const name = String(r?.name ?? '').trim();
    const price = Number(r?.price);
    if (!name || !Number.isFinite(price) || price <= 0) continue;
    out.push({ name, price, unit: r?.unit === 'tonne' ? 'tonne' : 'kg' });
  }
  return out;
}

const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const round2 = (n: number) => Math.round(n * 100) / 100;

// Same display name the admin panel shows: "PET - Bottle - Clear"
function itemName(r: RowDataPacket): string {
  return [r.polymer, r.product_form, r.grade].filter((p) => p && p !== '-').join(' - ');
}

export function createRatesFeed(deps: Deps) {
  // ---- settings table (one row) ----
  const ready = (async () => {
    await db.query(`
      CREATE TABLE IF NOT EXISTS rate_settings (
        id INT PRIMARY KEY,
        auto_mode TINYINT NOT NULL DEFAULT 0,
        last_run_at DATETIME NULL,
        last_status VARCHAR(20) NULL,
        last_message VARCHAR(255) NULL,
        updated_by VARCHAR(100) NULL
      )
    `);
    await db.query('INSERT IGNORE INTO rate_settings (id, auto_mode) VALUES (1, 0)');
  })();
  ready.catch((err) => console.error('rate_settings setup failed:', err));

  async function getStatus() {
    await ready;
    const [rows] = await db.query<RowDataPacket[]>(
      'SELECT auto_mode, last_run_at, last_status, last_message FROM rate_settings WHERE id = 1'
    );
    const r = rows[0];
    return {
      autoMode: !!r?.auto_mode,
      lastRunAt: r?.last_run_at ?? null,
      lastStatus: (r?.last_status as string | null) ?? null,
      lastMessage: (r?.last_message as string | null) ?? null,
    };
  }

  async function isAutoOn() {
    return (await getStatus()).autoMode;
  }

  async function setAutoMode(on: boolean, adminName: string) {
    await ready;
    // last_run_at is cleared on switch ON so the first update happens soon
    await db.query(
      'UPDATE rate_settings SET auto_mode = ?, updated_by = ?, last_run_at = IF(?, NULL, last_run_at) WHERE id = 1',
      [on ? 1 : 0, adminName, on ? 1 : 0]
    );
    deps.addAuditLog(
      on ? 'Turned ON automatic rates (external API)' : 'Turned OFF automatic rates (manual mode)',
      'Daily rates',
      adminName
    );
  }

  // ---- the update itself ----
  let running = false;

  async function runAutoUpdate(): Promise<{ ok: boolean; message: string; matched: number; changed: number }> {
    if (running) return { ok: false, message: 'An update is already running.', matched: 0, changed: 0 };
    running = true;
    try {
      if (!(await isAutoOn())) {
        return { ok: false, message: 'Auto mode is OFF. Turn it on first.', matched: 0, changed: 0 };
      }

      const provider = await fetchProviderRates();

      const [items] = await db.query<RowDataPacket[]>(
        `SELECT id, polymer, product_form, grade, unit, current_rate
         FROM rate_items
         WHERE active = 1 AND (category IS NULL OR category <> 'other')`
      );

      const byName = new Map<string, ProviderRate>();
      for (const p of provider) byName.set(normalize(p.name), p);

      let matched = 0;
      const entries: { id: number; rate: number }[] = [];
      for (const it of items) {
        const p = byName.get(normalize(itemName(it)));
        if (!p) continue; // product is not in the API: leave it alone
        matched++;

        // convert if the API unit differs from the unit used in the app
        const itemUnit = it.unit === 'tonne' ? 'tonne' : 'kg';
        let price = p.price;
        if (p.unit === 'tonne' && itemUnit === 'kg') price = price / 1000;
        if (p.unit === 'kg' && itemUnit === 'tonne') price = price * 1000;
        price = round2(price);
        if (price <= 0) continue;

        const cur = it.current_rate === null ? null : Number(it.current_rate);
        if (cur !== null && cur === price) continue; // unchanged: no history row
        entries.push({ id: it.id, rate: price });
      }

      // The admin may have switched to manual while we were fetching
      if (!(await isAutoOn())) {
        return { ok: false, message: 'Auto mode was turned off. Nothing was changed.', matched, changed: 0 };
      }

      let changed = 0;
      if (entries.length > 0) {
        const result = await deps.publishRates(entries, FEED_NAME);
        changed = result.changed;
        if (changed > 0) {
          deps.sendPushToAllUsers(
            "Today's rates updated",
            'Scrap prices have changed. Tap to see the latest rates.',
            { type: 'rates' }
          );
        }
      }

      const message = `${matched} product(s) matched, ${entries.length} updated.`;
      await db.query(
        "UPDATE rate_settings SET last_run_at = NOW(), last_status = 'success', last_message = ? WHERE id = 1",
        [message]
      );
      return { ok: true, message, matched, changed };
    } catch (err: any) {
      const message = String(err?.message || 'Update failed.').slice(0, 250);
      console.error('Auto rate update failed:', err);
      await db
        .query("UPDATE rate_settings SET last_status = 'failed', last_message = ? WHERE id = 1", [message])
        .catch(() => {});
      return { ok: false, message, matched: 0, changed: 0 };
    } finally {
      running = false;
    }
  }

  // ---- every 24 hours ----
  // We check once an hour and run only when the last good run is 24h old,
  // so a server restart never skips or doubles a day.
  async function runIfDue() {
    await ready;
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT 1 AS due FROM rate_settings
       WHERE id = 1 AND auto_mode = 1
         AND (last_run_at IS NULL OR last_run_at <= DATE_SUB(NOW(), INTERVAL 24 HOUR))`
    );
    if (rows.length > 0) await runAutoUpdate();
  }

  function start() {
    setTimeout(() => runIfDue().catch((e) => console.error('Rate check failed:', e)), 30 * 1000);
    setInterval(
      () => runIfDue().catch((e) => console.error('Rate check failed:', e)),
      60 * 60 * 1000
    );
  }

  // ---- TEST API (remove or ignore when the real API is used) ----
  // Returns your own plastic products with prices moved up/down by up to 3%,
  // plus one product you do not have, to prove unmatched names are ignored.
  const mockRouter = express.Router();
  mockRouter.get('/', async (_req: Request, res: Response) => {
    if (process.env.NODE_ENV === 'production') {
      res.status(404).json({ message: 'Not found.' });
      return;
    }
    try {
      const [items] = await db.query<RowDataPacket[]>(
        `SELECT polymer, product_form, grade, unit, current_rate
         FROM rate_items
         WHERE active = 1 AND (category IS NULL OR category <> 'other')`
      );
      const rates = items
        .map((it) => {
          const base = it.current_rate === null ? 50 : Number(it.current_rate);
          const moved = base * (1 + (Math.random() - 0.5) * 0.06);
          return {
            name: itemName(it),
            price: round2(Math.max(moved, 0.01)),
            unit: it.unit === 'tonne' ? 'tonne' : 'kg',
          };
        })
        .filter((r) => r.name);
      rates.push({ name: 'Copper Wire Test Item', price: 612.4, unit: 'kg' });
      res.json({ provider: 'Test Rates API', generatedAt: new Date().toISOString(), rates });
    } catch (err) {
      console.error('Test rates API failed:', err);
      res.status(500).json({ message: 'Test API error.' });
    }
  });

  return { mockRouter, getStatus, isAutoOn, setAutoMode, runAutoUpdate, start };
}