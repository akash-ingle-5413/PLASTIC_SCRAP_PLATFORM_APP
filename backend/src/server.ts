import 'dotenv/config';
import crypto from 'crypto';
import { sendOtpEmail, sendPinChangedEmail } from './mailer';
import bcrypt from 'bcryptjs';
import cors from 'cors';
import express, { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { db } from './db';
import { createPaymentRouter } from './payments';
import { createPreferences, getUserPrefs, saveUserPrefs } from './preferences';
import { createRatesFeed } from './ratesFeed';
import {
  addAuditLog as addAuditLogMemory,
  addDaysToExpiry,
  admins,
  auditLogs,
  PlatformUser,
  users,
} from './store';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import ExcelJS from 'exceljs';

const app = express();
const PORT = Number(process.env.PORT) || 4000;

const JWT_SECRET = process.env.JWT_SECRET || 'dev-only-secret-change-me';
if (!process.env.JWT_SECRET) {
  console.warn('WARNING: JWT_SECRET is not set in .env. Using an unsafe dev secret.');
}

const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 30;

// ===== AUDIT LOG (saved in MySQL, kept for 1 year) =====
// Same name and use as before, so every existing addAuditLog(...) call keeps working.
function addAuditLog(action: string, target: string, adminName: string) {
  addAuditLogMemory(action, target, adminName);
  db.query('INSERT INTO audit_logs (action, target, admin_name) VALUES (?, ?, ?)', [
    String(action).slice(0, 500),
    String(target).slice(0, 255),
    String(adminName).slice(0, 100),
  ]).catch((err) => console.error('Save audit log failed:', err));
}

async function ensureAuditTable() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS audit_logs (
      id INT AUTO_INCREMENT PRIMARY KEY,
      action VARCHAR(500) NOT NULL,
      target VARCHAR(255) NOT NULL,
      admin_name VARCHAR(100) NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_audit_created (created_at)
    )
  `);
}

async function deleteOldAuditLogs() {
  await db.query('DELETE FROM audit_logs WHERE created_at < DATE_SUB(NOW(), INTERVAL 365 DAY)');
}

ensureAuditTable()
  .then(deleteOldAuditLogs)
  .catch((err) => console.error('Audit log setup failed:', err));
setInterval(() => {
  deleteOldAuditLogs().catch((err) => console.error('Audit log cleanup failed:', err));
}, 24 * 60 * 60 * 1000);

// ===== NOTIFICATION CLEANUP (everything older than 15 days is deleted) =====
async function deleteOldNotifications() {
  // The read marks go first, because they point to the notifications (foreign key)
  await db.query(
    `DELETE nr FROM notification_reads nr
     JOIN notifications n ON n.id = nr.notification_id
     WHERE n.created_at < DATE_SUB(NOW(), INTERVAL 8 DAY)`
  );
  const [result] = await db.query<ResultSetHeader>(
    'DELETE FROM notifications WHERE created_at < DATE_SUB(NOW(), INTERVAL 8 DAY)'
  );
  if (result.affectedRows) {
    console.log(`Notification cleanup: removed ${result.affectedRows} old item(s)`);
  }
}

deleteOldNotifications().catch((err) => console.error('Notification cleanup failed:', err));
setInterval(() => {
  deleteOldNotifications().catch((err) => console.error('Notification cleanup failed:', err));
}, 24 * 60 * 60 * 1000);

// ===== PLAN EXPIRY REMINDERS (10, 5, 3, 2, 1 days before, and once when ended) =====
async function ensurePlanReminderTable() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS plan_reminders (
      user_id INT NOT NULL,
      expires_at DATETIME NOT NULL,
      stage TINYINT NOT NULL,
      sent_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id, expires_at, stage)
    )
  `);
}

const REMINDER_DAYS = [10, 5, 3, 2, 1];

async function sendPlanReminders() {
  // Send only after 10 AM, so nobody gets a push at midnight
  if (new Date().getHours() < 10) return;

  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT u.id, u.plan_expires_at, p.name AS plan_name,
            DATEDIFF(DATE(u.plan_expires_at), CURDATE()) AS days_left,
            (u.plan_expires_at <= NOW()) AS ended
     FROM users u
     JOIN plans p ON p.id = u.plan_id
     WHERE u.account_status = 'active'
       AND u.plan_expires_at IS NOT NULL
       AND u.plan_expires_at > DATE_SUB(NOW(), INTERVAL 3 DAY)
       AND u.plan_expires_at <= DATE_ADD(NOW(), INTERVAL 11 DAY)`
  );

  for (const r of rows) {
    const stage = r.ended ? 0 : REMINDER_DAYS.includes(Number(r.days_left)) ? Number(r.days_left) : null;
    if (stage === null) continue;

    // The table remembers who was told, so nobody gets the same reminder twice
    const [ins] = await db.query<ResultSetHeader>(
      'INSERT IGNORE INTO plan_reminders (user_id, expires_at, stage) VALUES (?, ?, ?)',
      [r.id, r.plan_expires_at, stage]
    );
    if (ins.affectedRows === 0) continue;

    const date = new Date(r.plan_expires_at).toLocaleDateString('en-IN', {
      day: 'numeric', month: 'short', year: 'numeric',
    });
    const title = stage === 0 ? 'Plan ended' : 'Plan ending soon';
    const body =
      stage === 0
        ? `Your "${r.plan_name}" plan has ended. You are now on the Free plan. Take a new plan to get your benefits back.`
        : `Your "${r.plan_name}" plan ends on ${date}. Take a new plan to keep your benefits.`;

    try {
      await db.query(
        "INSERT INTO notifications (user_id, type, title, body) VALUES (?, 'plan', ?, ?)",
        [r.id, title, body]
      );
    } catch (notifyErr) {
      console.error('Plan reminder notice failed:', notifyErr);
    }
    sendPushToUsers([r.id], title, body, { type: 'plan' });
  }
}

ensurePlanReminderTable()
  .then(sendPlanReminders)
  .catch((err) => console.error('Plan reminder setup failed:', err));
setInterval(() => {
  sendPlanReminders().catch((err) => console.error('Plan reminder failed:', err));
}, 60 * 60 * 1000);

app.use(cors());
// app.use(express.json());
app.use(
  express.json({
    verify: (req: any, _res, buf) => {
      req.rawBody = buf;
    },
  })
);

type ExpoPushMsg = {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  sound?: 'default';
};

async function sendExpoPush(messages: ExpoPushMsg[]) {
  if (!messages.length) return;
  for (let i = 0; i < messages.length; i += 100) {
    const batch = messages.slice(i, i + 100);
    try {
      const resp = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(batch),
      });
      const json: any = await resp.json().catch(() => null);
      const tickets = Array.isArray(json?.data) ? json.data : [];
      const deadTokens: string[] = [];
      tickets.forEach((t: any, idx: number) => {
        if (t?.status === 'error' && t?.details?.error === 'DeviceNotRegistered') {
          if (batch[idx]?.to) deadTokens.push(batch[idx].to);
        }
      });
      if (deadTokens.length) {
        await db.query('DELETE FROM push_tokens WHERE token IN (?)', [deadTokens]);
      }
    } catch (err) {
      console.error('Expo push batch error:', err);
    }
  }
}

async function sendPushToUsers(
  userIds: Array<number | string>,
  title: string,
  body: string,
  data?: Record<string, unknown>
) {
  const ids = [...new Set(userIds.map((id) => Number(id)).filter((n) => Number.isInteger(n) && n > 0))];
  if (!ids.length) return;
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT pt.user_id, pt.token
       FROM push_tokens pt
       JOIN users u ON u.id = pt.user_id
       WHERE pt.user_id IN (?)
         AND u.account_status = 'active'`,
      [ids]
    );
    const msgs: ExpoPushMsg[] = (rows || [])
      .map((r) => String(r.token || '').trim())
      .filter((tok) => tok.startsWith('ExponentPushToken[') || tok.startsWith('ExpoPushToken['))
      .map((to) => ({ to, title, body, data, sound: 'default' }));
    await sendExpoPush(msgs);
  } catch (err) {
    console.error('sendPushToUsers error:', err);
  }
}

async function sendPushToAllUsers(
  title: string,
  body: string,
  data?: Record<string, unknown>
) {
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT pt.token
       FROM push_tokens pt
       JOIN users u ON u.id = pt.user_id
       WHERE u.account_status = 'active'`
    );
    const msgs: ExpoPushMsg[] = (rows || [])
      .map((r) => String(r.token || '').trim())
      .filter((tok) => tok.startsWith('ExponentPushToken[') || tok.startsWith('ExpoPushToken['))
      .map((to) => ({ to, title, body, data, sound: 'default' }));
    await sendExpoPush(msgs);
  } catch (err) {
    console.error('sendPushToAllUsers error:', err);
  }
}

async function sendNewOfferPush(
  posterId: number,
  offerType: string,
  productName: string,
  city: string,
  offerId: number
) {
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT pt.token
       FROM push_tokens pt
       JOIN users u ON u.id = pt.user_id
       JOIN plan_features pf
         ON pf.feature_key = 'see_offers'
        AND pf.enabled = 1
        AND pf.plan_id = CASE
              WHEN u.plan_id IS NOT NULL AND u.plan_expires_at > NOW() THEN u.plan_id
              ELSE (SELECT id FROM plans WHERE is_free = 1 LIMIT 1)
            END
       WHERE u.account_status = 'active' AND u.id <> ?`,
      [posterId]
    );
    const kind = offerType === 'buy' ? 'Buy' : 'Sell';
    const msgs: ExpoPushMsg[] = (rows || [])
      .map((r) => String(r.token || '').trim())
      .filter((tok) => tok.startsWith('ExponentPushToken[') || tok.startsWith('ExpoPushToken['))
      .map((to) => ({
        to,
        title: `New ${kind} offer`,
        body: `${productName}, ${city}`,
        data: { type: 'offer', offerId },
        sound: 'default' as const,
      }));
    await sendExpoPush(msgs);
  } catch (err) {
    console.error('sendNewOfferPush error:', err);
  }
}

app.post('/api/push-token', requireUser, async (req, res) => {
  try {
    const userId = Number(res.locals.userId);
    const token = String(req.body?.token || '').trim();
    const platform = String(req.body?.platform || 'android').trim().slice(0, 20) || 'android';

    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    if (!token.startsWith('ExponentPushToken[') && !token.startsWith('ExpoPushToken[')) {
      return res.status(400).json({ error: 'Invalid Expo push token' });
    }

    await db.query(
      `INSERT INTO push_tokens (user_id, token, platform)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE token = VALUES(token), platform = VALUES(platform), updated_at = CURRENT_TIMESTAMP`,
      [userId, token, platform]
    );

    return res.json({ ok: true });
  } catch (err) {
    console.error('POST /api/push-token error:', err);
    return res.status(500).json({ error: 'Failed to save push token' });
  }
});

app.delete('/api/push-token', requireUser, async (req, res) => {
  try {
    const userId = Number(res.locals.userId);
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    await db.query('DELETE FROM push_tokens WHERE user_id = ?', [userId]);
    return res.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/push-token error:', err);
    return res.status(500).json({ error: 'Failed to remove push token' });
  }
});

const VERIFICATION_UPLOAD_DIR = path.resolve(process.cwd(), 'uploads/verification');
fs.mkdirSync(VERIFICATION_UPLOAD_DIR, { recursive: true });

const ALLOWED_DOC_MIME = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'application/pdf',
]);

const MAX_DOC_BYTES = 5 * 1024 * 1024; // 5 MB (SRD 1.2)

const verificationUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, VERIFICATION_UPLOAD_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase() || '.bin';
      const safeBase = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
      cb(null, `${safeBase}${ext}`);
    },
  }),
  limits: { fileSize: MAX_DOC_BYTES },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_DOC_MIME.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPG, PNG, or PDF files up to 5 MB are allowed.'));
    }
  },
});

const DOC_FIELDS = [
  { name: 'pan_card', maxCount: 1 },
  { name: 'gst_certificate', maxCount: 1 },
  { name: 'business_proof', maxCount: 1 },
  { name: 'photo_id', maxCount: 1 },
  { name: 'extra_document', maxCount: 1 },
] as const;

function cleanupUploadedFiles(files?: Express.Multer.File[]) {
  if (!files) return;
  for (const f of files) {
    fs.unlink(f.path, () => {});
  }
}

// ---------------------------------------------------------------------------
// Register helpers
// ---------------------------------------------------------------------------

// The app may send either label; the database stores the SRD wording.
const BUSINESS_TYPES: Record<string, 'Recycler' | 'Trader or Supplier' | 'Manufacturer'> = {
  Recycler: 'Recycler',
  'Trader or Supplier': 'Trader or Supplier',
  'Trader / Supplier': 'Trader or Supplier',
  Manufacturer: 'Manufacturer',
};

// SRD 1.1.4.2: PIN must not be all the same digit or a simple run (111111, 123456, 654321)
function isSimplePin(pin: string): boolean {
  if (/^(\d)\1{5}$/.test(pin)) return true;
  return '0123456789'.includes(pin) || '9876543210'.includes(pin);
}

// ---------------------------------------------------------------------------
// Offers helpers
// ---------------------------------------------------------------------------

// Temporary lists. They move to the admin Lists screen later (SRD 13.8).
const OFFER_OPTIONS = {
  polymers: ['PP', 'HDPE', 'LDPE', 'LLDPE', 'PET', 'PVC', 'PS', 'ABS'],
  productForms: ['Scrap', 'Regrind', 'Granules (dana)', 'Virgin'],
  grades: ['Injection', 'Blow moulding', 'Film', 'Pipe', 'Extrusion', 'Mixed'],
  colours: ['Natural', 'White', 'Black', 'Blue', 'Green', 'Red', 'Mixed'],
  deliveryTerms: ['Ex-works', 'Delivered to buyer', 'Negotiable'],
  units: ['kg', 'tonne'],
  validDays: [7, 15, 30],
};

// Plastic choices for the Post form: your fixed lists + anything the admin added in Rates
async function plasticChoices() {
  const fromRates = async (column: 'polymer' | 'product_form' | 'grade'): Promise<string[]> => {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT DISTINCT TRIM(${column}) AS v FROM rate_items
       WHERE active = 1 AND category = 'plastic' AND ${column} IS NOT NULL AND TRIM(${column}) NOT IN ('', '-')
       ORDER BY v`
    );
    return rows.map((r) => String(r.v));
  };
  const merge = (base: string[], extra: string[]) => {
    const seen = new Set(base.map((b) => b.toLowerCase()));
    return [...base, ...extra.filter((e) => !seen.has(e.toLowerCase()))];
  };
  return {
    polymers: merge(OFFER_OPTIONS.polymers, await fromRates('polymer')),
    productForms: merge(OFFER_OPTIONS.productForms, await fromRates('product_form')),
    grades: merge(OFFER_OPTIONS.grades, await fromRates('grade')),
  };
}
// Limits will come from the plans later (SRD 9)
const FREE_OFFER_LIMIT = 3;
const SUBSCRIBER_OFFER_LIMIT = 20;

function planOf(expires: Date | string | null | undefined) {
  const active = !!expires && new Date(expires).getTime() > Date.now();
  return {
    plan: (active ? 'PRO' : 'FREE') as 'PRO' | 'FREE',
    proExpiresAt: active ? new Date(expires as any).toISOString().slice(0, 10) : null,
  };
}

// SRD 7.2.1: no phone numbers or emails in free-text fields
function hasContactInfo(text: string): boolean {
  const compact = text.replace(/[\s\-().+]/g, '');
  return /\d{10}/.test(compact) || /\S+@\S+\.\S+/.test(text);
}

// Checks the user's token and loads the account level (SRD 2.2)
// async function requireUser(req: Request, res: Response, next: NextFunction) {
//   const header = req.headers.authorization || '';
//   const token = header.startsWith('Bearer ') ? header.slice(7) : '';
//   if (!token) {
//     res.status(401).json({ error: 'Not logged in.' });
//     return;
//   }
//   try {
//     const payload = jwt.verify(token, JWT_SECRET) as { id: number; role: string };
//     if (payload.role !== 'user') {
//       res.status(403).json({ error: 'Not allowed.' });
//       return;
//     }
//     const [rows] = await db.query<RowDataPacket[]>(
//       'SELECT id, account_status, plan_expires_at FROM users WHERE id = ? LIMIT 1',
//       [payload.id]
//     );
//     const u = rows[0];
//     if (!u || u.account_status === 'blocked') {
//       res.status(403).json({ error: 'Your account is blocked. Contact admin.' });
//       return;
//     }
//     res.locals.userId = u.id;
//     res.locals.isSubscriber =
//       !!u.plan_expires_at && new Date(u.plan_expires_at).getTime() > Date.now();
//     next();
//   } catch {
//     res.status(401).json({ error: 'Session expired. Please log in again.' });
//   }
// }

// What a user's plan allows, read from the plans tables the admin controls
type PlanInfo = {
  id: number;
  name: string;
  isFree: boolean;
  activeOfferLimit: number;
  photosPerOffer: number;
  contactsPerMonth: number;
  validityOptions: number[];
  features: Record<string, boolean>;
};

// A user with no plan, or an expired plan, gets the Free plan
async function loadPlanForUser(userId: number): Promise<PlanInfo> {
  const [paid] = await db.query<RowDataPacket[]>(
    `SELECT p.* FROM users u
     JOIN plans p ON p.id = u.plan_id
     WHERE u.id = ? AND u.plan_expires_at > NOW()
     LIMIT 1`,
    [userId]
  );
  let plan = paid[0];

  if (!plan) {
    const [free] = await db.query<RowDataPacket[]>('SELECT * FROM plans WHERE is_free = 1 LIMIT 1');
    plan = free[0];
  }
  if (!plan) throw new Error('The Free plan is missing from the plans table.');

  const [ticks] = await db.query<RowDataPacket[]>(
    'SELECT feature_key, enabled FROM plan_features WHERE plan_id = ?',
    [plan.id]
  );
  const features: Record<string, boolean> = {};
  for (const t of ticks) features[t.feature_key] = !!t.enabled;

  return {
    id: plan.id,
    name: plan.name,
    isFree: !!plan.is_free,
    activeOfferLimit: plan.active_offer_limit,
    photosPerOffer: plan.photos_per_offer,
    contactsPerMonth: plan.contacts_per_month,
    validityOptions: String(plan.offer_validity_options)
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n > 0),
    features,
  };
}

// Checks the user's token and loads the user's plan (SRD 2.2)
async function requireUser(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) {
    res.status(401).json({ error: 'Not logged in.' });
    return;
  }
  try {
    const payload = jwt.verify(token, JWT_SECRET) as { id: number; role: string; sid?: string };
    if (payload.role !== 'user') {
      res.status(403).json({ error: 'Not allowed.' });
      return;
    }
    const [rows] = await db.query<RowDataPacket[]>(
      'SELECT id, account_status, active_device_id FROM users WHERE id = ? LIMIT 1',
      [payload.id]
    );
    const u = rows[0];
       if (!payload.sid || u.active_device_id !== payload.sid) {
      res.status(401).json({
        error: 'You were logged out because this account was opened on another phone. Please log in again.',
        code: 'LOGGED_IN_ELSEWHERE',
      });
      return;
    }

    let plan: PlanInfo;
    try {
      plan = await loadPlanForUser(u.id);
    } catch (planErr) {
      console.error('Load plan failed:', planErr);
      res.status(500).json({ error: 'Could not load your plan.' });
      return;
    }

    res.locals.userId = u.id;
    res.locals.plan = plan;
    // true when the user is on a paid plan (kept so the app keeps working)
    res.locals.isSubscriber = !plan.isFree;
    next();
  } catch {
    res.status(401).json({ error: 'Session expired. Please log in again.' });
  }
}

// Saves a new set of rates, keeps the history, and notifies users when a price changed.
// The admin screen calls this today. A licensed rate feed could call it later.
async function publishRates(entries: { id: number; rate: number }[], adminName: string) {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    let changed = 0;

    for (const e of entries) {
      const [rows] = await conn.query<RowDataPacket[]>(
        'SELECT id, current_rate FROM rate_items WHERE id = ? AND active = 1 FOR UPDATE',
        [e.id]
      );
      const item = rows[0];
      if (!item) continue;

      const old = item.current_rate === null ? null : Number(item.current_rate);
      if (old !== null && old !== e.rate) changed++;

      await conn.query(
        'UPDATE rate_items SET previous_rate = ?, current_rate = ?, updated_at = NOW() WHERE id = ?',
        [old, e.rate, e.id]
      );
      await conn.query('INSERT INTO rate_history (item_id, rate) VALUES (?, ?)', [e.id, e.rate]);
    }

    // One notice for everyone. It does not show prices, so locked rates are not leaked.
    if (changed > 0) {
      await conn.query(
        "INSERT INTO notifications (user_id, type, title, body) VALUES (NULL, 'rates', ?, ?)",
        [
          'Daily rates updated',
          `${changed} polymer rate${changed === 1 ? '' : 's'} changed today. Open Rates to see the latest prices.`,
        ]
      );
    }

    await conn.commit();
    addAuditLog(
      `Published daily rates (${entries.length} rows, ${changed} changed)`,
      'Daily rates',
      adminName
    );
    return { published: entries.length, changed };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

// ---------------------------------------------------------------------------
// Public routes
// ---------------------------------------------------------------------------

// 1. Health Check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    message: 'Plastic Scrap Backend is running!',
    timestamp: new Date().toISOString(),
  });
});

// 2. Auth: Login with Mobile + 6-Digit PIN
// 2. Auth: Login with Mobile + 6-Digit PIN
app.post('/api/auth/login', async (req: Request, res: Response) => {
  const mobile = String(req.body?.mobile ?? '').trim();
  const pin = String(req.body?.pin ?? '').trim();

  if (!/^\d{10}$/.test(mobile) || !/^\d{6}$/.test(pin)) {
    res.status(400).json({ error: 'Enter a valid mobile number and 6-digit PIN.' });
    return;
  }

  try {
    interface LoginUserRow extends RowDataPacket {
      id: number;
      full_name: string;
      firm_name: string;
      business_type: string;
      mobile: string;
      city: string;
      state: string;
      pin_hash: string;
      account_status: 'active' | 'blocked';
      verification_status: 'not_submitted' | 'pending' | 'approved' | 'rejected';
      failed_login_attempts: number;
      locked_until: Date | string | null;
      must_change_pin: number;
      plan_expires_at: Date | string | null;
    }

    const [rows] = await db.query<LoginUserRow[]>(
      `SELECT id, full_name, firm_name, business_type, mobile, city, state,
              pin_hash, account_status, verification_status,
              failed_login_attempts, locked_until, must_change_pin, plan_expires_at
       FROM users
       WHERE mobile = ?
       LIMIT 1`,
      [mobile]
    );
    const user = rows[0];

    if (!user) {
     res.status(404).json({ error: 'Mobile number is not registered' });
      return;
    }

    if (user.account_status === 'blocked') {
      res.status(403).json({
        error: 'Your account has been blocked by Admin. Contact support.',
      });
      return;
    }

    if (user.locked_until && new Date(user.locked_until).getTime() > Date.now()) {
      const minutesLeft = Math.ceil(
        (new Date(user.locked_until).getTime() - Date.now()) / 60000
      );
      res.status(423).json({
        error: `Account locked. Try again in ${minutesLeft} minute(s).`,
      });
      return;
    }

    const pinValid = await bcrypt.compare(pin, user.pin_hash);
    if (!pinValid) {
      const nextAttempts = Number(user.failed_login_attempts || 0) + 1;
      if (nextAttempts >= MAX_ATTEMPTS) {
        const lockUntilDate = new Date(Date.now() + LOCK_MINUTES * 60 * 1000);
        await db.query(
          `UPDATE users
           SET failed_login_attempts = 0, locked_until = ?
           WHERE id = ?`,
          [lockUntilDate, user.id]
        );
        res.status(423).json({
          error: `Account locked for ${LOCK_MINUTES} minutes after ${MAX_ATTEMPTS} wrong PIN attempts.`,
        });
        return;
      }

      await db.query(
        `UPDATE users
         SET failed_login_attempts = ?
         WHERE id = ?`,
        [nextAttempts, user.id]
      );
      res.status(401).json({ error: 'Invalid 6-digit PIN.' });
      return;
    }

    await db.query(
      `UPDATE users
       SET failed_login_attempts = 0, locked_until = NULL
       WHERE id = ?`,
      [user.id]
    );

        // One phone per account: a new login replaces the old session
    const sessionId = user.must_change_pin ? null : crypto.randomBytes(16).toString('hex');
    if (sessionId) {
      await db.query('UPDATE users SET active_device_id = ? WHERE id = ?', [sessionId, user.id]);
    }

    res.json({
      message: 'Login successful',
      user: {
        id: `USR-${user.id}`,
        fullName: user.full_name,
        firmName: user.firm_name,
        role:
          user.business_type === 'Trader or Supplier'
            ? 'Trader / Supplier'
            : user.business_type,
        mobile: user.mobile,
        city: user.city,
        state: user.state,
        ...planOf(user.plan_expires_at),
        verified: user.verification_status === 'approved',
        status: 'ACTIVE',
        mustChangePin: Boolean(user.must_change_pin),
           token: sessionId
          ? jwt.sign({ id: user.id, role: 'user', sid: sessionId }, JWT_SECRET, { expiresIn: '30d' })
          : undefined,
      },
    });
  } catch (err) {
    console.error('Login failed:', err);
    res.status(500).json({ error: 'Could not sign in. Please try again.' });
  }
});

const preferences = createPreferences({ requireUser });
app.use('/api', preferences.router);

// 3. Auth: Register New User (saved in MySQL)
app.post('/api/auth/register', async (req: Request, res: Response) => {
  const body = req.body ?? {};

  const fullName = String(body.fullName ?? '').trim();
  const mobile = String(body.mobile ?? '').trim();
  const email = String(body.email ?? '').trim().toLowerCase();
  const pin = String(body.pin ?? '').trim();
  const firmName = String(body.firmName ?? '').trim();
  const state = String(body.state ?? '').trim();
  const city = String(body.city ?? '').trim();
  const businessType = BUSINESS_TYPES[String(body.role ?? '').trim()];
  const termsAccepted = body.termsAccepted === true;

  // --- Validation (SRD 1.1) ---
  if (!/^[A-Za-z][A-Za-z ]{2,39}$/.test(fullName)) {
    res.status(400).json({ error: 'Full name must be 3 to 40 letters.' });
    return;
  }
  if (!/^\d{10}$/.test(mobile)) {
    res.status(400).json({ error: 'Mobile number must be exactly 10 digits.' });
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 150) {
    res.status(400).json({ error: 'Enter a valid email address.' });
    return;
  }
  if (!/^\d{6}$/.test(pin)) {
    res.status(400).json({ error: 'PIN must be exactly 6 digits.' });
    return;
  }
  if (isSimplePin(pin)) {
    res.status(400).json({
      error: 'PIN is too simple. Do not use the same digit or a run like 123456.',
    });
    return;
  }
  if (firmName.length < 3 || firmName.length > 60) {
    res.status(400).json({ error: 'Firm name must be 3 to 60 characters.' });
    return;
  }
  if (!businessType) {
    res.status(400).json({ error: 'Please choose what you are.' });
    return;
  }
  if (!state || !city) {
    res.status(400).json({ error: 'State and city are required.' });
    return;
  }
  if (!termsAccepted) {
    res.status(400).json({ error: 'Please accept the Terms & Conditions.' });
    return;
  }

  try {
    const pinHash = await bcrypt.hash(pin, 10);

    const [result] = await db.query<ResultSetHeader>(
      `INSERT INTO users
         (full_name, mobile, email, pin_hash, firm_name, business_type,
          state, city, terms_accepted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      [fullName, mobile, email, pinHash, firmName, businessType, state, city]
    );

        // Products the user chose on the Register screen (optional)
    try {
      await saveUserPrefs(result.insertId, body.polymers);
    } catch (err) {
      console.error('Saving registration preferences failed:', err);
    }

    // Account is created at once at Free level (SRD 1.1.11)
    const user = {
      id: `USR-${result.insertId}`,
      fullName,
      firmName,
      role: businessType === 'Trader or Supplier' ? 'Trader / Supplier' : businessType,
      mobile,
      email,
      city,
      state,
      plan: 'FREE',
      proExpiresAt: null,
      verified: false,
      status: 'ACTIVE',
      tokenVersion: 1,
    };

    res.status(201).json({ message: 'Registration successful', user });
  } catch (err: any) {
    if (err?.code === 'ER_DUP_ENTRY') {
      const msg = String(err.sqlMessage || '');
      if (msg.includes('uq_users_email')) {
        res.status(409).json({ error: 'Email is already registered.' });
      } else {
        res.status(409).json({ error: 'Mobile number is already registered.' });
      }
      return;
    }
    console.error('Register failed:', err);
    res.status(500).json({ error: 'Could not create the account. Please try again.' });
  }
});

// Auth: Forgot PIN request (no OTP, admin resets the PIN)
app.post('/api/auth/forgot-pin', async (req: Request, res: Response) => {
  const mobile = String(req.body?.mobile ?? '').trim();

  if (!/^\d{10}$/.test(mobile)) {
    res.status(400).json({ error: 'Enter a valid 10-digit mobile number.' });
    return;
  }

  try {
    const [users] = await db.query<RowDataPacket[]>(
      'SELECT id FROM users WHERE mobile = ? LIMIT 1',
      [mobile]
    );
    const user = users[0];

    if (!user) {
      res.status(404).json({ error: 'Mobile number is not registered' });
      return;
    }

    // Do not create a second open request for the same user
    const [open] = await db.query<RowDataPacket[]>(
      "SELECT id FROM pin_reset_requests WHERE user_id = ? AND status = 'open' LIMIT 1",
      [user.id]
    );
    if (open.length === 0) {
      await db.query('INSERT INTO pin_reset_requests (user_id) VALUES (?)', [user.id]);
    }

    res.json({ message: 'Admin will contact you on this number' });
  } catch (err) {
    console.error('Forgot PIN failed:', err);
    res.status(500).json({ error: 'Could not send the request. Please try again.' });
  }
});

// Auth: Set a new PIN after an admin reset (SRD 2.4)
app.post('/api/auth/set-new-pin', async (req: Request, res: Response) => {
  const mobile = String(req.body?.mobile ?? '').trim();
  const currentPin = String(req.body?.currentPin ?? '').trim();
  const newPin = String(req.body?.newPin ?? '').trim();

  if (!/^\d{10}$/.test(mobile) || !/^\d{6}$/.test(currentPin)) {
    res.status(400).json({ error: 'Invalid request.' });
    return;
  }
  if (!/^\d{6}$/.test(newPin)) {
    res.status(400).json({ error: 'New PIN must be exactly 6 digits.' });
    return;
  }
  if (isSimplePin(newPin)) {
    res.status(400).json({ error: 'PIN is too simple. Do not use 111111 or 123456.' });
    return;
  }
  if (newPin === currentPin) {
    res.status(400).json({ error: 'New PIN must be different from the temporary PIN.' });
    return;
  }

  try {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT id, full_name, firm_name, business_type, mobile, city, state,
              pin_hash, account_status, verification_status, must_change_pin
       FROM users WHERE mobile = ? LIMIT 1`,
      [mobile]
    );
    const user = rows[0];

    if (!user || user.account_status === 'blocked' || !user.must_change_pin) {
      res.status(400).json({ error: 'PIN change is not required for this account.' });
      return;
    }
    if (!(await bcrypt.compare(currentPin, user.pin_hash))) {
      res.status(401).json({ error: 'Temporary PIN is not correct. Go back and log in again.' });
      return;
    }

    const pinHash = await bcrypt.hash(newPin, 10);
    await db.query(
      'UPDATE users SET pin_hash = ?, must_change_pin = 0 WHERE id = ?',
      [pinHash, user.id]
    );

    res.json({
      message: 'PIN changed',
      user: {
        id: `USR-${user.id}`,
        fullName: user.full_name,
        firmName: user.firm_name,
        role: user.business_type === 'Trader or Supplier' ? 'Trader / Supplier' : user.business_type,
        mobile: user.mobile,
        city: user.city,
        state: user.state,
        plan: 'FREE',
        proExpiresAt: null,
        verified: user.verification_status === 'approved',
        status: 'ACTIVE',
      },
    });
  } catch (err) {
    console.error('Set new PIN failed:', err);
    res.status(500).json({ error: 'Could not save the new PIN. Please try again.' });
  }
});

// ---------------------------------------------------------------------------
// Forgot PIN with email OTP (email -> OTP -> new PIN)
// ---------------------------------------------------------------------------

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const OTP_MAX_ATTEMPTS = 5;

// Checks the latest OTP of a user. It does not use the OTP up.
// Wrong tries are counted, and after 5 the OTP is cancelled.
async function checkResetOtp(userId: number, otp: string) {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT id, otp_hash, attempts FROM password_reset_otps
     WHERE user_id = ? AND used = 0 AND expires_at > NOW()
     ORDER BY id DESC LIMIT 1`,
    [userId]
  );
  const row = rows[0];

  if (!row) {
    return { ok: false as const, status: 400, error: 'OTP expired or not found. Ask for a new OTP.' };
  }
  if (row.attempts >= OTP_MAX_ATTEMPTS) {
    await db.query('UPDATE password_reset_otps SET used = 1 WHERE id = ?', [row.id]);
    return { ok: false as const, status: 429, error: 'Too many wrong attempts. Ask for a new OTP.' };
  }
  if (!(await bcrypt.compare(otp, row.otp_hash))) {
    const tries = Number(row.attempts) + 1;
    if (tries >= OTP_MAX_ATTEMPTS) {
      await db.query('UPDATE password_reset_otps SET attempts = ?, used = 1 WHERE id = ?', [tries, row.id]);
      return { ok: false as const, status: 429, error: 'Too many wrong attempts. Ask for a new OTP.' };
    }
    await db.query('UPDATE password_reset_otps SET attempts = ? WHERE id = ?', [tries, row.id]);
    return { ok: false as const, status: 401, error: `Wrong OTP. ${OTP_MAX_ATTEMPTS - tries} tries left.` };
  }
  return { ok: true as const };
}

// Step 1: the user types their email. Not registered -> error. Registered -> OTP is emailed.
app.post('/api/auth/forgot-pin/send-otp', async (req: Request, res: Response) => {
  const email = String(req.body?.email ?? '').trim().toLowerCase();

  if (!EMAIL_PATTERN.test(email) || email.length > 150) {
    res.status(400).json({ error: 'Enter a valid email address.' });
    return;
  }

  try {
    const [rows] = await db.query<RowDataPacket[]>(
      'SELECT id, email, account_status FROM users WHERE email = ? LIMIT 1',
      [email]
    );
    const user = rows[0];

    if (!user) {
      res.status(404).json({ error: 'This email is not registered.' });
      return;
    }
    if (user.account_status === 'blocked') {
      res.status(403).json({ error: 'Your account has been blocked by Admin. Contact support.' });
      return;
    }

    // Only one OTP per minute
    const [recent] = await db.query<RowDataPacket[]>(
      `SELECT id FROM password_reset_otps
       WHERE user_id = ? AND created_at > DATE_SUB(NOW(), INTERVAL 60 SECOND)
       LIMIT 1`,
      [user.id]
    );
    if (recent.length > 0) {
      res.status(429).json({ error: 'Please wait 1 minute before asking for a new OTP.' });
      return;
    }

    const otp = String(crypto.randomInt(100000, 1000000));
    const otpHash = await bcrypt.hash(otp, 10);

    // Old unused OTPs stop working
    await db.query('UPDATE password_reset_otps SET used = 1 WHERE user_id = ? AND used = 0', [user.id]);

    const [inserted] = await db.query<ResultSetHeader>(
      `INSERT INTO password_reset_otps (user_id, otp_hash, expires_at)
       VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE))`,
      [user.id, otpHash]
    );

    try {
      await sendOtpEmail(user.email, otp);
    } catch (mailErr) {
      console.error('Send OTP email failed:', mailErr);
      await db.query('DELETE FROM password_reset_otps WHERE id = ?', [inserted.insertId]);
      res.status(500).json({
        error: 'Could not send the email. Try again, or ask admin to reset your PIN.',
      });
      return;
    }

    res.json({ message: 'OTP sent to your email. It is valid for 10 minutes.' });
  } catch (err) {
    console.error('Send OTP failed:', err);
    res.status(500).json({ error: 'Could not send the OTP. Please try again.' });
  }
});

// Step 2: the user types the OTP. We only check it here, nothing is changed yet.
app.post('/api/auth/forgot-pin/verify-otp', async (req: Request, res: Response) => {
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const otp = String(req.body?.otp ?? '').trim();

  if (!EMAIL_PATTERN.test(email)) {
    res.status(400).json({ error: 'Enter a valid email address.' });
    return;
  }
  if (!/^\d{6}$/.test(otp)) {
    res.status(400).json({ error: 'OTP must be exactly 6 digits.' });
    return;
  }

  try {
    const [rows] = await db.query<RowDataPacket[]>(
      'SELECT id, account_status FROM users WHERE email = ? LIMIT 1',
      [email]
    );
    const user = rows[0];

    if (!user) {
      res.status(404).json({ error: 'This email is not registered.' });
      return;
    }
    if (user.account_status === 'blocked') {
      res.status(403).json({ error: 'Your account has been blocked by Admin. Contact support.' });
      return;
    }

    const check = await checkResetOtp(user.id, otp);
    if (!check.ok) {
      res.status(check.status).json({ error: check.error });
      return;
    }

    res.json({ message: 'OTP verified. Now set your new PIN.' });
  } catch (err) {
    console.error('Verify OTP failed:', err);
    res.status(500).json({ error: 'Could not verify the OTP. Please try again.' });
  }
});

// Step 3: the user sets their own new PIN
app.post('/api/auth/forgot-pin/reset', async (req: Request, res: Response) => {
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const otp = String(req.body?.otp ?? '').trim();
  const newPin = String(req.body?.newPin ?? '').trim();
  const confirmPin = String(req.body?.confirmPin ?? '').trim();

  if (!EMAIL_PATTERN.test(email)) {
    res.status(400).json({ error: 'Enter a valid email address.' });
    return;
  }
  if (!/^\d{6}$/.test(otp)) {
    res.status(400).json({ error: 'OTP must be exactly 6 digits.' });
    return;
  }
  if (!/^\d{6}$/.test(newPin)) {
    res.status(400).json({ error: 'New PIN must be exactly 6 digits.' });
    return;
  }
  if (isSimplePin(newPin)) {
    res.status(400).json({ error: 'PIN is too simple. Do not use 111111 or 123456.' });
    return;
  }
  if (newPin !== confirmPin) {
    res.status(400).json({ error: 'New PIN and Confirm PIN do not match.' });
    return;
  }

  try {
    const [rows] = await db.query<RowDataPacket[]>(
      'SELECT id, email, pin_hash, account_status FROM users WHERE email = ? LIMIT 1',
      [email]
    );
    const user = rows[0];

    if (!user) {
      res.status(404).json({ error: 'This email is not registered.' });
      return;
    }
    if (user.account_status === 'blocked') {
      res.status(403).json({ error: 'Your account has been blocked by Admin. Contact support.' });
      return;
    }

    // The OTP is checked again, so nobody can skip step 2
    const check = await checkResetOtp(user.id, otp);
    if (!check.ok) {
      res.status(check.status).json({ error: check.error });
      return;
    }

    // The new PIN must be different from the old PIN
    if (await bcrypt.compare(newPin, user.pin_hash)) {
      res.status(400).json({ error: 'New PIN must be different from your old PIN.' });
      return;
    }

    const pinHash = await bcrypt.hash(newPin, 10);

    // Save the PIN, clear any lock, and log out the old device
    await db.query(
      `UPDATE users
       SET pin_hash = ?, must_change_pin = 0, failed_login_attempts = 0,
           locked_until = NULL, active_device_id = NULL
       WHERE id = ?`,
      [pinHash, user.id]
    );

    // The OTP can be used only once
    await db.query('UPDATE password_reset_otps SET used = 1 WHERE user_id = ?', [user.id]);

    // An open admin request for this user is no longer needed
    await db.query(
      "UPDATE pin_reset_requests SET status = 'done', handled_at = NOW() WHERE user_id = ? AND status = 'open'",
      [user.id]
    );

    // Confirmation email. If it fails, the PIN is still changed.
    try {
      await sendPinChangedEmail(user.email);
    } catch (mailErr) {
      console.error('PIN changed email failed:', mailErr);
    }

    res.json({ message: 'PIN changed. Please log in with your new PIN.' });
  } catch (err) {
    console.error('Reset PIN with OTP failed:', err);
    res.status(500).json({ error: 'Could not reset the PIN. Please try again.' });
  }
});

// ---------------------------------------------------------------------------
// Offers (user side)
// ---------------------------------------------------------------------------

// Dropdown values + the user's level and limit
// app.get('/api/offers/options', requireUser, (_req: Request, res: Response) => {
//   const isSubscriber = res.locals.isSubscriber as boolean;
//   res.json({
//     ...OFFER_OPTIONS,
//     isSubscriber,
//     offerLimit: isSubscriber ? SUBSCRIBER_OFFER_LIMIT : FREE_OFFER_LIMIT,
//   });
// });
// Dropdown values + the user's plan and limits
app.get('/api/offers/options', requireUser, async (_req: Request, res: Response) => {
  const plan = res.locals.plan as PlanInfo;
  const choices = await plasticChoices().catch(() => OFFER_OPTIONS);
  res.json({
    ...OFFER_OPTIONS,
    polymers: choices.polymers,
    productForms: choices.productForms,
    grades: choices.grades,
    validDays: plan.validityOptions,
    isSubscriber: res.locals.isSubscriber,
    offerLimit: plan.activeOfferLimit,
    canPost: plan.features.post_offers === true,
    photosPerOffer: plan.photosPerOffer,
    planName: plan.name,
  });
});


// Offers list (SRD 6.1 and 6.2). What is shown depends on the plan's checkboxes.
app.get('/api/offers', requireUser, async (req: Request, res: Response) => {
  const plan = res.locals.plan as PlanInfo;
  const userId = res.locals.userId as number;

  if (plan.features.see_offers !== true) {
    res.status(403).json({ error: 'Your plan does not include viewing offers. Upgrade your plan.' });
    return;
  }

  const where: string[] = [
    "o.status = 'active'",
    'o.valid_until > NOW()',
    "u.account_status = 'active'",
  ];
  const params: any[] = [];

  const type = String(req.query.type ?? '');
  if (type === 'buy' || type === 'sell') {
    where.push('o.offer_type = ?');
    params.push(type);
  }

  const category = String(req.query.category ?? '');
if (category === 'plastic' || category === 'other') {
  where.push('o.category = ?');
  params.push(category);
}

  const search = String(req.query.search ?? '').trim().slice(0, 50);
  if (search) {
    where.push('(o.polymer LIKE ? OR o.grade LIKE ? OR o.city LIKE ? OR o.product_name LIKE ?)');
    const like = `%${search}%`;
    params.push(like, like, like, like);
  }
  for (const [key, col] of [
    ['polymer', 'o.polymer'],
    ['productForm', 'o.product_form'],
    ['grade', 'o.grade'],
    ['colour', 'o.colour'],
    ['state', 'o.state'],
    ['city', 'o.city'],
  ] as const) {
    const v = String(req.query[key] ?? '').trim();
    if (v) {
      where.push(`${col} = ?`);
      params.push(v);
    }
  }

  try {

        const prefs = (await getUserPrefs(userId)).map((p) => p.toLowerCase());
    if (prefs.length > 0) {
      where.push(
        `((COALESCE(o.category, 'plastic') <> 'other' AND LOWER(TRIM(o.polymer)) IN (?))
          OR (o.category = 'other' AND LOWER(TRIM(o.product_name)) IN (?)))`
      );
      params.push(prefs, prefs);
    }
    
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT o.id, o.user_id, o.offer_type, o.category, o.product_name, o.product_type,
              o.polymer, o.product_form, o.grade, o.colour,
              o.quantity, o.unit, o.price_per_kg, o.negotiable, o.city, o.state,
              o.created_at, o.valid_until,
              (SELECT COUNT(*) FROM offer_photos op WHERE op.offer_id = o.id) AS photo_count,
              (SELECT op.id FROM offer_photos op WHERE op.offer_id = o.id
               ORDER BY op.sort_order, op.id LIMIT 1) AS first_photo_id,
              u.firm_name, u.verification_status,
              (u.plan_expires_at > NOW()) AS poster_is_subscriber
       FROM offers o
       JOIN users u ON u.id = o.user_id
       WHERE ${where.join(' AND ')}
       ORDER BY o.created_at DESC
       LIMIT 100`,
      params
    );

    const canPrice = plan.features.see_price === true;
    const canName = plan.features.see_poster_name === true;
    const canBadge = plan.features.see_verified_badge === true;

      // All photo ids of these offers in one query
    const photosByOffer: Record<number, number[]> = {};
    if (rows.length > 0) {
      const [photoRows] = await db.query<RowDataPacket[]>(
        'SELECT id, offer_id FROM offer_photos WHERE offer_id IN (?) ORDER BY sort_order, id',
        [rows.map((r) => r.id)]
      );
      for (const p of photoRows) {
        (photosByOffer[Number(p.offer_id)] ??= []).push(Number(p.id));
      }
    }

    const offers = rows.map((r) => ({
      id: r.id,
      category: r.category,
      productName: r.product_name,
      productType: r.product_type,
      offerType: r.offer_type,
      polymer: r.polymer,
      productForm: r.product_form,
      grade: r.grade,
      colour: r.colour,
      quantity: Number(r.quantity),
      unit: r.unit,
      pricePerKg: canPrice && r.price_per_kg !== null ? Number(r.price_per_kg) : null,
      priceHidden: !canPrice && !r.negotiable,
      negotiable: !!r.negotiable,
      city: r.city,
      state: r.state,
      postedAt: r.created_at,
      validUntil: r.valid_until,
      isMine: r.user_id === userId,
      photoIds: photosByOffer[r.id] ?? [],
      photoCount: Number(r.photo_count),
      firstPhotoId: r.first_photo_id ?? null,
      posterIsSubscriber: !!r.poster_is_subscriber,
      poster: canName
        ? { firmName: r.firm_name, verified: canBadge && r.verification_status === 'approved' }
        : null,
    }));

    res.json({
      offers,
      isSubscriber: res.locals.isSubscriber,
      planName: plan.name,
      features: plan.features,
    });
  } catch (err) {
    console.error('List offers failed:', err);
    res.status(500).json({ error: 'Could not load offers.' });
  }
});

// Post an offer (SRD 7.1)
app.post('/api/offers', requireUser, async (req: Request, res: Response) => {
  const b = req.body ?? {};
  const isSubscriber = res.locals.isSubscriber as boolean;
  const userId = res.locals.userId as number;
  const plan = res.locals.plan as PlanInfo;
if (plan.features.post_offers !== true) {
  res.status(403).json({ error: 'Your plan does not allow posting offers. Upgrade your plan.' });
  return;
}

  const offerType = String(b.offerType ?? '');
  const polymer = String(b.polymer ?? '');
  const productForm = String(b.productForm ?? '');
  const grade = String(b.grade ?? '');
  const colour = String(b.colour ?? '');
  const state = String(b.state ?? '').trim();
  const city = String(b.city ?? '').trim();
  const quantity = String(b.quantity ?? '').trim();
  const unit = String(b.unit ?? '');
  const negotiable = b.negotiable === true;
  const price = String(b.price ?? '').trim();
  const deliveryTerms = String(b.deliveryTerms ?? '');
  const paymentTerms = String(b.paymentTerms ?? '').trim();
  const qualityNotes = String(b.qualityNotes ?? '').trim();
  const validDays = Number(b.validDays);

  const fail = (error: string) => res.status(400).json({ error });
  const choices = await plasticChoices().catch(() => OFFER_OPTIONS);

  if (offerType !== 'buy' && offerType !== 'sell') return fail('Choose Buy or Sell.');
  if (!choices.polymers.includes(polymer)) return fail('Choose a polymer.');
  if (!choices.productForms.includes(productForm)) return fail('Choose a product form.');
  if (!choices.grades.includes(grade)) return fail('Choose a grade.');
  if (!OFFER_OPTIONS.colours.includes(colour)) return fail('Choose a colour.');
  if (!state || !city) return fail('State and city are required.');
  if (!/^\d+(\.\d{1,2})?$/.test(quantity) || Number(quantity) <= 0) {
    return fail('Quantity must be more than 0, with up to 2 decimals.');
  }
  if (!OFFER_OPTIONS.units.includes(unit)) return fail('Choose kg or tonne.');
  if (!negotiable) {
    if (!/^\d+(\.\d{1,2})?$/.test(price) || Number(price) <= 0) {
      return fail('Price must be more than 0, or tick Negotiable.');
    }
  }
  if (!OFFER_OPTIONS.deliveryTerms.includes(deliveryTerms)) return fail('Choose delivery terms.');
  if (paymentTerms.length > 100) return fail('Payment terms: up to 100 characters.');
  if (qualityNotes.length > 300) return fail('Quality notes: up to 300 characters.');
  if (hasContactInfo(paymentTerms) || hasContactInfo(qualityNotes)) {
    return fail('Do not type phone numbers or email addresses in the notes.');
  }
 if (!plan.validityOptions.includes(validDays)) return fail('Choose how long the offer is valid.');

  try {
   const limit = plan.activeOfferLimit; 
    const [counts] = await db.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS n FROM offers
       WHERE user_id = ? AND status IN ('active', 'under_review') AND valid_until > NOW()`,
      [userId]
    );
    if (Number(counts[0].n) >= limit) {
      res.status(403).json({ error: 'Offer limit reached. Upgrade your plan.' });
      return;
    }

    const [result] = await db.query<ResultSetHeader>(
      `INSERT INTO offers
         (user_id, offer_type, polymer, product_form, grade, colour, state, city,
          quantity, unit, price_per_kg, negotiable, delivery_terms, payment_terms,
          quality_notes, valid_until)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? DAY))`,
      [
        userId, offerType, polymer, productForm, grade, colour, state, city,
        quantity, unit, negotiable ? null : price, negotiable ? 1 : 0, deliveryTerms,
        paymentTerms || null, qualityNotes || null, validDays,
      ]
    );
    sendNewOfferPush(userId, offerType, polymer, city, result.insertId);

    res.status(201).json({
      message: 'Offer posted',
      id: result.insertId,
      // SRD 7.0.4
      note: isSubscriber
        ? null
        : 'Your name and number are hidden. Subscribe so that buyers can contact you.',
    });
  } catch (err) {
    console.error('Post offer failed:', err);
    res.status(500).json({ error: 'Could not post the offer. Please try again.' });
  }
});

// My posts (SRD 8)
// app.get('/api/my-offers', requireUser, async (_req: Request, res: Response) => {
//   try {
//     const [rows] = await db.query<RowDataPacket[]>(
//       `SELECT id, offer_type, polymer, product_form, grade, colour, quantity, unit,
//               price_per_kg, negotiable, city, state, created_at, valid_until, views, contact_taps,
//               CASE WHEN status = 'active' AND valid_until <= NOW() THEN 'expired' ELSE status END AS display_status
//        FROM offers
//        WHERE user_id = ?
//        ORDER BY created_at DESC
//        LIMIT 100`,
//       [res.locals.userId]
//     );

//     res.json({
//       isSubscriber: res.locals.isSubscriber,
//       offers: rows.map((r) => ({
//         id: r.id,
//         offerType: r.offer_type,
//         polymer: r.polymer,
//         productForm: r.product_form,
//         grade: r.grade,
//         colour: r.colour,
//         quantity: Number(r.quantity),
//         unit: r.unit,
//         pricePerKg: r.price_per_kg === null ? null : Number(r.price_per_kg),
//         negotiable: !!r.negotiable,
//         city: r.city,
//         state: r.state,
//         postedAt: r.created_at,
//         validUntil: r.valid_until,
//         status: r.display_status,
//         views: r.views,
//         contactTaps: r.contact_taps,
//       })),
//     });
//   } catch (err) {
//     console.error('My offers failed:', err);
//     res.status(500).json({ error: 'Could not load your offers.' });
//   }
// });

// My posts (SRD 8)
app.get('/api/my-offers', requireUser, async (_req: Request, res: Response) => {
  const plan = res.locals.plan as PlanInfo;
  const canPrice = plan.features.see_price === true;

  try {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT id, offer_type, category, product_name, product_type, polymer, product_form, grade, colour,
              quantity, unit, price_per_kg, negotiable, delivery_terms, payment_terms, quality_notes,
              city, state, created_at, valid_until, views, contact_taps,
              CASE WHEN status = 'active' AND valid_until <= NOW() THEN 'expired' ELSE status END AS display_status
       FROM offers
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 100`,
      [res.locals.userId]
    );

    res.json({
      isSubscriber: res.locals.isSubscriber,
      planName: plan.name,
      features: plan.features,
      offers: rows.map((r) => ({
        id: r.id,
        category: r.category,
        productName: r.product_name,
        productType: r.product_type,
        offerType: r.offer_type,
        polymer: r.polymer,
        productForm: r.product_form,
        grade: r.grade,
        colour: r.colour,
        quantity: Number(r.quantity),
        unit: r.unit,
        pricePerKg: canPrice && r.price_per_kg !== null ? Number(r.price_per_kg) : null,
        priceForEdit: r.price_per_kg === null ? null : Number(r.price_per_kg),
        priceHidden: !canPrice && !r.negotiable,
        negotiable: !!r.negotiable,
        deliveryTerms: r.delivery_terms,
        paymentTerms: r.payment_terms,
        qualityNotes: r.quality_notes,
        city: r.city,
        state: r.state,
        postedAt: r.created_at,
        validUntil: r.valid_until,
        status: r.display_status,
        views: r.views,
        contactTaps: r.contact_taps,
      })),
    });
  } catch (err) {
    console.error('My offers failed:', err);
    res.status(500).json({ error: 'Could not load your offers.' });
  }
});


// Offer details (SRD 6.3). What is shown depends on the plan's checkboxes.
app.get('/api/offers/:id', requireUser, async (req: Request, res: Response) => {
  const plan = res.locals.plan as PlanInfo;
  const userId = res.locals.userId as number;

  try {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT o.*, u.firm_name, u.mobile, u.city AS poster_city, u.verification_status,
              u.created_at AS member_since,
              (u.plan_expires_at > NOW()) AS poster_is_subscriber
       FROM offers o
       JOIN users u ON u.id = o.user_id
       WHERE o.id = ?
       LIMIT 1`,
      [req.params.id]
    );
    const r = rows[0];
    const mine = r && r.user_id === userId;

    if (!r || (!mine && (r.status !== 'active' || new Date(r.valid_until).getTime() <= Date.now()))) {
      res.status(404).json({ error: 'Offer not found.' });
      return;
    }
    if (!mine && plan.features.see_offers !== true) {
      res.status(403).json({ error: 'Your plan does not include viewing offers. Upgrade your plan.' });
      return;
    }

    if (!mine) {
      await db.query('UPDATE offers SET views = views + 1 WHERE id = ?', [r.id]);
    }

    const canPrice = plan.features.see_price === true;
    const canName = plan.features.see_poster_name === true;
    const canPhone = plan.features.see_poster_phone === true;
    const canBadge = plan.features.see_verified_badge === true;
    const showPoster = !mine && (canName || canPhone);

    const [photoRows] = await db.query<RowDataPacket[]>(
      'SELECT id FROM offer_photos WHERE offer_id = ? ORDER BY sort_order, id',
      [r.id]
    );

    res.json({
      offer: {
        id: r.id,
        category: r.category,
        productName: r.product_name,
        productType: r.product_type,
        offerType: r.offer_type,
        polymer: r.polymer,
        productForm: r.product_form,
        grade: r.grade,
        colour: r.colour,
        state: r.state,
        city: r.city,
        quantity: Number(r.quantity),
        unit: r.unit,
        pricePerKg: canPrice && r.price_per_kg !== null ? Number(r.price_per_kg) : null,
        priceHidden: !canPrice && !r.negotiable,
        negotiable: !!r.negotiable,
        deliveryTerms: r.delivery_terms,
        paymentTerms: r.payment_terms,
        qualityNotes: r.quality_notes,
        postedAt: r.created_at,
        validUntil: r.valid_until,
        isMine: !!mine,
        photoIds: photoRows.map((p) => Number(p.id)),        isSubscriber: res.locals.isSubscriber,
        posterIsSubscriber: !!r.poster_is_subscriber,
        canCall: !mine && canPhone && plan.features.call_button === true,
        canWhatsapp: !mine && canPhone && plan.features.whatsapp_button === true,
        planName: plan.name,
        poster: showPoster
          ? {
              firmName: canName ? r.firm_name : null,
              city: canName ? r.poster_city : null,
              verified: canBadge && r.verification_status === 'approved',
              memberSince: canName ? r.member_since : null,
              mobile: canPhone ? r.mobile : null,
            }
          : null,
      },
    });
  } catch (err) {
    console.error('Offer details failed:', err);
    res.status(500).json({ error: 'Could not load the offer.' });
  }
});

// ---------------------------------------------------------------------------
// Other-product offers (any product, free text)
// ---------------------------------------------------------------------------
function checkOtherOfferInput(b: any) {
  const offerType = String(b.offerType ?? '');
  const productName = String(b.productName ?? '').trim();
  const productType = String(b.productType ?? '').trim();
  const state = String(b.state ?? '').trim();
  const city = String(b.city ?? '').trim();
  const quantity = String(b.quantity ?? '').trim();
  const unit = String(b.unit ?? '');
  const negotiable = b.negotiable === true;
  const price = String(b.price ?? '').trim();
  const deliveryTerms = String(b.deliveryTerms ?? '');
  const paymentTerms = String(b.paymentTerms ?? '').trim();
  const qualityNotes = String(b.qualityNotes ?? '').trim();

  if (offerType !== 'buy' && offerType !== 'sell') return { error: 'Choose Buy or Sell.' } as const;
  if (productName.length < 3 || productName.length > 60) return { error: 'Product name must be 3 to 60 characters.' } as const;
  if (productType.length > 60) return { error: 'Product type: up to 60 characters.' } as const;
  if (!state || !city) return { error: 'State and city are required.' } as const;
  if (!/^\d+(\.\d{1,2})?$/.test(quantity) || Number(quantity) <= 0) {
    return { error: 'Quantity must be more than 0, with up to 2 decimals.' } as const;
  }
  if (!OFFER_OPTIONS.units.includes(unit)) return { error: 'Choose kg or tonne.' } as const;
  if (!negotiable && (!/^\d+(\.\d{1,2})?$/.test(price) || Number(price) <= 0)) {
    return { error: 'Price must be more than 0, or tick Negotiable.' } as const;
  }
  if (!OFFER_OPTIONS.deliveryTerms.includes(deliveryTerms)) return { error: 'Choose delivery terms.' } as const;
  if (paymentTerms.length > 100) return { error: 'Payment terms: up to 100 characters.' } as const;
  if (qualityNotes.length > 300) return { error: 'Quality notes: up to 300 characters.' } as const;
  if ([productName, productType, paymentTerms, qualityNotes].some((t) => hasContactInfo(t))) {
    return { error: 'Do not type phone numbers or email addresses in the text.' } as const;
  }

  return {
    data: {
      offerType, productName, productType: productType || null, state, city,
      quantity: Number(quantity), unit, negotiable,
      price: negotiable ? null : Number(price),
      deliveryTerms, paymentTerms: paymentTerms || null, qualityNotes: qualityNotes || null,
    },
  } as const;
}

// Post an "other product" offer. It uses the same plan limit as plastic offers.
app.post('/api/offers/other', requireUser, async (req: Request, res: Response) => {
  const plan = res.locals.plan as PlanInfo;
  const userId = res.locals.userId as number;

  if (plan.features.post_offers !== true) {
    res.status(403).json({ error: 'Your plan does not allow posting offers. Upgrade your plan.' });
    return;
  }
  const checked = checkOtherOfferInput(req.body ?? {});
  if ('error' in checked) {
    res.status(400).json({ error: checked.error });
    return;
  }
  const d = checked.data;
  const validDays = Number(req.body?.validDays);
  if (!plan.validityOptions.includes(validDays)) {
    res.status(400).json({ error: 'Choose how long the offer is valid.' });
    return;
  }

  try {
    const [counts] = await db.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS n FROM offers
       WHERE user_id = ? AND status IN ('active', 'under_review') AND valid_until > NOW()`,
      [userId]
    );
    if (Number(counts[0].n) >= plan.activeOfferLimit) {
      res.status(403).json({ error: 'Offer limit reached. Upgrade your plan.' });
      return;
    }

    const [result] = await db.query<ResultSetHeader>(
      `INSERT INTO offers
         (user_id, category, offer_type, product_name, product_type, state, city, quantity, unit,
          price_per_kg, negotiable, delivery_terms, payment_terms, quality_notes, valid_until)
       VALUES (?, 'other', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? DAY))`,
      [
        userId, d.offerType, d.productName, d.productType, d.state, d.city, d.quantity, d.unit,
        d.price, d.negotiable ? 1 : 0, d.deliveryTerms, d.paymentTerms, d.qualityNotes, validDays,
      ]
    );

        sendNewOfferPush(userId, d.offerType, d.productName, d.city, result.insertId);
    res.status(201).json({
      message: 'Offer posted',
      id: result.insertId,
      note: res.locals.isSubscriber
        ? null
        : 'Your name and number are hidden. Subscribe so that buyers can contact you.',
    });
  } catch (err) {
    console.error('Post other offer failed:', err);
    res.status(500).json({ error: 'Could not post the offer. Please try again.' });
  }
});

// Edit my own offer (plastic or other). Stays live at once. Validity is changed by Renew.
app.put('/api/offers/:id', requireUser, async (req: Request, res: Response) => {
  const b = req.body ?? {};
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      "SELECT id, category FROM offers WHERE id = ? AND user_id = ? AND status <> 'removed' LIMIT 1",
      [req.params.id, res.locals.userId]
    );
    const offer = rows[0];
    if (!offer) {
      res.status(404).json({ error: 'Offer not found.' });
      return;
    }

    if (offer.category === 'other') {
      const checked = checkOtherOfferInput(b);
      if ('error' in checked) {
        res.status(400).json({ error: checked.error });
        return;
      }
      const d = checked.data;
      await db.query(
        `UPDATE offers
         SET offer_type = ?, product_name = ?, product_type = ?, state = ?, city = ?,
             quantity = ?, unit = ?, price_per_kg = ?, negotiable = ?, delivery_terms = ?,
             payment_terms = ?, quality_notes = ?
         WHERE id = ?`,
        [
          d.offerType, d.productName, d.productType, d.state, d.city, d.quantity, d.unit,
          d.price, d.negotiable ? 1 : 0, d.deliveryTerms, d.paymentTerms, d.qualityNotes, offer.id,
        ]
      );
    } else {
      const offerType = String(b.offerType ?? '');
      const polymer = String(b.polymer ?? '');
      const productForm = String(b.productForm ?? '');
      const grade = String(b.grade ?? '');
      const colour = String(b.colour ?? '');
      const state = String(b.state ?? '').trim();
      const city = String(b.city ?? '').trim();
      const quantity = String(b.quantity ?? '').trim();
      const unit = String(b.unit ?? '');
      const negotiable = b.negotiable === true;
      const price = String(b.price ?? '').trim();
      const deliveryTerms = String(b.deliveryTerms ?? '');
      const paymentTerms = String(b.paymentTerms ?? '').trim();
      const qualityNotes = String(b.qualityNotes ?? '').trim();

      const fail = (error: string) => res.status(400).json({ error });
      const choices = await plasticChoices().catch(() => OFFER_OPTIONS);
      if (offerType !== 'buy' && offerType !== 'sell') return fail('Choose Buy or Sell.');
      if (!OFFER_OPTIONS.polymers.includes(polymer)) return fail('Choose a polymer.');
      if (!OFFER_OPTIONS.productForms.includes(productForm)) return fail('Choose a product form.');
      if (!OFFER_OPTIONS.grades.includes(grade)) return fail('Choose a grade.');
      if (!OFFER_OPTIONS.colours.includes(colour)) return fail('Choose a colour.');
      if (!state || !city) return fail('State and city are required.');
      if (!/^\d+(\.\d{1,2})?$/.test(quantity) || Number(quantity) <= 0) {
        return fail('Quantity must be more than 0, with up to 2 decimals.');
      }
      if (!OFFER_OPTIONS.units.includes(unit)) return fail('Choose kg or tonne.');
      if (!negotiable && (!/^\d+(\.\d{1,2})?$/.test(price) || Number(price) <= 0)) {
        return fail('Price must be more than 0, or tick Negotiable.');
      }
      if (!OFFER_OPTIONS.deliveryTerms.includes(deliveryTerms)) return fail('Choose delivery terms.');
      if (paymentTerms.length > 100) return fail('Payment terms: up to 100 characters.');
      if (qualityNotes.length > 300) return fail('Quality notes: up to 300 characters.');
      if (hasContactInfo(paymentTerms) || hasContactInfo(qualityNotes)) {
        return fail('Do not type phone numbers or email addresses in the notes.');
      }

      await db.query(
        `UPDATE offers
         SET offer_type = ?, polymer = ?, product_form = ?, grade = ?, colour = ?, state = ?,
             city = ?, quantity = ?, unit = ?, price_per_kg = ?, negotiable = ?,
             delivery_terms = ?, payment_terms = ?, quality_notes = ?
         WHERE id = ?`,
        [
          offerType, polymer, productForm, grade, colour, state, city, quantity, unit,
          negotiable ? null : price, negotiable ? 1 : 0, deliveryTerms,
          paymentTerms || null, qualityNotes || null, offer.id,
        ]
      );
    }
    res.json({ message: 'Offer updated.' });
  } catch (err) {
    console.error('Edit offer failed:', err);
    res.status(500).json({ error: 'Could not update the offer.' });
  }
});

// Delete my own offer permanently. Who deleted it is saved in the audit log.
app.delete('/api/offers/:id', requireUser, async (req: Request, res: Response) => {
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT o.id, o.category, o.polymer, o.product_name, u.firm_name, u.mobile
       FROM offers o JOIN users u ON u.id = o.user_id
       WHERE o.id = ? AND o.user_id = ? LIMIT 1`,
      [req.params.id, res.locals.userId]
    );
    const o = rows[0];
    if (!o) {
      res.status(404).json({ error: 'Offer not found.' });
      return;
    }
       // Remember the photo files first. The photo rows are removed together with the offer.
    const [photoRows] = await db.query<RowDataPacket[]>(
      'SELECT file_name FROM offer_photos WHERE offer_id = ?',
      [o.id]
    );
    await db.query('DELETE FROM offers WHERE id = ?', [o.id]);
    deletePhotoFiles(photoRows.map((p) => String(p.file_name)));
    addAuditLog(
      `User deleted offer #${o.id} (${o.category === 'other' ? o.product_name : o.polymer})`,
      `${o.firm_name} (${o.mobile})`,
      'User'
    );
    res.json({ message: 'Offer deleted.' });
  } catch (err) {
    console.error('Delete offer failed:', err);
    res.status(500).json({ error: 'Could not delete the offer.' });
  }
});

// Remove my own offer (SRD 8.4)


// ---------------------------------------------------------------------------
// Offer photos
// ---------------------------------------------------------------------------
const OFFER_PHOTO_DIR = path.resolve(process.cwd(), 'uploads/offers');
fs.mkdirSync(OFFER_PHOTO_DIR, { recursive: true });

const OFFER_PHOTO_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png']);
const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB

const offerPhotoUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, OFFER_PHOTO_DIR),
    filename: (_req, file, cb) => {
      const ext = file.mimetype === 'image/png' ? '.png' : '.jpg';
      cb(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`);
    },
  }),
  limits: { fileSize: MAX_PHOTO_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (OFFER_PHOTO_MIME.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPG or PNG photos up to 5 MB are allowed.'));
    }
  },
});

async function ensureOfferPhotosTable() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS offer_photos (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      offer_id INT UNSIGNED NOT NULL,
      file_name VARCHAR(100) NOT NULL,
      sort_order INT NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_op_offer (offer_id, sort_order),
      CONSTRAINT fk_op_offer FOREIGN KEY (offer_id) REFERENCES offers(id) ON DELETE CASCADE
    ) ENGINE=InnoDB
  `);
}
ensureOfferPhotosTable().catch((err) => console.error('offer_photos setup failed:', err));

// Removes saved photo files from the server folder (the rows go with the offer)
function deletePhotoFiles(fileNames: string[]) {
  for (const name of fileNames) {
    fs.unlink(path.resolve(OFFER_PHOTO_DIR, path.basename(String(name))), () => {});
  }
}

// Add one photo to my own offer (checks the plan limit)
app.post('/api/offers/:id/photos', requireUser, (req: Request, res: Response) => {
  offerPhotoUpload.single('photo')(req, res, async (uploadErr: any) => {
    const file = req.file;
    const removeFile = () => {
      if (file) fs.unlink(file.path, () => {});
    };

    if (uploadErr) {
      const message =
        uploadErr.code === 'LIMIT_FILE_SIZE'
          ? 'Each photo must be 5 MB or smaller.'
          : uploadErr.message || 'Could not upload the photo.';
      res.status(400).json({ error: message });
      return;
    }
    if (!file) {
      res.status(400).json({ error: 'Choose a photo to upload.' });
      return;
    }

    try {
      const plan = res.locals.plan as PlanInfo;
      const userId = res.locals.userId as number;

      if (plan.photosPerOffer <= 0) {
        removeFile();
        res.status(403).json({ error: 'Your plan does not include photos. Upgrade your plan.' });
        return;
      }

      const [offers] = await db.query<RowDataPacket[]>(
        "SELECT id FROM offers WHERE id = ? AND user_id = ? AND status <> 'removed' LIMIT 1",
        [req.params.id, userId]
      );
      const offer = offers[0];
      if (!offer) {
        removeFile();
        res.status(404).json({ error: 'Offer not found.' });
        return;
      }

      const [counts] = await db.query<RowDataPacket[]>(
        'SELECT COUNT(*) AS n FROM offer_photos WHERE offer_id = ?',
        [offer.id]
      );
      const already = Number(counts[0].n);
      if (already >= plan.photosPerOffer) {
        removeFile();
        res.status(403).json({
          error: `Photo limit reached (${plan.photosPerOffer} per offer on your plan).`,
        });
        return;
      }

      const [ins] = await db.query<ResultSetHeader>(
        'INSERT INTO offer_photos (offer_id, file_name, sort_order) VALUES (?, ?, ?)',
        [offer.id, file.filename, already]
      );
      res.status(201).json({ message: 'Photo added.', id: ins.insertId });
    } catch (err) {
      removeFile();
      console.error('Upload offer photo failed:', err);
      res.status(500).json({ error: 'Could not save the photo.' });
    }
  });
});

// Show one photo. Needs login; other people's photos need the "see offers" permission.
app.get('/api/offer-photos/:photoId', requireUser, async (req: Request, res: Response) => {
  const plan = res.locals.plan as PlanInfo;
  const userId = res.locals.userId as number;
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT p.file_name, o.user_id, o.status, o.valid_until
       FROM offer_photos p
       JOIN offers o ON o.id = p.offer_id
       WHERE p.id = ?
       LIMIT 1`,
      [req.params.photoId]
    );
    const r = rows[0];
    if (!r) {
      res.status(404).json({ error: 'Photo not found.' });
      return;
    }

    const mine = r.user_id === userId;
    const visible = r.status === 'active' && new Date(r.valid_until).getTime() > Date.now();
    if (!mine && (!visible || plan.features.see_offers !== true)) {
      res.status(404).json({ error: 'Photo not found.' });
      return;
    }

    const safeName = path.basename(String(r.file_name));
    const fullPath = path.resolve(OFFER_PHOTO_DIR, safeName);
    if (!fullPath.startsWith(OFFER_PHOTO_DIR + path.sep) || !fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'Photo file is missing.' });
      return;
    }

    res.setHeader('Content-Type', safeName.endsWith('.png') ? 'image/png' : 'image/jpeg');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    fs.createReadStream(fullPath).pipe(res);
  } catch (err) {
    console.error('Show offer photo failed:', err);
    res.status(500).json({ error: 'Could not open the photo.' });
  }
});


app.post('/api/offers/:id/remove', requireUser, async (req: Request, res: Response) => {
  try {
    const [result] = await db.query<ResultSetHeader>(
      `UPDATE offers SET status = 'removed', remove_reason = 'Removed by owner'
       WHERE id = ? AND user_id = ? AND status <> 'removed'`,
      [req.params.id, res.locals.userId]
    );
    if (result.affectedRows === 0) {
      res.status(404).json({ error: 'Offer not found.' });
      return;
    }
    res.json({ message: 'Offer removed.' });
  } catch (err) {
    console.error('Remove offer failed:', err);
    res.status(500).json({ error: 'Could not remove the offer.' });
  }
});


// Contact an offer's poster: records the tap and returns the number (SRD 6.3).
// Needs the Call or WhatsApp checkbox, the phone checkbox, and contacts left this month.
app.post('/api/offers/:id/contact', requireUser, async (req: Request, res: Response) => {
  const plan = res.locals.plan as PlanInfo;
  const channel = req.body?.channel === 'whatsapp' ? 'whatsapp' : 'call';
  const buttonKey = channel === 'whatsapp' ? 'whatsapp_button' : 'call_button';

  if (plan.features[buttonKey] !== true || plan.features.see_poster_phone !== true) {
    res.status(403).json({ error: 'Upgrade your plan to contact.' });
    return;
  }

  try {
    const [used] = await db.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS n FROM offer_contacts
       WHERE user_id = ? AND created_at >= DATE_FORMAT(NOW(), '%Y-%m-01')`,
      [res.locals.userId]
    );
    if (Number(used[0].n) >= plan.contactsPerMonth) {
      res.status(403).json({ error: 'Monthly contact limit reached. Upgrade your plan to contact.' });
      return;
    }

    const [rows] = await db.query<RowDataPacket[]>(
   `SELECT o.id, o.user_id, o.offer_type, o.category, o.product_name, o.polymer, o.quantity, o.unit,
              u.full_name, u.mobile
       FROM offers o
       JOIN users u ON u.id = o.user_id
       WHERE o.id = ? AND o.status = 'active' AND o.valid_until > NOW()
         AND u.account_status = 'active'
       LIMIT 1`,
      [req.params.id]
    );
    const r = rows[0];
    if (!r) {
      res.status(404).json({ error: 'Offer not found.' });
      return;
    }
    if (r.user_id === res.locals.userId) {
      res.status(400).json({ error: 'You cannot contact your own offer.' });
      return;
    }

    await db.query('INSERT INTO offer_contacts (user_id, offer_id, channel) VALUES (?, ?, ?)', [
      res.locals.userId,
      r.id,
      channel,
    ]);
    await db.query('UPDATE offers SET contact_taps = contact_taps + 1 WHERE id = ?', [r.id]);

    res.json({
      mobile: r.mobile,
      name: r.full_name,
      offerType: r.offer_type,
      polymer: r.category === 'other' ? r.product_name : r.polymer,
      quantity: Number(r.quantity),
      unit: r.unit,
    });
  } catch (err) {
    console.error('Contact failed:', err);
    res.status(500).json({ error: 'Could not open the contact.' });
  }
});


// Renew my expired offer (SRD 8.3)
app.post('/api/offers/:id/renew', requireUser, async (req: Request, res: Response) => {
  const plan = res.locals.plan as PlanInfo;
  const validDays = Number(req.body?.validDays);
  if (!plan.validityOptions.includes(validDays)) {
    res.status(400).json({ error: 'Choose how long the offer is valid.' });
    return;
  }

  try {
    const [counts] = await db.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS n FROM offers
       WHERE user_id = ? AND status IN ('active', 'under_review') AND valid_until > NOW()`,
      [res.locals.userId]
    );
    if (Number(counts[0].n) >= plan.activeOfferLimit) {
      res.status(403).json({ error: 'Offer limit reached. Upgrade your plan.' });
      return;
    }

    const [result] = await db.query<ResultSetHeader>(
      `UPDATE offers SET valid_until = DATE_ADD(NOW(), INTERVAL ? DAY)
       WHERE id = ? AND user_id = ? AND status = 'active' AND valid_until <= NOW()`,
      [validDays, req.params.id, res.locals.userId]
    );
    if (result.affectedRows === 0) {
      res.status(404).json({ error: 'Only your expired offers can be renewed.' });
      return;
    }
    res.json({ message: 'Offer renewed.' });
  } catch (err) {
    console.error('Renew failed:', err);
    res.status(500).json({ error: 'Could not renew the offer.' });
  }
});


// Latest user profile with the real plan (the app will use this to refresh)
app.get('/api/me', requireUser, async (_req: Request, res: Response) => {
  const plan = res.locals.plan as PlanInfo;
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT id, full_name, firm_name, business_type, mobile, city, state,
              verification_status, plan_expires_at
       FROM users WHERE id = ? LIMIT 1`,
      [res.locals.userId]
    );
    const u = rows[0];
    res.json({
      user: {
        id: `USR-${u.id}`,
        fullName: u.full_name,
        firmName: u.firm_name,
        role: u.business_type === 'Trader or Supplier' ? 'Trader / Supplier' : u.business_type,
        mobile: u.mobile,
        city: u.city,
        state: u.state,
        plan: plan.isFree ? 'FREE' : 'PRO',
        proExpiresAt: plan.isFree ? null : new Date(u.plan_expires_at).toISOString().slice(0, 10),
        planName: plan.name,
        features: plan.features,
        verified: u.verification_status === 'approved',
        status: 'ACTIVE',
      },
    });
  } catch (err) {
    console.error('Load profile failed:', err);
    res.status(500).json({ error: 'Could not load your profile.' });
  }
});

// ---------------------------------------------------------------------------
// Plans & Fake Razorpay Request (user side)
// ---------------------------------------------------------------------------

// List active plans + user's latest plan request
app.get('/api/plans', requireUser, async (_req: Request, res: Response) => {
  const userId = res.locals.userId as number;
  const currentPlan = res.locals.plan as PlanInfo;

  try {
    const [plans] = await db.query<RowDataPacket[]>(
      `SELECT id, name, description, price, duration_days, active_offer_limit,
              photos_per_offer, offer_validity_options, contacts_per_month,
              is_free, is_active, sort_order
       FROM plans
       WHERE is_active = 1
       ORDER BY sort_order, id`
    );

    const [ticks] = await db.query<RowDataPacket[]>(
      'SELECT plan_id, feature_key, enabled FROM plan_features WHERE enabled = 1'
    );

    const enabledByPlan: Record<number, string[]> = {};
    const featureMapByPlan: Record<number, Record<string, boolean>> = {};
    for (const t of ticks) {
      (enabledByPlan[t.plan_id] ??= []).push(t.feature_key);
      (featureMapByPlan[t.plan_id] ??= {})[t.feature_key] = true;
    }

    const [latestReq] = await db.query<RowDataPacket[]>(
      `SELECT pr.id, pr.plan_id, pr.amount, pr.duration_days, pr.payment_method,
              pr.payment_ref, pr.status, pr.review_note, pr.review_expires_at,
              pr.created_at, pr.reviewed_at, p.name AS plan_name
       FROM plan_requests pr
       JOIN plans p ON p.id = pr.plan_id
       WHERE pr.user_id = ?
       ORDER BY pr.id DESC
       LIMIT 1`,
      [userId]
    );

    res.json({
      currentPlanName: currentPlan.name,
      currentIsFree: currentPlan.isFree,
      latestRequest: latestReq[0] ?? null,
      plans: plans.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        price: Number(p.price),
        durationDays: p.duration_days,
        activeOfferLimit: p.active_offer_limit,
        photosPerOffer: p.photos_per_offer,
        offerValidityOptions: p.offer_validity_options,
        contactsPerMonth: p.contacts_per_month,
        isFree: !!p.is_free,
        enabledFeatures: enabledByPlan[p.id] ?? [],
        features: Object.fromEntries(FEATURE_KEYS.map((k) => [k, !!featureMapByPlan[p.id]?.[k]])),
      })),
    });
  } catch (err) {
    console.error('List user plans failed:', err);
    res.status(500).json({ error: 'Could not load plans.' });
  }
});

// Submit a plan request via fake Razorpay (stays pending up to 1 day for admin approval)
app.post('/api/plan-requests', requireUser, async (req: Request, res: Response) => {
  const userId = res.locals.userId as number;
  const planId = Number(req.body?.planId);
  const rawRef = String(req.body?.paymentRef ?? '').trim();
  const paymentMethod =
    String(req.body?.paymentMethod ?? '').trim() || 'FAKE_RAZORPAY_TEST';

  if (!Number.isInteger(planId) || planId <= 0) {
    res.status(400).json({ error: 'Choose a valid plan.' });
    return;
  }

  try {
    const [pending] = await db.query<RowDataPacket[]>(
      "SELECT id FROM plan_requests WHERE user_id = ? AND status = 'pending' LIMIT 1",
      [userId]
    );
    if (pending.length > 0) {
      res.status(409).json({
        error: 'You already have a plan request pending admin approval (within 1 day).',
      });
      return;
    }

    const [planRows] = await db.query<RowDataPacket[]>(
      `SELECT id, name, price, duration_days, is_free, is_active
       FROM plans
       WHERE id = ? AND is_active = 1
       LIMIT 1`,
      [planId]
    );
    const targetPlan = planRows[0];
    if (!targetPlan) {
      res.status(404).json({ error: 'Selected plan is not available.' });
      return;
    }
    if (targetPlan.is_free) {
      res.status(400).json({ error: 'You are already on the Free plan by default.' });
      return;
    }

    const paymentRef =
      rawRef && /^[A-Za-z0-9_-]{4,60}$/.test(rawRef)
        ? rawRef
        : `pay_fake_${Date.now()}_${crypto.randomInt(1000, 9999)}`;

    const [ins] = await db.query<ResultSetHeader>(
      `INSERT INTO plan_requests
         (user_id, plan_id, amount, duration_days, payment_method, payment_ref,
          status, review_expires_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', DATE_ADD(NOW(), INTERVAL 1 DAY))`,
      [
        userId,
        targetPlan.id,
        Number(targetPlan.price),
        Number(targetPlan.duration_days),
        paymentMethod,
        paymentRef,
      ]
    );

    res.status(201).json({
      message:
        'Fake payment recorded. Your plan request is pending admin approval (up to 1 day) before activation.',
      request: {
        id: ins.insertId,
        planId: targetPlan.id,
        planName: targetPlan.name,
        amount: Number(targetPlan.price),
        durationDays: Number(targetPlan.duration_days),
        paymentMethod,
        paymentRef,
        status: 'pending',
      },
    });
  } catch (err) {
    console.error('Create plan request failed:', err);
    res.status(500).json({ error: 'Could not submit your plan request.' });
  }
});

// ---------------------------------------------------------------------------
// Ads (user side)
// ---------------------------------------------------------------------------
const AD_THEMES = ['green', 'blue', 'orange', 'dark', 'purple'];
const AD_UNITS: Record<string, { sql: string; max: number }> = {
  hour: { sql: 'HOUR', max: 168 },
  day: { sql: 'DAY', max: 90 },
  week: { sql: 'WEEK', max: 52 },
};
const MAX_PENDING_ADS = 3;

// Checks the ad form fields (used by users and by the admin)
function checkAdInput(b: any) {
  const product = String(b.product ?? '').trim();
  const adType = String(b.adType ?? '');
  const quantity = String(b.quantity ?? '').trim();
  const unit = String(b.unit ?? '');
  const negotiable = b.negotiable === true;
  const price = String(b.price ?? '').trim();
  const company = String(b.company ?? '').trim();
  const city = String(b.city ?? '').trim();
  const message = String(b.message ?? '').trim();
  const contact = String(b.contact ?? '').trim();

  if (product.length < 3 || product.length > 60) return { error: 'Product must be 3 to 60 characters.' } as const;
  if (adType !== 'sell' && adType !== 'buy') return { error: 'Choose Sell or Buy.' } as const;
  if (!/^\d+(\.\d{1,2})?$/.test(quantity) || Number(quantity) <= 0) {
    return { error: 'Quantity must be more than 0, with up to 2 decimals.' } as const;
  }
  if (!OFFER_OPTIONS.units.includes(unit)) return { error: 'Choose kg or tonne.' } as const;
  if (!negotiable && (!/^\d+(\.\d{1,2})?$/.test(price) || Number(price) <= 0)) {
    return { error: 'Price must be more than 0, or tick Negotiable.' } as const;
  }
  if (company.length < 2 || company.length > 60) return { error: 'Company name must be 2 to 60 characters.' } as const;
  if (city.length > 40) return { error: 'City: up to 40 characters.' } as const;
  if (message.length > 150) return { error: 'Message: up to 150 characters.' } as const;
  if (hasContactInfo(message)) return { error: 'Do not type phone numbers or emails in the message.' } as const;
  if (!/^\d{10}$/.test(contact)) return { error: 'Contact number must be exactly 10 digits.' } as const;

  return {
    data: {
      product, adType, quantity: Number(quantity), unit, negotiable,
      price: negotiable ? null : Number(price),
      company, city: city || null, message: message || null, contact,
    },
  } as const;
}

// Checks duration + theme chosen by the admin
function checkAdRun(b: any) {
  const unitKey = String(b.durationUnit ?? '');
  const value = Number(b.durationValue);
  const theme = String(b.theme ?? 'green');
  const u = AD_UNITS[unitKey];
  if (!u) return { error: 'Choose hours, days or weeks.' } as const;
  if (!Number.isInteger(value) || value < 1 || value > u.max) {
    return { error: `Duration must be 1 to ${u.max} ${unitKey}s.` } as const;
  }
  if (!AD_THEMES.includes(theme)) return { error: 'Choose a valid colour theme.' } as const;
  return { data: { value, sqlUnit: u.sql, theme } } as const;
}

// User submits an ad (needs the "Run an ad" checkbox). It waits for admin approval.
app.post('/api/ads', requireUser, async (req: Request, res: Response) => {
  const plan = res.locals.plan as PlanInfo;
  const userId = res.locals.userId as number;

  if (plan.features.run_ad !== true) {
    res.status(403).json({ error: 'Your plan does not include running ads. Upgrade your plan.' });
    return;
  }
  const checked = checkAdInput(req.body ?? {});
  if ('error' in checked) {
    res.status(400).json({ error: checked.error });
    return;
  }
  const d = checked.data;

  try {
    const [pending] = await db.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS n FROM ads WHERE user_id = ? AND status = 'pending'",
      [userId]
    );
    if (Number(pending[0].n) >= MAX_PENDING_ADS) {
      res.status(403).json({ error: `You already have ${MAX_PENDING_ADS} ads waiting for approval.` });
      return;
    }

    const [ins] = await db.query<ResultSetHeader>(
      `INSERT INTO ads
         (user_id, product, ad_type, quantity, unit, price, negotiable, company, city, message, contact)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [userId, d.product, d.adType, d.quantity, d.unit, d.price, d.negotiable ? 1 : 0,
       d.company, d.city, d.message, d.contact]
    );
    res.status(201).json({ message: 'Ad submitted. It will go live after admin approval.', id: ins.insertId });
  } catch (err) {
    console.error('Submit ad failed:', err);
    res.status(500).json({ error: 'Could not submit the ad.' });
  }
});

// My ads (deleted ads are hidden from the user)
app.get('/api/ads/mine', requireUser, async (_req: Request, res: Response) => {
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT id, product, ad_type, quantity, unit, price, negotiable, company, city, message,
              contact, theme, status, reject_reason, starts_at, ends_at, created_at,
              CASE WHEN status = 'live' AND ends_at <= NOW() THEN 'ended' ELSE status END AS display_status
       FROM ads
       WHERE user_id = ? AND status <> 'deleted'
       ORDER BY created_at DESC
       LIMIT 50`,
      [res.locals.userId]
    );
    res.json({
      canRunAd: (res.locals.plan as PlanInfo).features.run_ad === true,
      ads: rows.map((r) => ({
        id: r.id, product: r.product, adType: r.ad_type, quantity: Number(r.quantity), unit: r.unit,
        price: r.price === null ? null : Number(r.price), negotiable: !!r.negotiable,
        company: r.company, city: r.city, message: r.message, contact: r.contact, theme: r.theme,
        status: r.display_status, rejectReason: r.reject_reason,
        startsAt: r.starts_at, endsAt: r.ends_at, createdAt: r.created_at,
      })),
    });
  } catch (err) {
    console.error('My ads failed:', err);
    res.status(500).json({ error: 'Could not load your ads.' });
  }
});

// Live ads for the Home carousel (every logged-in user sees them)
app.get('/api/ads/live', requireUser, async (_req: Request, res: Response) => {
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT id, product, ad_type, quantity, unit, price, negotiable, company, city,
              message, contact, theme, is_admin_ad, ends_at
       FROM ads
       WHERE status = 'live' AND starts_at <= NOW() AND ends_at > NOW()
       ORDER BY starts_at DESC
       LIMIT 20`
    );
    res.json({
      ads: rows.map((r) => ({
        id: r.id, product: r.product, adType: r.ad_type, quantity: Number(r.quantity), unit: r.unit,
        price: r.price === null ? null : Number(r.price), negotiable: !!r.negotiable,
        company: r.company, city: r.city, message: r.message, contact: r.contact,
        theme: r.theme, isAdminAd: !!r.is_admin_ad, endsAt: r.ends_at,
      })),
    });
  } catch (err) {
    console.error('Live ads failed:', err);
    res.status(500).json({ error: 'Could not load ads.' });
  }
});

// Get current verification status & latest request
app.get('/api/verification/me', requireUser, async (_req: Request, res: Response) => {
  try {
    const userId = res.locals.userId as number;
    const [uRows] = await db.query<RowDataPacket[]>(
      'SELECT verification_status, business_type FROM users WHERE id = ? LIMIT 1',
      [userId]
    );
    const [reqRows] = await db.query<RowDataPacket[]>(
      `SELECT id, gstin, pan, address, pin_code, status, rejection_reason, submitted_at, reviewed_at
       FROM verification_requests
       WHERE user_id = ?
       ORDER BY id DESC
       LIMIT 1`,
      [userId]
    );

    res.json({
      verificationStatus: uRows[0]?.verification_status ?? 'not_submitted',
      businessType: uRows[0]?.business_type ?? 'Recycler',
      latestRequest: reqRows[0] ?? null,
    });
  } catch (err) {
    console.error('Get verification status failed:', err);
    res.status(500).json({ error: 'Could not load verification status.' });
  }
});

// Submit verification details + documents (SRD 1.2)
// Submit verification details only (GSTIN optional; PAN, Address, Pin Code required)
app.post('/api/verification', requireUser, async (req: Request, res: Response) => {
  const userId = res.locals.userId as number;
  const gstin = String(req.body?.gstin ?? '').trim().toUpperCase();
  const pan = String(req.body?.pan ?? '').trim().toUpperCase();
  const address = String(req.body?.address ?? '').trim();
  const pinCode = String(req.body?.pinCode ?? '').trim();

  if (gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(gstin)) {
    res.status(400).json({ error: 'Enter a valid 15-character GSTIN.' });
    return;
  }
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(pan)) {
    res.status(400).json({ error: 'Enter a valid 10-character PAN (e.g., ABCDE1234F).' });
    return;
  }
  if (address.length < 3 || address.length > 100) {
    res.status(400).json({ error: 'Address must be 3 to 100 characters.' });
    return;
  }
  if (!/^\d{6}$/.test(pinCode)) {
    res.status(400).json({ error: 'Pin code must be exactly 6 digits.' });
    return;
  }

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    const [pendingRows] = await conn.query<RowDataPacket[]>(
      "SELECT id FROM verification_requests WHERE user_id = ? AND status = 'pending' LIMIT 1",
      [userId]
    );
    if (pendingRows.length > 0) {
      await conn.rollback();
      res.status(409).json({ error: 'You already have a verification request under review.' });
      return;
    }

    const [reqResult] = await conn.query<ResultSetHeader>(
      `INSERT INTO verification_requests (user_id, gstin, pan, address, pin_code, status)
       VALUES (?, ?, ?, ?, ?, 'pending')`,
      [userId, gstin || null, pan, address, pinCode]
    );

    await conn.query(
      "UPDATE users SET verification_status = 'pending' WHERE id = ?",
      [userId]
    );

    await conn.commit();
    res.status(201).json({
      message: 'Verification submitted. Your details are under review.',
      requestId: reqResult.insertId,
      verificationStatus: 'pending',
    });
  } catch (err) {
    await conn.rollback();
    console.error('Submit verification failed:', err);
    res.status(500).json({ error: 'Could not submit verification.' });
  } finally {
    conn.release();
  }
});



// Rates list (SRD 5). Users without "see all rates" get only the rows marked "show to Free".
app.get('/api/rates', requireUser, async (_req: Request, res: Response) => {
  const plan = res.locals.plan as PlanInfo;
  const seeAll = plan.features.see_all_rates === true;
    const userId = res.locals.userId as number;

  try {
    const prefs = (await getUserPrefs(userId)).map((p) => p.toLowerCase());
    const prefSql = prefs.length > 0 ? 'AND LOWER(TRIM(polymer)) IN (?)' : '';
    const prefParams = prefs.length > 0 ? [prefs] : [];
    
   const [rows] = await db.query<RowDataPacket[]>(
      `SELECT id, category, unit, polymer, product_form, grade, current_rate, previous_rate, updated_at
       FROM rate_items
       WHERE active = 1 AND current_rate IS NOT NULL ${seeAll ? '' : 'AND show_to_free = 1'} ${prefSql}
       ORDER BY polymer, product_form, grade`,
      prefParams
    );

    let lockedCount = 0;
    if (!seeAll) {
      const [c] = await db.query<RowDataPacket[]>(
        `SELECT COUNT(*) AS n FROM rate_items
         WHERE active = 1 AND current_rate IS NOT NULL AND show_to_free = 0 ${prefSql}`,
        prefParams
      );
      lockedCount = Number(c[0].n);
    }

    const now = Date.now();
    res.json({
      isSubscriber: res.locals.isSubscriber,
      canSeeHistory: plan.features.rate_history === true,
      lockedCount,
      rates: rows.map((r) => {
        const cur = Number(r.current_rate);
        const prev = r.previous_rate === null ? null : Number(r.previous_rate);
        const diff = prev === null ? 0 : Math.round((cur - prev) * 100) / 100;
        return {
          id: r.id,
          category: r.category || 'plastic',
          unit: r.unit || 'kg',
          polymer: r.polymer,
          productForm: r.product_form,
          grade: r.grade,
          rate: cur,
          change: diff,
          direction: diff > 0 ? 'up' : diff < 0 ? 'down' : 'same',
          updatedAt: r.updated_at,
          // SRD 5.6: older than 3 days
          isOld: now - new Date(r.updated_at).getTime() > 3 * 24 * 60 * 60 * 1000,
        };
      }),
    });
  } catch (err) {
    console.error('Load rates failed:', err);
    res.status(500).json({ error: 'Could not load rates.' });
  }
});

// 30 day rate history (SRD 5.5), needs the "rate history" checkbox
app.get('/api/rates/:id/history', requireUser, async (req: Request, res: Response) => {
  const plan = res.locals.plan as PlanInfo;
  if (plan.features.rate_history !== true) {
    res.status(403).json({ error: 'Upgrade your plan to see rate history.' });
    return;
  }
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT rate, published_at FROM rate_history
       WHERE item_id = ? AND published_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
       ORDER BY published_at DESC
       LIMIT 60`,
      [req.params.id]
    );
    res.json({
      history: rows.map((r) => ({ rate: Number(r.rate), publishedAt: r.published_at })),
    });
  } catch (err) {
    console.error('Rate history failed:', err);
    res.status(500).json({ error: 'Could not load the history.' });
  }
});

// Notifications list (SRD 10.2): unread first in the app, newest first here
app.get('/api/notifications', requireUser, async (_req: Request, res: Response) => {
  const userId = res.locals.userId as number;
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT n.id, n.type, n.title, n.body, n.created_at,
              (r.notification_id IS NOT NULL) AS is_read
       FROM notifications n
       LEFT JOIN notification_reads r ON r.notification_id = n.id AND r.user_id = ?
       WHERE (n.user_id IS NULL OR n.user_id = ?)
         AND n.created_at >= (SELECT created_at FROM users WHERE id = ?)
       ORDER BY n.created_at DESC
       LIMIT 50`,
      [userId, userId, userId]
    );
    res.json({
      notifications: rows.map((r) => ({
        id: r.id,
        type: r.type,
        title: r.title,
        body: r.body,
        createdAt: r.created_at,
        read: !!r.is_read,
      })),
    });
  } catch (err) {
    console.error('Load notifications failed:', err);
    res.status(500).json({ error: 'Could not load notifications.' });
  }
});

// Number for the bell badge
app.get('/api/notifications/unread-count', requireUser, async (_req: Request, res: Response) => {
  const userId = res.locals.userId as number;
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS n
       FROM notifications n
       LEFT JOIN notification_reads r ON r.notification_id = n.id AND r.user_id = ?
       WHERE (n.user_id IS NULL OR n.user_id = ?)
         AND n.created_at >= (SELECT created_at FROM users WHERE id = ?)
         AND r.notification_id IS NULL`,
      [userId, userId, userId]
    );
    res.json({ unread: Number(rows[0].n) });
  } catch (err) {
    console.error('Unread count failed:', err);
    res.status(500).json({ error: 'Could not load the count.' });
  }
});

// Mark everything as read
app.post('/api/notifications/read-all', requireUser, async (_req: Request, res: Response) => {
  const userId = res.locals.userId as number;
  try {
    await db.query(
      `INSERT IGNORE INTO notification_reads (user_id, notification_id)
       SELECT ?, id FROM notifications WHERE user_id IS NULL OR user_id = ?`,
      [userId, userId]
    );
    res.json({ message: 'Marked as read.' });
  } catch (err) {
    console.error('Mark read failed:', err);
    res.status(500).json({ error: 'Could not update notifications.' });
  }
});

app.use('/api/payments',
  createPaymentRouter({ requireUser, sendPushToUsers, addAuditLog })
);

app.post('/api/account/delete', requireUser, async (req: Request, res: Response) => {
  const userId = res.locals.userId as number;
  const pin = String(req.body?.pin ?? '');
  if (!/^\d{6}$/.test(pin)) {
    res.status(400).json({ message: 'Enter your 6-digit PIN.' });
    return;
  }

  const conn = await db.getConnection();
  let filePaths: string[] = [];
  let photoFiles: string[] = [];
  try {
    const [rows] = await conn.query<RowDataPacket[]>(
      `SELECT u.id, u.mobile, u.firm_name, u.pin_hash, u.account_type,
              u.plan_id, u.plan_expires_at, p.is_free
       FROM users u
       LEFT JOIN plans p ON p.id = u.plan_id
       WHERE u.id = ? LIMIT 1`,
      [userId]
    );
    const u = rows[0];
    if (!u) {
      res.status(404).json({ message: 'Account not found.' });
      return;
    }
    if (u.account_type === 'admin') {
      res.status(400).json({ message: 'Admin accounts cannot be deleted here.' });
      return;
    }

    const pinOk = await bcrypt.compare(pin, String(u.pin_hash));
    if (!pinOk) {
      res.status(400).json({ message: 'Incorrect PIN.' });
      return;
    }

    // Block deletion while a paid plan is still running
    if (u.plan_id && !u.is_free && u.plan_expires_at && new Date(u.plan_expires_at) > new Date()) {
      const until = new Date(u.plan_expires_at).toLocaleDateString('en-IN');
      res.status(400).json({
        message: `You have an active plan until ${until}. You can delete your account after it ends.`,
      });
      return;
    }

    await conn.beginTransaction();

    const [docs] = await conn.query<RowDataPacket[]>(
      'SELECT storage_path FROM verification_documents WHERE user_id = ?',
      [userId]
    );
    filePaths = docs.map((d) => String(d.storage_path));

    await conn.query(
      'DELETE FROM offer_contacts WHERE user_id = ? OR offer_id IN (SELECT id FROM offers WHERE user_id = ?)',
      [userId, userId]
    );
       const [photos] = await conn.query<RowDataPacket[]>(
      `SELECT p.file_name FROM offer_photos p
       JOIN offers o ON o.id = p.offer_id
       WHERE o.user_id = ?`,
      [userId]
    );
    photoFiles = photos.map((p) => String(p.file_name));
    await conn.query('DELETE FROM offers WHERE user_id = ?', [userId]);
    await conn.query('DELETE FROM verification_documents WHERE user_id = ?', [userId]);
    await conn.query('DELETE FROM verification_requests WHERE user_id = ?', [userId]);
    await conn.query('DELETE FROM pin_reset_requests WHERE user_id = ?', [userId]);
    await conn.query('DELETE FROM password_reset_otps WHERE user_id = ?', [userId]);
    await conn.query('DELETE FROM ads WHERE user_id = ?', [userId]);
    await conn.query('DELETE FROM notification_reads WHERE user_id = ?', [userId]);
    await conn.query('DELETE FROM notifications WHERE user_id = ?', [userId]);
    await conn.query('DELETE FROM push_tokens WHERE user_id = ?', [userId]);
    await conn.query('DELETE FROM complaints WHERE user_id = ?', [userId]);
    await conn.query('DELETE FROM plan_reminders WHERE user_id = ?', [userId]);

    // plan_requests and payment_orders stay for accounting. Only the user row is wiped.
    await conn.query(
      `UPDATE users
       SET full_name = 'Deleted user',
           mobile = CONCAT('D', LPAD(id, 9, '0')),
           email = CONCAT('deleted-', id, '@deleted.invalid'),
           pin_hash = '!deleted',
           firm_name = 'Deleted account',
           state = '-',
           city = '-',
           terms_accepted_at = NULL,
           account_status = 'blocked',
           block_reason = 'Account deleted by user',
           verification_status = 'not_submitted',
           must_change_pin = 0,
           active_device_id = NULL,
           plan_id = NULL,
           plan_expires_at = NULL
       WHERE id = ?`,
      [userId]
    );

    await conn.commit();

      // Remove the offer photo files from the server (best effort)
    deletePhotoFiles(photoFiles);

    // Remove uploaded verification files from the server (best effort)
    for (const p of filePaths) {
      fs.promises.unlink(path.resolve(p)).catch(() => {});
    }

    addAuditLog('User deleted own account', `${u.firm_name} (${u.mobile})`, 'User');
    res.json({ message: 'Your account has been deleted.' });
  } catch (err) {
    await conn.rollback();
    console.error('Delete account failed:', err);
    res.status(500).json({ message: 'Could not delete your account. Please try again.' });
  } finally {
    conn.release();
  }
});

// 4. Get Single User Profile (used by Mobile App to sync Pro/Verified/Removed status)
app.get('/api/users/:id', (req: Request, res: Response) => {
  const user = users.find((u) => u.id === req.params.id);
  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  const { pin: _hiddenPin, ...safeUser } = user;
  res.json({ user: safeUser });
});

// ---------------------------------------------------------------------------
// Admin login (public: it must be registered BEFORE the admin auth check)
// ---------------------------------------------------------------------------
app.post('/api/admin/login', async (req: Request, res: Response) => {
  const { email, pin } = req.body as { email?: string; pin?: string };

  if (!email || !pin) {
    res.status(400).json({ message: 'Email and PIN are required.' });
    return;
  }

  const admin = admins.find((a) => a.email === String(email).trim().toLowerCase());
  if (!admin) {
    res.status(401).json({ message: 'Invalid email or PIN.' });
    return;
  }

  if (admin.lockUntil && admin.lockUntil > Date.now()) {
    const minutesLeft = Math.ceil((admin.lockUntil - Date.now()) / 60000);
    res
      .status(423)
      .json({ message: `Account locked. Try again in ${minutesLeft} minute(s).` });
    return;
  }

  const ok = await bcrypt.compare(String(pin), admin.pinHash);
  if (!ok) {
    admin.failedAttempts += 1;
    if (admin.failedAttempts >= MAX_ATTEMPTS) {
      admin.lockUntil = Date.now() + LOCK_MINUTES * 60 * 1000;
      admin.failedAttempts = 0;
    }
    res.status(401).json({ message: 'Invalid email or PIN.' });
    return;
  }

  admin.failedAttempts = 0;
  admin.lockUntil = null;

  const token = jwt.sign({ id: admin.id, role: 'admin' }, JWT_SECRET, {
    expiresIn: '8h',
  });

  res.json({
    token,
    admin: { id: admin.id, email: admin.email, name: admin.name },
  });
});

// ---------------------------------------------------------------------------
// Admin auth check: EVERY route below that starts with /api/admin needs a token
// ---------------------------------------------------------------------------
function adminAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';

  if (!token) {
    res.status(401).json({ message: 'Not logged in.' });
    return;
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET) as { id: string; role: string };
    const admin = admins.find((a) => a.id === payload.id);
    if (payload.role !== 'admin' || !admin) {
      res.status(403).json({ message: 'Admin access only.' });
      return;
    }
    res.locals.admin = admin;
    next();
  } catch {
    res.status(401).json({ message: 'Session expired. Please log in again.' });
  }
}

app.use('/api/admin', adminAuth);

// ===================== AUTO RATES (external API) =====================
const ratesFeed = createRatesFeed({ publishRates, sendPushToAllUsers, addAuditLog });

// Built-in TEST rates API (the real API URL goes in .env later)
app.use('/api/mock-rates', ratesFeed.mockRouter);

// While Auto mode is ON, the admin cannot change a rate by hand.
// Name / unit / "show to free" edits and deleting are still allowed.
app.use('/api/admin/rates', async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (req.method !== 'POST' && req.method !== 'PUT') return next();
    if (req.path.endsWith('/free')) return next();
    const isPublish = req.path === '/publish';
    const sendsRate = String(req.body?.rate ?? '').trim() !== '';
    if (!isPublish && !sendsRate) return next();

    if (await ratesFeed.isAutoOn()) {
      res.status(409).json({
        message: 'Auto mode is ON. Rates come from the external API. Turn Auto mode off to change them by hand.',
      });
      return;
    }
    next();
  } catch (err) {
    console.error('Auto mode check failed:', err);
    res.status(500).json({ message: 'Could not check the rates mode.' });
  }
});

app.get('/api/admin/rates-auto', async (_req: Request, res: Response) => {
  try {
    res.json(await ratesFeed.getStatus());
  } catch (err) {
    console.error('Auto status failed:', err);
    res.status(500).json({ message: 'Could not load the auto mode status.' });
  }
});

app.post('/api/admin/rates-auto/mode', async (req: Request, res: Response) => {
  if (typeof req.body?.auto !== 'boolean') {
    res.status(400).json({ message: 'Send auto as true or false.' });
    return;
  }
  try {
    await ratesFeed.setAutoMode(req.body.auto, res.locals.admin.name);
    res.json({
      message: req.body.auto
        ? 'Auto mode ON. Rates will update from the API every 24 hours.'
        : 'Manual mode ON. The API is stopped. You can change rates by hand.',
      ...(await ratesFeed.getStatus()),
    });
  } catch (err) {
    console.error('Set auto mode failed:', err);
    res.status(500).json({ message: 'Could not change the mode.' });
  }
});

// "Fetch now" button (works only while Auto mode is ON)
app.post('/api/admin/rates-auto/run', async (_req: Request, res: Response) => {
  const result = await ratesFeed.runAutoUpdate();
  res.status(result.ok ? 200 : 400).json({ ...result, ...(await ratesFeed.getStatus()) });
});

ratesFeed.start();
// =================== END AUTO RATES ===================

// ---------------------------------------------------------------------------
// Admin: plans and feature checkboxes
// ---------------------------------------------------------------------------

// Every feature the app knows about. A new feature is added here (and in the
// backend checks), and it then gets a checkbox in every plan.
const PLAN_FEATURES: { key: string; label: string }[] = [
  { key: 'see_offers', label: 'See the offers list' },
  { key: 'post_offers', label: 'Post offers' },
  { key: 'see_price', label: 'See the price (otherwise shown as ***)' },
  { key: 'see_poster_name', label: "See the poster's name and firm" },
  { key: 'see_poster_phone', label: "See the poster's mobile number" },
  { key: 'call_button', label: 'Call button' },
  { key: 'whatsapp_button', label: 'WhatsApp button' },
  { key: 'see_verified_badge', label: "See the poster's Verified badge" },
  { key: 'see_all_rates', label: 'See all daily rates' },
  { key: 'rate_history', label: '30 day rate history' },
  { key: 'run_ad', label: 'Run an ad (banner)' },
];
const FEATURE_KEYS = PLAN_FEATURES.map((f) => f.key);

type PlanInput = {
  name: string;
  description: string;
  price: string;
  durationDays: string;
  activeOfferLimit: string;
  photosPerOffer: string;
  offerValidityOptions: string;
  contactsPerMonth: string;
};

// Checks the plan fields. The Free plan always has price 0 and no expiry.
function checkPlanInput(p: PlanInput, isFree: boolean) {
  const name = p.name.trim();
  if (name.length < 2 || name.length > 40) {
    return { error: 'Plan name must be 2 to 40 characters.' } as const;
  }
  const description = p.description.trim();
  if (description.length > 200) {
    return { error: 'Description can be up to 200 characters.' } as const;
  }

  let price = 0;
  let durationDays = 0;
  if (!isFree) {
    const priceText = p.price.trim();
    if (!/^\d+(\.\d{1,2})?$/.test(priceText) || Number(priceText) <= 0 || Number(priceText) > 1000000) {
      return { error: 'Price must be more than 0, with up to 2 decimals.' } as const;
    }
    price = Number(priceText);

    const daysText = p.durationDays.trim();
    if (!/^\d+$/.test(daysText) || Number(daysText) < 1 || Number(daysText) > 3650) {
      return { error: 'Duration must be 1 to 3650 days.' } as const;
    }
    durationDays = Number(daysText);
  }

  const limits: number[] = [];
  for (const [text, label] of [
    [p.activeOfferLimit, 'Active offer limit'],
    [p.photosPerOffer, 'Photos per offer'],
    [p.contactsPerMonth, 'Contacts per month'],
  ] as const) {
    const t = text.trim();
    if (!/^\d+$/.test(t) || Number(t) > 10000) {
      return { error: `${label} must be a whole number from 0 to 10000.` } as const;
    }
    limits.push(Number(t));
  }

  const validity = Array.from(
    new Set(
      p.offerValidityOptions
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map(Number)
    )
  ).sort((a, b) => a - b);
  if (
    validity.length === 0 ||
    validity.length > 6 ||
    validity.some((d) => !Number.isInteger(d) || d < 1 || d > 365)
  ) {
    return { error: 'Offer validity: up to 6 numbers of days (1 to 365), like 7,15,30.' } as const;
  }

  return {
    data: {
      name,
      description,
      price,
      durationDays,
      activeOfferLimit: limits[0],
      photosPerOffer: limits[1],
      contactsPerMonth: limits[2],
      offerValidityOptions: validity.join(','),
    },
  } as const;
}

// Admin: all plans with their ticks and how many users are on each
app.get('/api/admin/plans', async (_req: Request, res: Response) => {
  try {
    const [plans] = await db.query<RowDataPacket[]>(
      `SELECT p.id, p.name, p.description, p.price, p.duration_days, p.active_offer_limit,
              p.photos_per_offer, p.offer_validity_options, p.contacts_per_month,
              p.is_free, p.is_active, p.sort_order,
              (SELECT COUNT(*) FROM users u
               WHERE u.plan_id = p.id AND u.plan_expires_at > NOW()) AS active_users
       FROM plans p
       ORDER BY p.sort_order, p.id`
    );
    const [ticks] = await db.query<RowDataPacket[]>(
      'SELECT plan_id, feature_key, enabled FROM plan_features'
    );

    const byPlan: Record<number, Record<string, boolean>> = {};
    for (const t of ticks) {
      (byPlan[t.plan_id] ??= {})[t.feature_key] = !!t.enabled;
    }

    res.json({
      features: PLAN_FEATURES,
      plans: plans.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        price: Number(p.price),
        durationDays: p.duration_days,
        activeOfferLimit: p.active_offer_limit,
        photosPerOffer: p.photos_per_offer,
        offerValidityOptions: p.offer_validity_options,
        contactsPerMonth: p.contacts_per_month,
        isFree: !!p.is_free,
        isActive: !!p.is_active,
        sortOrder: p.sort_order,
        activeUsers: Number(p.active_users),
        features: Object.fromEntries(FEATURE_KEYS.map((k) => [k, !!byPlan[p.id]?.[k]])),
      })),
    });
  } catch (err) {
    console.error('Admin list plans failed:', err);
    res.status(500).json({ message: 'Could not load plans.' });
  }
});

// Admin: create a new paid plan
app.post('/api/admin/plans', async (req: Request, res: Response) => {
  const b = req.body ?? {};
  const checked = checkPlanInput(
    {
      name: String(b.name ?? ''),
      description: String(b.description ?? ''),
      price: String(b.price ?? ''),
      durationDays: String(b.durationDays ?? ''),
      activeOfferLimit: String(b.activeOfferLimit ?? '0'),
      photosPerOffer: String(b.photosPerOffer ?? '0'),
      offerValidityOptions: String(b.offerValidityOptions ?? '7,15,30'),
      contactsPerMonth: String(b.contactsPerMonth ?? '0'),
    },
    false
  );
  if ('error' in checked) {
    res.status(400).json({ message: checked.error });
    return;
  }
  const d = checked.data;
  const ticks: Record<string, boolean> =
    b.features && typeof b.features === 'object' ? b.features : {};

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    const [order] = await conn.query<RowDataPacket[]>(
      'SELECT COALESCE(MAX(sort_order), 0) + 1 AS next_order FROM plans'
    );
    const [ins] = await conn.query<ResultSetHeader>(
      `INSERT INTO plans
         (name, description, price, duration_days, active_offer_limit, photos_per_offer,
          offer_validity_options, contacts_per_month, is_free, is_active, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?)`,
      [
        d.name, d.description || null, d.price, d.durationDays, d.activeOfferLimit,
        d.photosPerOffer, d.offerValidityOptions, d.contactsPerMonth, order[0].next_order,
      ]
    );

    for (const key of FEATURE_KEYS) {
      await conn.query(
        'INSERT INTO plan_features (plan_id, feature_key, enabled) VALUES (?, ?, ?)',
        [ins.insertId, key, ticks[key] === true ? 1 : 0]
      );
    }

    await conn.commit();
    addAuditLog(`Created plan "${d.name}"`, `Plan #${ins.insertId}`, res.locals.admin.name);
    res.status(201).json({ message: 'Plan created.', id: ins.insertId });
  } catch (err: any) {
    await conn.rollback();
    if (err?.code === 'ER_DUP_ENTRY') {
      res.status(409).json({ message: 'A plan with this name already exists.' });
      return;
    }
    console.error('Admin create plan failed:', err);
    res.status(500).json({ message: 'Could not create the plan.' });
  } finally {
    conn.release();
  }
});

// Admin: edit a plan (any field and any checkbox). Send only what changes.
app.put('/api/admin/plans/:id', async (req: Request, res: Response) => {
  const b = req.body ?? {};
  const conn = await db.getConnection();
  try {
    const [rows] = await conn.query<RowDataPacket[]>('SELECT * FROM plans WHERE id = ? LIMIT 1', [
      req.params.id,
    ]);
    const old = rows[0];
    if (!old) {
      res.status(404).json({ message: 'Plan not found.' });
      return;
    }

    const checked = checkPlanInput(
      {
        name: String(b.name ?? old.name),
        description: String(b.description ?? old.description ?? ''),
        price: String(b.price ?? old.price),
        durationDays: String(b.durationDays ?? old.duration_days),
        activeOfferLimit: String(b.activeOfferLimit ?? old.active_offer_limit),
        photosPerOffer: String(b.photosPerOffer ?? old.photos_per_offer),
        offerValidityOptions: String(b.offerValidityOptions ?? old.offer_validity_options),
        contactsPerMonth: String(b.contactsPerMonth ?? old.contacts_per_month),
      },
      !!old.is_free
    );
    if ('error' in checked) {
      res.status(400).json({ message: checked.error });
      return;
    }
    const d = checked.data;

    await conn.beginTransaction();
    await conn.query(
      `UPDATE plans
       SET name = ?, description = ?, price = ?, duration_days = ?, active_offer_limit = ?,
           photos_per_offer = ?, offer_validity_options = ?, contacts_per_month = ?
       WHERE id = ?`,
      [
        d.name, d.description || null, d.price, d.durationDays, d.activeOfferLimit,
        d.photosPerOffer, d.offerValidityOptions, d.contactsPerMonth, old.id,
      ]
    );

    // Only the checkboxes that were sent are changed
    if (b.features && typeof b.features === 'object') {
      for (const key of FEATURE_KEYS) {
        if (typeof b.features[key] === 'boolean') {
          await conn.query(
            `INSERT INTO plan_features (plan_id, feature_key, enabled) VALUES (?, ?, ?)
             ON DUPLICATE KEY UPDATE enabled = VALUES(enabled)`,
            [old.id, key, b.features[key] ? 1 : 0]
          );
        }
      }
    }

    await conn.commit();
    addAuditLog(`Edited plan "${d.name}"`, `Plan #${old.id}`, res.locals.admin.name);
    res.json({ message: 'Plan updated.' });
  } catch (err: any) {
    await conn.rollback();
    if (err?.code === 'ER_DUP_ENTRY') {
      res.status(409).json({ message: 'A plan with this name already exists.' });
      return;
    }
    console.error('Admin update plan failed:', err);
    res.status(500).json({ message: 'Could not update the plan.' });
  } finally {
    conn.release();
  }
});

// Admin: remove a plan. It is hidden from new buyers, and people who already
// bought it keep it until it expires. The Free plan cannot be removed.
app.post('/api/admin/plans/:id/remove', async (req: Request, res: Response) => {
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      'SELECT id, name, is_free FROM plans WHERE id = ? LIMIT 1',
      [req.params.id]
    );
    const plan = rows[0];
    if (!plan) {
      res.status(404).json({ message: 'Plan not found.' });
      return;
    }
    if (plan.is_free) {
      res.status(400).json({ message: 'The Free plan cannot be removed.' });
      return;
    }

    await db.query('UPDATE plans SET is_active = 0 WHERE id = ?', [plan.id]);
    addAuditLog(`Removed plan "${plan.name}"`, `Plan #${plan.id}`, res.locals.admin.name);
    res.json({ message: 'Plan removed. Current users keep it until it expires.' });
  } catch (err) {
    console.error('Admin remove plan failed:', err);
    res.status(500).json({ message: 'Could not remove the plan.' });
  }
});

// Admin: bring a removed plan back
app.post('/api/admin/plans/:id/restore', async (req: Request, res: Response) => {
  try {
    const [result] = await db.query<ResultSetHeader>(
      'UPDATE plans SET is_active = 1 WHERE id = ? AND is_active = 0',
      [req.params.id]
    );
    if (result.affectedRows === 0) {
      res.status(404).json({ message: 'Removed plan not found.' });
      return;
    }
    addAuditLog('Restored a plan', `Plan #${req.params.id}`, res.locals.admin.name);
    res.json({ message: 'Plan restored.' });
  } catch (err) {
    console.error('Admin restore plan failed:', err);
    res.status(500).json({ message: 'Could not restore the plan.' });
  }
});

// Admin: list plan requests (pending first, newest first)
app.get('/api/admin/plan-requests', async (_req: Request, res: Response) => {
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT pr.id, pr.user_id, pr.plan_id, pr.amount, pr.duration_days,
              pr.payment_method, pr.payment_ref, pr.status, pr.review_note,
              pr.review_expires_at, pr.created_at, pr.reviewed_at,
              u.full_name, u.firm_name, u.mobile, u.email,
              p.name AS plan_name, p.is_free
       FROM plan_requests pr
       JOIN users u ON u.id = pr.user_id
       JOIN plans p ON p.id = pr.plan_id
       ORDER BY pr.status = 'pending' DESC, pr.created_at DESC
       LIMIT 200`
    );
    res.json({ requests: rows });
  } catch (err) {
    console.error('Admin list plan requests failed:', err);
    res.status(500).json({ message: 'Could not load plan requests.' });
  }
});

// Admin: approve a pending plan request and activate the user's plan
app.post('/api/admin/plan-requests/:id/approve', async (req: Request, res: Response) => {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.query<RowDataPacket[]>(
      `SELECT pr.id, pr.user_id, pr.plan_id, pr.duration_days, pr.status,
              u.firm_name, u.mobile, p.name AS plan_name
       FROM plan_requests pr
       JOIN users u ON u.id = pr.user_id
       JOIN plans p ON p.id = pr.plan_id
       WHERE pr.id = ?
       LIMIT 1 FOR UPDATE`,
      [req.params.id]
    );
    const pr = rows[0];
    if (!pr) {
      await conn.rollback();
      res.status(404).json({ message: 'Plan request not found.' });
      return;
    }
    if (pr.status !== 'pending') {
      await conn.rollback();
      res.status(400).json({ message: `This request is already ${pr.status}.` });
      return;
    }

    const days = Number(pr.duration_days) || 30;
    await conn.query(
      `UPDATE users
       SET plan_id = ?,
           plan_expires_at = DATE_ADD(GREATEST(COALESCE(plan_expires_at, NOW()), NOW()), INTERVAL ? DAY)
       WHERE id = ?`,
      [pr.plan_id, days, pr.user_id]
    );

    await conn.query(
      `UPDATE plan_requests
       SET status = 'approved', review_note = NULL, reviewed_at = NOW()
       WHERE id = ?`,
      [pr.id]
    );

    await conn.query(
      `INSERT INTO notifications (user_id, type, title, body)
       VALUES (?, 'plan', 'Plan activated', ?)`,
      [
        pr.user_id,
        `Your "${pr.plan_name}" plan for ${days} days has been approved and is now active.`,
      ]
    );

    await conn.commit();
     sendPushToUsers([pr.user_id], 'Plan activated', `Your "${pr.plan_name}" plan for ${days} days has been approved and is now active.`, { type: 'plan' });
    addAuditLog(
      `Approved plan request #${pr.id} ("${pr.plan_name}", ${days} days)`,
      `${pr.firm_name} (${pr.mobile})`,
      res.locals.admin.name
    );
    res.json({ message: 'Plan approved and activated for the user.' });
  } catch (err) {
    await conn.rollback();
    console.error('Approve plan request failed:', err);
    res.status(500).json({ message: 'Could not approve the plan request.' });
  } finally {
    conn.release();
  }
});

// Admin: reject a pending plan request
app.post('/api/admin/plan-requests/:id/reject', async (req: Request, res: Response) => {
  const reason = String(req.body?.reason ?? '').trim();
  if (reason.length < 3 || reason.length > 255) {
    res.status(400).json({ message: 'Enter a rejection reason of 3 to 255 characters.' });
    return;
  }

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.query<RowDataPacket[]>(
      `SELECT pr.id, pr.user_id, pr.status, u.firm_name, u.mobile, p.name AS plan_name
       FROM plan_requests pr
       JOIN users u ON u.id = pr.user_id
       JOIN plans p ON p.id = pr.plan_id
       WHERE pr.id = ?
       LIMIT 1 FOR UPDATE`,
      [req.params.id]
    );
    const pr = rows[0];
    if (!pr) {
      await conn.rollback();
      res.status(404).json({ message: 'Plan request not found.' });
      return;
    }
    if (pr.status !== 'pending') {
      await conn.rollback();
      res.status(400).json({ message: `This request is already ${pr.status}.` });
      return;
    }

    await conn.query(
      `UPDATE plan_requests
       SET status = 'rejected', review_note = ?, reviewed_at = NOW()
       WHERE id = ?`,
      [reason, pr.id]
    );

    await conn.query(
      `INSERT INTO notifications (user_id, type, title, body)
       VALUES (?, 'plan', 'Plan request rejected', ?)`,
      [pr.user_id, `Your "${pr.plan_name}" plan request was rejected. Reason: ${reason}`]
    );

    await conn.commit();
    sendPushToUsers([pr.user_id], 'Plan request rejected', `Your "${pr.plan_name}" plan request was rejected. Reason: ${reason}`, { type: 'plan' });
    addAuditLog(
      `Rejected plan request #${pr.id} (${reason})`,
      `${pr.firm_name} (${pr.mobile})`,
      res.locals.admin.name
    );
    res.json({ message: 'Plan request rejected.' });
  } catch (err) {
    await conn.rollback();
    console.error('Reject plan request failed:', err);
    res.status(500).json({ message: 'Could not reject the plan request.' });
  } finally {
    conn.release();
  }
});

// ---------------------------------------------------------------------------
// Admin: ads
// ---------------------------------------------------------------------------

// Admin: list ads (pending first). ?status=pending|live|stopped|rejected|deleted|all
app.get('/api/admin/ads', async (req: Request, res: Response) => {
  const status = String(req.query.status ?? 'all');
  const where: string[] = ['1 = 1'];
  const params: any[] = [];
  if (['pending', 'live', 'stopped', 'rejected', 'deleted'].includes(status)) {
    where.push('a.status = ?');
    params.push(status);
  }
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT a.*, u.full_name, u.firm_name, u.mobile AS user_mobile,
              CASE WHEN a.status = 'live' AND a.ends_at <= NOW() THEN 'ended' ELSE a.status END AS display_status
       FROM ads a
       LEFT JOIN users u ON u.id = a.user_id
       WHERE ${where.join(' AND ')}
       ORDER BY a.status = 'pending' DESC, a.created_at DESC
       LIMIT 200`,
      params
    );
    res.json({ ads: rows, themes: AD_THEMES });
  } catch (err) {
    console.error('Admin list ads failed:', err);
    res.status(500).json({ message: 'Could not load ads.' });
  }
});

// Admin: post my own ad (goes live at once)
app.post('/api/admin/ads', async (req: Request, res: Response) => {
  const checked = checkAdInput(req.body ?? {});
  if ('error' in checked) {
    res.status(400).json({ message: checked.error });
    return;
  }
  const run = checkAdRun(req.body ?? {});
  if ('error' in run) {
    res.status(400).json({ message: run.error });
    return;
  }
  const d = checked.data;
  try {
    const [ins] = await db.query<ResultSetHeader>(
      `INSERT INTO ads
         (user_id, is_admin_ad, product, ad_type, quantity, unit, price, negotiable, company, city,
          message, contact, theme, status, starts_at, ends_at, reviewed_at)
       VALUES (NULL, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'live', NOW(),
               DATE_ADD(NOW(), INTERVAL ? ${run.data.sqlUnit}), NOW())`,
      [d.product, d.adType, d.quantity, d.unit, d.price, d.negotiable ? 1 : 0, d.company, d.city,
       d.message, d.contact, run.data.theme, run.data.value]
    );
    addAuditLog(`Posted own ad "${d.product}"`, `Ad #${ins.insertId}`, res.locals.admin.name);
    res.status(201).json({ message: 'Ad is live.', id: ins.insertId });
  } catch (err) {
    console.error('Admin post ad failed:', err);
    res.status(500).json({ message: 'Could not post the ad.' });
  }
});

// Admin: approve a pending ad and choose how long it runs + its colour theme
app.post('/api/admin/ads/:id/approve', async (req: Request, res: Response) => {
  const run = checkAdRun(req.body ?? {});
  if ('error' in run) {
    res.status(400).json({ message: run.error });
    return;
  }
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      'SELECT id, user_id, product FROM ads WHERE id = ? LIMIT 1',
      [req.params.id]
    );
    const ad = rows[0];
    if (!ad) {
      res.status(404).json({ message: 'Ad not found.' });
      return;
    }
    const [result] = await db.query<ResultSetHeader>(
      `UPDATE ads
       SET status = 'live', theme = ?, starts_at = NOW(),
           ends_at = DATE_ADD(NOW(), INTERVAL ? ${run.data.sqlUnit}), reviewed_at = NOW(), reject_reason = NULL
       WHERE id = ? AND status = 'pending'`,
      [run.data.theme, run.data.value, ad.id]
    );
    if (result.affectedRows === 0) {
      res.status(400).json({ message: 'This ad is not pending.' });
      return;
    }
    if (ad.user_id) {
      await db.query(
        "INSERT INTO notifications (user_id, type, title, body) VALUES (?, 'ad', 'Ad approved', ?)",
        [ad.user_id, `Your ad "${ad.product}" is now live on Home.`]
      );
            sendPushToUsers([ad.user_id], 'Ad approved', `Your ad "${ad.product}" is now live on Home.`, { type: 'ad' });
    }
    addAuditLog(`Approved ad #${ad.id}`, `Ad "${ad.product}"`, res.locals.admin.name);
    res.json({ message: 'Ad approved and live.' });
  } catch (err) {
    console.error('Approve ad failed:', err);
    res.status(500).json({ message: 'Could not approve the ad.' });
  }
});

// Admin: reject a pending ad
app.post('/api/admin/ads/:id/reject', async (req: Request, res: Response) => {
  const reason = String(req.body?.reason ?? '').trim();
  if (reason.length < 3 || reason.length > 255) {
    res.status(400).json({ message: 'Enter a reason of 3 to 255 characters.' });
    return;
  }
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      'SELECT id, user_id, product FROM ads WHERE id = ? LIMIT 1',
      [req.params.id]
    );
    const ad = rows[0];
    if (!ad) {
      res.status(404).json({ message: 'Ad not found.' });
      return;
    }
    const [result] = await db.query<ResultSetHeader>(
      "UPDATE ads SET status = 'rejected', reject_reason = ?, reviewed_at = NOW() WHERE id = ? AND status = 'pending'",
      [reason, ad.id]
    );
    if (result.affectedRows === 0) {
      res.status(400).json({ message: 'This ad is not pending.' });
      return;
    }
    if (ad.user_id) {
      await db.query(
        "INSERT INTO notifications (user_id, type, title, body) VALUES (?, 'ad', 'Ad rejected', ?)",
        [ad.user_id, `Your ad "${ad.product}" was rejected. Reason: ${reason}`]
      );
            sendPushToUsers([ad.user_id], 'Ad rejected', `Your ad "${ad.product}" was rejected. Reason: ${reason}`, { type: 'ad' });
    }
    addAuditLog(`Rejected ad #${ad.id} (${reason})`, `Ad "${ad.product}"`, res.locals.admin.name);
    res.json({ message: 'Ad rejected.' });
  } catch (err) {
    console.error('Reject ad failed:', err);
    res.status(500).json({ message: 'Could not reject the ad.' });
  }
});

// Admin: stop a live ad early
app.post('/api/admin/ads/:id/stop', async (req: Request, res: Response) => {
  try {
    const [result] = await db.query<ResultSetHeader>(
      "UPDATE ads SET status = 'stopped', ends_at = NOW() WHERE id = ? AND status = 'live'",
      [req.params.id]
    );
    if (result.affectedRows === 0) {
      res.status(400).json({ message: 'Only a live ad can be stopped.' });
      return;
    }
    addAuditLog(`Stopped ad #${req.params.id}`, `Ad #${req.params.id}`, res.locals.admin.name);
    res.json({ message: 'Ad stopped.' });
  } catch (err) {
    console.error('Stop ad failed:', err);
    res.status(500).json({ message: 'Could not stop the ad.' });
  }
});

// Admin: delete an ad (hidden from Home and from the user, kept in the admin list)
app.post('/api/admin/ads/:id/delete', async (req: Request, res: Response) => {
  const reason = String(req.body?.reason ?? '').trim();
  if (reason.length < 3 || reason.length > 255) {
    res.status(400).json({ message: 'Enter a reason of 3 to 255 characters.' });
    return;
  }
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      'SELECT id, user_id, product FROM ads WHERE id = ? LIMIT 1',
      [req.params.id]
    );
    const ad = rows[0];
    if (!ad) {
      res.status(404).json({ message: 'Ad not found.' });
      return;
    }
    const [result] = await db.query<ResultSetHeader>(
      "UPDATE ads SET status = 'deleted', delete_reason = ?, ends_at = NOW() WHERE id = ? AND status <> 'deleted'",
      [reason, ad.id]
    );
    if (result.affectedRows === 0) {
      res.status(400).json({ message: 'This ad is already deleted.' });
      return;
    }
    if (ad.user_id) {
      await db.query(
        "INSERT INTO notifications (user_id, type, title, body) VALUES (?, 'ad', 'Ad removed', ?)",
        [ad.user_id, `Your ad "${ad.product}" was removed by admin. Reason: ${reason}`]
      );
            sendPushToUsers([ad.user_id], 'Ad removed', `Your ad "${ad.product}" was removed by admin. Reason: ${reason}`, { type: 'ad' });
    }
    addAuditLog(`Deleted ad #${ad.id} (${reason})`, `Ad "${ad.product}"`, res.locals.admin.name);
    res.json({ message: 'Ad deleted.' });
  } catch (err) {
    console.error('Delete ad failed:', err);
    res.status(500).json({ message: 'Could not delete the ad.' });
  }
});

app.post('/api/admin/ads/:id/permanent-delete', async (req: Request, res: Response) => {
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      'SELECT id, product, status FROM ads WHERE id = ? LIMIT 1',
      [req.params.id]
    );
    const ad = rows[0];
    if (!ad) {
      res.status(404).json({ message: 'Ad not found.' });
      return;
    }
    if (ad.status !== 'deleted') {
      res.status(400).json({ message: 'Delete the ad first. Only deleted ads can be removed permanently.' });
      return;
    }

    const [result] = await db.query<ResultSetHeader>(
      "DELETE FROM ads WHERE id = ? AND status = 'deleted'",
      [ad.id]
    );
    if (result.affectedRows === 0) {
      res.status(400).json({ message: 'Could not remove this ad.' });
      return;
    }

    addAuditLog(`Permanently deleted ad #${ad.id}`, `Ad "${ad.product}"`, res.locals.admin.name);
    res.json({ message: 'Ad permanently deleted.' });
  } catch (err) {
    console.error('Permanent delete ad failed:', err);
    res.status(500).json({ message: 'Could not delete the ad permanently.' });
  }
});

// Admin: logout (the panel clears its own token; this is here for the API call)
app.post('/api/admin/logout', (_req: Request, res: Response) => {
  res.json({ message: 'Logged out' });
});

// Admin: who am I
app.get('/api/admin/me', (_req: Request, res: Response) => {
  const { id, email, name } = res.locals.admin;
  res.json({ admin: { id, email, name } });
});

// Admin: list PIN reset requests (open first, newest first)
app.get('/api/admin/pin-requests', async (_req: Request, res: Response) => {
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT r.id, r.status, r.requested_at, r.handled_at,
              u.id AS user_id, u.full_name, u.firm_name, u.mobile
       FROM pin_reset_requests r
       JOIN users u ON u.id = r.user_id
       ORDER BY r.status = 'open' DESC, r.requested_at DESC`
    );
    res.json({ requests: rows });
  } catch (err) {
    console.error('List PIN requests failed:', err);
    res.status(500).json({ message: 'Could not load PIN requests.' });
  }
});

// Admin: reset the PIN for one request (user must set a new PIN at next login)
app.post('/api/admin/pin-requests/:id/reset', async (req: Request, res: Response) => {
  const newPin = String(req.body?.newPin ?? '').trim();

  if (!/^\d{6}$/.test(newPin)) {
    res.status(400).json({ message: 'New PIN must be exactly 6 digits.' });
    return;
  }
  if (isSimplePin(newPin)) {
    res.status(400).json({ message: 'PIN is too simple. Do not use 111111 or 123456.' });
    return;
  }

  try {
    const [found] = await db.query<RowDataPacket[]>(
      `SELECT r.id, r.user_id, u.firm_name, u.mobile
       FROM pin_reset_requests r
       JOIN users u ON u.id = r.user_id
       WHERE r.id = ? AND r.status = 'open'
       LIMIT 1`,
      [req.params.id]
    );
    const request = found[0];
    if (!request) {
      res.status(404).json({ message: 'Open request not found.' });
      return;
    }

    const pinHash = await bcrypt.hash(newPin, 10);

    await db.query(
      `UPDATE users
       SET pin_hash = ?, must_change_pin = 1,
           failed_login_attempts = 0, locked_until = NULL, active_device_id = NULL
       WHERE id = ?`,
      [pinHash, request.user_id]
    );
    await db.query(
      `UPDATE pin_reset_requests SET status = 'done', handled_at = NOW() WHERE id = ?`,
      [request.id]
    );

    addAuditLog(
      'Reset 6-digit login PIN (user must change it at next login)',
      `${request.firm_name} (${request.mobile})`,
      res.locals.admin.name
    );

    res.json({ message: 'PIN reset. Tell the user the temporary PIN by phone.' });
  } catch (err) {
    console.error('Reset PIN failed:', err);
    res.status(500).json({ message: 'Could not reset the PIN.' });
  }
});

// Admin: delete a PIN reset request (does not change the user's PIN or must_change_pin)
app.delete('/api/admin/pin-requests/:id', async (req: Request, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ message: 'Invalid PIN request id.' });
    return;
  }

  try {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT r.id, r.status, u.firm_name, u.mobile
       FROM pin_reset_requests r
       JOIN users u ON u.id = r.user_id
       WHERE r.id = ?
       LIMIT 1`,
      [id]
    );
    const found = rows[0];
    if (!found) {
      res.status(404).json({ message: 'PIN request not found.' });
      return;
    }

    await db.query('DELETE FROM pin_reset_requests WHERE id = ?', [id]);

    addAuditLog(
      `Deleted PIN reset request #${id} (was ${found.status})`,
      `${found.firm_name} (${found.mobile})`,
      res.locals.admin.name
    );

    res.json({ message: 'PIN reset request deleted.' });
  } catch (err) {
    console.error('Delete PIN request failed:', err);
    res.status(500).json({ message: 'Could not delete the PIN reset request.' });
  }
});

// Admin: list subscribers (search + filter)
app.get('/api/admin/subscribers', async (req: Request, res: Response) => {
  const search = String(req.query.search ?? '').trim().slice(0, 50);
  const filter = String(req.query.filter ?? 'all');

    const where: string[] = [
    "account_type = 'subscriber'",
    "(block_reason IS NULL OR block_reason <> 'Account deleted by user')",
  ];
  const params: any[] = [];

  if (search) {
    where.push('(full_name LIKE ? OR mobile LIKE ? OR firm_name LIKE ?)');
    const like = `%${search}%`;
    params.push(like, like, like);
  }
  if (filter === 'pending') where.push("verification_status = 'pending'");
  if (filter === 'blocked') where.push("account_status = 'blocked'");

  try {
    const [rows] = await db.query<RowDataPacket[]>(
            `SELECT id, full_name, firm_name, mobile, business_type, city, state,
              account_status, verification_status, created_at,
              plan_expires_at,
              (SELECT name FROM plans WHERE plans.id = users.plan_id) AS plan_name
       FROM users
       WHERE ${where.join(' AND ')}
       ORDER BY created_at DESC
       LIMIT 200`,
      params
    );
    res.json({ subscribers: rows });
  } catch (err) {
    console.error('List subscribers failed:', err);
    res.status(500).json({ message: 'Could not load subscribers.' });
  }
});

// Admin: one subscriber's details
app.get('/api/admin/subscribers/:id', async (req: Request, res: Response) => {
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT id, full_name, firm_name, mobile, email, business_type, city, state,
              account_status, block_reason, verification_status, must_change_pin,
                          active_device_id, plan_expires_at, terms_accepted_at, created_at,
              (SELECT name FROM plans WHERE plans.id = users.plan_id) AS plan_name
       FROM users
       WHERE id = ? AND account_type = 'subscriber'
       AND (block_reason IS NULL OR block_reason <> 'Account deleted by user')
       LIMIT 1`,
      [req.params.id]
    );
    if (!rows[0]) {
      res.status(404).json({ message: 'Subscriber not found.' });
      return;
    }
    res.json({ subscriber: rows[0] });
  } catch (err) {
    console.error('Subscriber details failed:', err);
    res.status(500).json({ message: 'Could not load the subscriber.' });
  }
});

// Admin: block a subscriber (reason is required, SRD 13.3.5)
app.post('/api/admin/subscribers/:id/block', async (req: Request, res: Response) => {
  const reason = String(req.body?.reason ?? '').trim();
  if (reason.length < 3 || reason.length > 255) {
    res.status(400).json({ message: 'Enter a reason of 3 to 255 characters.' });
    return;
  }

  try {
    const [rows] = await db.query<RowDataPacket[]>(
      "SELECT id, firm_name, mobile FROM users WHERE id = ? AND account_type = 'subscriber' LIMIT 1",
      [req.params.id]
    );
    const user = rows[0];
    if (!user) {
      res.status(404).json({ message: 'Subscriber not found.' });
      return;
    }

    await db.query(
      "UPDATE users SET account_status = 'blocked', block_reason = ?, active_device_id = NULL WHERE id = ?",
      [reason, user.id]
    );
    addAuditLog(
      `Blocked account (${reason})`,
      `${user.firm_name} (${user.mobile})`,
      res.locals.admin.name
    );
    res.json({ message: 'Subscriber blocked.' });
  } catch (err) {
    console.error('Block failed:', err);
    res.status(500).json({ message: 'Could not block the subscriber.' });
  }
});

// Admin: unblock a subscriber
app.post('/api/admin/subscribers/:id/unblock', async (req: Request, res: Response) => {
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      "SELECT id, firm_name, mobile FROM users WHERE id = ? AND account_type = 'subscriber' LIMIT 1",
      [req.params.id]
    );
    const user = rows[0];
    if (!user) {
      res.status(404).json({ message: 'Subscriber not found.' });
      return;
    }

    await db.query(
      "UPDATE users SET account_status = 'active', block_reason = NULL WHERE id = ?",
      [user.id]
    );
    addAuditLog(
      'Unblocked account',
      `${user.firm_name} (${user.mobile})`,
      res.locals.admin.name
    );
    res.json({ message: 'Subscriber unblocked.' });
  } catch (err) {
    console.error('Unblock failed:', err);
    res.status(500).json({ message: 'Could not unblock the subscriber.' });
  }
});

// Admin: dashboard counts (SRD 13.2)
app.get('/api/admin/stats', async (_req: Request, res: Response) => {
  try {
    const [subs] = await db.query<RowDataPacket[]>(
      `SELECT
         COUNT(*) AS total,
         SUM(created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)) AS new_this_week,
         SUM(verification_status = 'pending') AS verification_pending,
         SUM(verification_status = 'approved') AS verified,
         SUM(account_status = 'blocked') AS blocked
       FROM users
       WHERE account_type = 'subscriber'
         AND (block_reason IS NULL OR block_reason <> 'Account deleted by user')`
    );
    const [pins] = await db.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS open_requests FROM pin_reset_requests WHERE status = 'open'"
    );

    const s = subs[0];
    const total = Number(s.total || 0);
    const blocked = Number(s.blocked || 0);

    res.json({
      totalSubscribers: total,
      newThisWeek: Number(s.new_this_week || 0),
      // Plans are not built yet, so every active account is at Free level
      freeUsers: total - blocked,
      verificationPending: Number(s.verification_pending || 0),
      verified: Number(s.verified || 0),
      blocked,
      openPinRequests: Number(pins[0].open_requests || 0),
    });
  } catch (err) {
    console.error('Dashboard stats failed:', err);
    res.status(500).json({ message: 'Could not load the dashboard.' });
  }
});

app.post('/api/admin/subscribers/:id/plan', async (req: Request, res: Response) => {
  const days = Number(req.body?.days);
  if (!Number.isInteger(days) || days < 0 || days > 365) {
    res.status(400).json({ message: 'Days must be a whole number from 0 to 365.' });
    return;
  }

  try {
    const [rows] = await db.query<RowDataPacket[]>(
      "SELECT id, firm_name, mobile, plan_id FROM users WHERE id = ? AND account_type = 'subscriber' LIMIT 1",
      [req.params.id]
    );
    const user = rows[0];
    if (!user) {
      res.status(404).json({ message: 'Subscriber not found.' });
      return;
    }

    if (days === 0) {
      await db.query('UPDATE users SET plan_expires_at = NULL WHERE id = ?', [user.id]);
      addAuditLog('Removed plan (back to Free)', `${user.firm_name} (${user.mobile})`, res.locals.admin.name);
      res.json({ message: 'Plan updated.' });
      return;
    }

    // Which plan to give. If none is sent, keep the plan the user already has.
    let planId = Number(req.body?.planId);
    if (!Number.isInteger(planId) || planId <= 0) planId = Number(user.plan_id);

    const [planRows] = await db.query<RowDataPacket[]>(
      'SELECT id, name, is_free, is_active FROM plans WHERE id = ? LIMIT 1',
      [planId]
    );
    const plan = planRows[0];
    if (!plan || plan.is_free) {
      res.status(400).json({ message: 'Choose a paid plan to give.' });
      return;
    }
    if (!plan.is_active) {
      res.status(400).json({ message: 'This plan was removed. Restore it or choose another plan.' });
      return;
    }

    await db.query(
      `UPDATE users
       SET plan_id = ?,
           plan_expires_at = DATE_ADD(GREATEST(COALESCE(plan_expires_at, NOW()), NOW()), INTERVAL ? DAY)
       WHERE id = ?`,
      [plan.id, days, user.id]
    );
    addAuditLog(
      `Gave "${plan.name}" plan for ${days} days`,
      `${user.firm_name} (${user.mobile})`,
      res.locals.admin.name
    );
    res.json({ message: 'Plan updated.' });
  } catch (err) {
    console.error('Update plan failed:', err);
    res.status(500).json({ message: 'Could not update the plan.' });
  }
});

// Admin: offers list (SRD 13.4.1)
app.get('/api/admin/offers', async (req: Request, res: Response) => {
  const status = String(req.query.status ?? 'all');
  const search = String(req.query.search ?? '').trim().slice(0, 50);

  const where: string[] = ['1 = 1'];
  const params: any[] = [];

  if (status === 'active') where.push("o.status = 'active' AND o.valid_until > NOW()");
  if (status === 'expired') where.push("o.status = 'active' AND o.valid_until <= NOW()");
  if (status === 'removed') where.push("o.status = 'removed'");
  if (search) {
    where.push('(o.polymer LIKE ? OR o.city LIKE ? OR u.firm_name LIKE ? OR u.mobile LIKE ?)');
    const like = `%${search}%`;
    params.push(like, like, like, like);
  }

  try {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT o.id, o.offer_type, o.polymer, o.product_form, o.grade, o.quantity, o.unit,
              o.price_per_kg, o.negotiable, o.city, o.state, o.status, o.remove_reason,
              o.valid_until, o.created_at, o.views,
              u.full_name, u.firm_name, u.mobile,
              CASE WHEN o.status = 'active' AND o.valid_until <= NOW() THEN 'expired' ELSE o.status END AS display_status
       FROM offers o
       JOIN users u ON u.id = o.user_id
       WHERE ${where.join(' AND ')}
       ORDER BY o.created_at DESC
       LIMIT 200`,
      params
    );
    res.json({ offers: rows });
  } catch (err) {
    console.error('Admin offers failed:', err);
    res.status(500).json({ message: 'Could not load offers.' });
  }
});

// Admin: remove an offer, reason required (SRD 13.4.2)
app.post('/api/admin/offers/:id/remove', async (req: Request, res: Response) => {
  const reason = String(req.body?.reason ?? '').trim();
  if (reason.length < 3 || reason.length > 255) {
    res.status(400).json({ message: 'Enter a reason of 3 to 255 characters.' });
    return;
  }
  try {
    const [result] = await db.query<ResultSetHeader>(
      "UPDATE offers SET status = 'removed', remove_reason = ? WHERE id = ? AND status <> 'removed'",
      [reason, req.params.id]
    );
    if (result.affectedRows === 0) {
      res.status(404).json({ message: 'Offer not found.' });
      return;
    }
    addAuditLog(`Removed offer #${req.params.id} (${reason})`, `Offer #${req.params.id}`, res.locals.admin.name);
    res.json({ message: 'Offer removed.' });
  } catch (err) {
    console.error('Admin remove offer failed:', err);
    res.status(500).json({ message: 'Could not remove the offer.' });
  }
});

// Admin: restore a removed offer
app.post('/api/admin/offers/:id/restore', async (req: Request, res: Response) => {
  try {
    const [result] = await db.query<ResultSetHeader>(
      "UPDATE offers SET status = 'active', remove_reason = NULL WHERE id = ? AND status = 'removed'",
      [req.params.id]
    );
    if (result.affectedRows === 0) {
      res.status(404).json({ message: 'Removed offer not found.' });
      return;
    }
    addAuditLog(`Restored offer #${req.params.id}`, `Offer #${req.params.id}`, res.locals.admin.name);
    res.json({ message: 'Offer restored.' });
  } catch (err) {
    console.error('Admin restore offer failed:', err);
    res.status(500).json({ message: 'Could not restore the offer.' });
  }
});

// Admin: offer numbers for the dashboard (SRD 13.2)
app.get('/api/admin/offer-stats', async (_req: Request, res: Response) => {
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT
         SUM(status = 'active' AND valid_until > NOW()) AS active_offers,
         SUM(created_at >= CURDATE()) AS posted_today,
         SUM(status = 'active' AND valid_until <= NOW()) AS expired,
         SUM(status = 'removed') AS removed,
         SUM(status = 'active' AND valid_until > NOW() AND offer_type = 'buy') AS buy_offers,
         SUM(status = 'active' AND valid_until > NOW() AND offer_type = 'sell') AS sell_offers
       FROM offers`
    );
    const r = rows[0];
    res.json({
      activeOffers: Number(r.active_offers || 0),
      postedToday: Number(r.posted_today || 0),
      expired: Number(r.expired || 0),
      removed: Number(r.removed || 0),
      buyOffers: Number(r.buy_offers || 0),
      sellOffers: Number(r.sell_offers || 0),
    });
  } catch (err) {
    console.error('Offer stats failed:', err);
    res.status(500).json({ message: 'Could not load offer numbers.' });
  }
});

// Admin: all rate rows with their current rate (SRD 13.5.1)
app.get('/api/admin/rates', async (_req: Request, res: Response) => {
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT id, category, unit, polymer, product_form, grade, show_to_free, current_rate, previous_rate, updated_at
       FROM rate_items WHERE active = 1
       ORDER BY polymer, product_form, grade`
    );
    res.json({ items: rows });
  } catch (err) {
    console.error('Admin rates failed:', err);
    res.status(500).json({ message: 'Could not load rates.' });
  }
});

// Admin: add a new product rate row (other category)
// Admin: choices for the Add Product form (your fixed lists + anything already added as plastic)
app.get('/api/admin/rates/options', async (_req: Request, res: Response) => {
  try {
    const fromRates = async (column: 'polymer' | 'product_form' | 'grade'): Promise<string[]> => {
      const [rows] = await db.query<RowDataPacket[]>(
        `SELECT DISTINCT TRIM(${column}) AS v FROM rate_items
         WHERE category = 'plastic' AND ${column} IS NOT NULL AND TRIM(${column}) NOT IN ('', '-')
         ORDER BY v`
      );
      return rows.map((r) => String(r.v));
    };
    const merge = (base: string[], extra: string[]) => {
      const seen = new Set(base.map((b) => b.toLowerCase()));
      return [...base, ...extra.filter((e) => !seen.has(e.toLowerCase()))];
    };
    res.json({
      polymers: merge(OFFER_OPTIONS.polymers, await fromRates('polymer')),
      productForms: merge(OFFER_OPTIONS.productForms, await fromRates('product_form')),
      grades: merge(OFFER_OPTIONS.grades, await fromRates('grade')),
    });
  } catch (err) {
    console.error('Rate options failed:', err);
    res.status(500).json({ message: 'Could not load the product choices.' });
  }
});

// Admin: add a product. Category "plastic" (polymer, form, grade) or "other" (name, type).
app.post('/api/admin/rates', async (req: Request, res: Response) => {
  const category = req.body?.category === 'plastic' ? 'plastic' : 'other';
  const unit = req.body?.unit === 'tonne' ? 'tonne' : 'kg';
  const showToFree =
    req.body?.showToFree === true || req.body?.show_to_free === 1 || req.body?.show_to_free === true ? 1 : 0;
  const rateText = String(req.body?.rate ?? '').trim();

  const text = (v: unknown) => String(v ?? '').trim();
  let polymer = category === 'plastic' ? text(req.body?.polymer) : text(req.body?.name);
  let productForm = category === 'plastic' ? text(req.body?.productForm) : text(req.body?.type);
  let grade = category === 'plastic' ? text(req.body?.grade) : '';

  if (polymer.length < 2 || polymer.length > 30) {
    res.status(400).json({
      message: category === 'plastic' ? 'Polymer must be 2 to 30 characters.' : 'Product name must be 2 to 30 characters.',
    });
    return;
  }
  if (productForm.length > 30 || grade.length > 30) {
    res.status(400).json({ message: 'Product form, type and grade can be up to 30 characters.' });
    return;
  }

  let currentRate: number | null = null;
  if (rateText !== '') {
    if (!/^\d+(\.\d{1,2})?$/.test(rateText) || Number(rateText) <= 0 || Number(rateText) > 10000000) {
      res.status(400).json({ message: 'Rate must be more than 0, with up to 2 decimals.' });
      return;
    }
    currentRate = Number(rateText);
  }

  try {
    // Plastic: keep the spelling that already exists ("hdpe" becomes "HDPE")
    if (category === 'plastic') {
      const known = async (
        column: 'polymer' | 'product_form' | 'grade',
        value: string,
        defaults: string[]
      ): Promise<string> => {
        if (!value) return '-';
        const [rows] = await db.query<RowDataPacket[]>(
          `SELECT ${column} AS v FROM rate_items
           WHERE category = 'plastic' AND LOWER(TRIM(${column})) = LOWER(?) LIMIT 1`,
          [value]
        );
        if (rows[0]?.v) return String(rows[0].v);
        return defaults.find((d) => d.toLowerCase() === value.toLowerCase()) ?? value;
      };
      polymer = await known('polymer', polymer, OFFER_OPTIONS.polymers);
      productForm = await known('product_form', productForm, OFFER_OPTIONS.productForms);
      grade = await known('grade', grade, OFFER_OPTIONS.grades);
    } else {
      productForm = productForm || '-';
      grade = '-';
    }

    const [result] = await db.query<ResultSetHeader>(
      `INSERT INTO rate_items
        (category, unit, polymer, product_form, grade, show_to_free, active, current_rate, previous_rate, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, NULL, ?)`,
      [category, unit, polymer, productForm, grade, showToFree, currentRate, currentRate !== null ? new Date() : null]
    );
    const label = [polymer, productForm, grade].filter((p) => p && p !== '-').join(' - ');
    addAuditLog(
      `Added ${category} rate item #${result.insertId} (${label})`,
      `${unit}, free=${showToFree}`,
      res.locals.admin.name
    );
    res.json({ message: 'Rate item added.', id: result.insertId });
  } catch (err: any) {
    if (err?.code === 'ER_DUP_ENTRY') {
      res.status(409).json({ message: 'A rate item with this name already exists.' });
      return;
    }
    console.error('Add rate item failed:', err);
    res.status(500).json({ message: 'Could not add rate item.' });
  }
});

// Admin: edit an existing rate item (name, unit, showToFree, rate)
app.put('/api/admin/rates/:id', async (req: Request, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ message: 'Invalid rate item id.' });
    return;
  }

  try {
    const [existingRows] = await db.query<RowDataPacket[]>(
      'SELECT id, category, unit, polymer, show_to_free, current_rate FROM rate_items WHERE id = ? LIMIT 1',
      [id]
    );
    const existing = existingRows[0];
    if (!existing) {
      res.status(404).json({ message: 'Rate row not found.' });
      return;
    }

    const nextName =
      req.body?.name !== undefined ? String(req.body.name).trim() : String(existing.polymer);
    if (existing.category === 'other' && (nextName.length < 2 || nextName.length > 30)) {
      res.status(400).json({ message: 'Product name must be 2 to 30 characters.' });
      return;
    }

    const nextUnit =
      req.body?.unit === 'tonne' || req.body?.unit === 'kg'
        ? req.body.unit
        : existing.unit || 'kg';

    const nextFree =
      req.body?.showToFree !== undefined
        ? req.body.showToFree ? 1 : 0
        : req.body?.show_to_free !== undefined
          ? req.body.show_to_free ? 1 : 0
          : existing.show_to_free;

    let nextRate: number | null = existing.current_rate === null ? null : Number(existing.current_rate);
    let prevRate: number | null = null;
    let touchTime = false;

    if (req.body?.rate !== undefined && String(req.body.rate).trim() !== '') {
      const rateText = String(req.body.rate).trim();
      if (!/^\d+(\.\d{1,2})?$/.test(rateText) || Number(rateText) <= 0 || Number(rateText) > 10000000) {
        res.status(400).json({ message: 'Rate must be more than 0, with up to 2 decimals.' });
        return;
      }
      const parsed = Number(rateText);
      if (existing.current_rate !== null && Number(existing.current_rate) !== parsed) {
        prevRate = Number(existing.current_rate);
      }
      nextRate = parsed;
      touchTime = true;
    }

    if (touchTime) {
      await db.query(
        `UPDATE rate_items
         SET polymer = ?, unit = ?, show_to_free = ?, current_rate = ?,
             previous_rate = COALESCE(?, previous_rate), updated_at = NOW()
         WHERE id = ?`,
        [existing.category === 'other' ? nextName : existing.polymer, nextUnit, nextFree, nextRate, prevRate, id]
      );
    } else {
      await db.query(
        `UPDATE rate_items
         SET polymer = ?, unit = ?, show_to_free = ?
         WHERE id = ?`,
        [existing.category === 'other' ? nextName : existing.polymer, nextUnit, nextFree, id]
      );
    }

    addAuditLog(`Updated rate item #${id} (${nextName})`, `${nextUnit}, free=${nextFree}`, res.locals.admin.name);
    res.json({ message: 'Rate item updated.' });
  } catch (err: any) {
    if (err?.code === 'ER_DUP_ENTRY') {
      res.status(409).json({ message: 'Duplicate rate item name.' });
      return;
    }
    console.error('Update rate item failed:', err);
    res.status(500).json({ message: 'Could not update rate item.' });
  }
});

// Admin: delete a rate item
// app.delete('/api/admin/rates/:id', async (req: Request, res: Response) => {
//   const id = Number(req.params.id);
//   if (!Number.isInteger(id) || id <= 0) {
//     res.status(400).json({ message: 'Invalid rate item id.' });
//     return;
//   }

//   try {
//     const [rows] = await db.query<RowDataPacket[]>(
//       'SELECT id, polymer, unit FROM rate_items WHERE id = ? LIMIT 1',
//       [id]
//     );
//     const item = rows[0];
//     if (!item) {
//       res.status(404).json({ message: 'Rate row not found.' });
//       return;
//     }

//     await db.query('DELETE FROM rate_items WHERE id = ?', [id]);
//     addAuditLog(`Deleted rate item #${id} (${item.polymer})`, `${item.unit || 'kg'}`, res.locals.admin.name);
//     res.json({ message: 'Rate item deleted.' });
//   } catch (err: any) {
//     if (err?.code === 'ER_ROW_IS_REFERENCED_2') {
//       res.status(409).json({ message: 'Cannot delete rate item because rate history references it.' });
//       return;
//     }
//     console.error('Delete rate item failed:', err);
//     res.status(500).json({ message: 'Could not delete rate item.' });
//   }
// });

// Admin: delete a rate item together with its rate history
app.delete('/api/admin/rates/:id', async (req: Request, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ message: 'Invalid rate item id.' });
    return;
  }

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.query<RowDataPacket[]>(
      'SELECT id, polymer, product_form, grade, unit FROM rate_items WHERE id = ? LIMIT 1 FOR UPDATE',
      [id]
    );
    const item = rows[0];
    if (!item) {
      await conn.rollback();
      res.status(404).json({ message: 'Rate row not found.' });
      return;
    }

    await conn.query('DELETE FROM rate_history WHERE item_id = ?', [id]);
    await conn.query('DELETE FROM rate_items WHERE id = ?', [id]);
    await conn.commit();

    const name = [item.polymer, item.product_form, item.grade]
      .filter((p) => p && p !== '-')
      .join(' - ');
    addAuditLog(`Deleted rate item #${id} (${name})`, `${item.unit || 'kg'}`, res.locals.admin.name);
    res.json({ message: 'Rate item deleted.' });
  } catch (err: any) {
    await conn.rollback();
    if (err?.code === 'ER_ROW_IS_REFERENCED_2') {
      res.status(409).json({ message: 'Cannot delete this rate item because other data uses it.' });
      return;
    }
    console.error('Delete rate item failed:', err);
    res.status(500).json({ message: 'Could not delete rate item.' });
  } finally {
    conn.release();
  }
});

// Admin: publish rates (SRD 13.5.4). Rate: number, up to 2 decimals, more than 0.
app.post('/api/admin/rates/publish', async (req: Request, res: Response) => {
  const list = Array.isArray(req.body?.rates) ? req.body.rates : [];
  if (list.length === 0 || list.length > 200) {
    res.status(400).json({ message: 'Send between 1 and 200 rates.' });
    return;
  }

  const entries: { id: number; rate: number }[] = [];
  for (const r of list) {
    const id = Number(r?.id);
    const text = String(r?.rate ?? '').trim();
    if (text === '') continue; // rows with no rate are skipped
    if (!Number.isInteger(id) || !/^\d+(\.\d{1,2})?$/.test(text) || Number(text) <= 0) {
      res.status(400).json({ message: 'Every rate must be more than 0, with up to 2 decimals.' });
      return;
    }
    entries.push({ id, rate: Number(text) });
  }

  try {
    const result = await publishRates(entries, res.locals.admin.name);
        if (result.changed > 0) {
      sendPushToAllUsers("Today's rates updated", 'Scrap prices have changed. Tap to see the latest rates.', { type: 'rates' });
    }
    res.json({ message: 'Rates published.', ...result });
  } catch (err) {
    console.error('Publish rates failed:', err);
    res.status(500).json({ message: 'Could not publish the rates.' });
  }
});

// Admin: choose which rows Free users can see (SRD 13.5.3)
app.post('/api/admin/rates/:id/free', async (req: Request, res: Response) => {
  const show = req.body?.show === true ? 1 : 0;
  try {
    const [result] = await db.query<ResultSetHeader>(
      'UPDATE rate_items SET show_to_free = ? WHERE id = ?',
      [show, req.params.id]
    );
    if (result.affectedRows === 0) {
      res.status(404).json({ message: 'Rate row not found.' });
      return;
    }
    res.json({ message: 'Updated.' });
  } catch (err) {
    console.error('Update show_to_free failed:', err);
    res.status(500).json({ message: 'Could not update the row.' });
  }
});

// Admin: get latest verification request & uploaded documents for a subscriber
app.get('/api/admin/subscribers/:id/verification', async (req: Request, res: Response) => {
  try {
    const [reqRows] = await db.query<RowDataPacket[]>(
      `SELECT vr.id, vr.user_id, vr.gstin, vr.pan, vr.address, vr.pin_code,
              vr.status, vr.rejection_reason, vr.submitted_at, vr.reviewed_at,
              u.full_name, u.firm_name, u.mobile, u.business_type, u.verification_status
       FROM verification_requests vr
       JOIN users u ON u.id = vr.user_id
       WHERE vr.user_id = ?
       ORDER BY vr.id DESC
       LIMIT 1`,
      [req.params.id]
    );

    const request = reqRows[0] ?? null;
    if (!request) {
      res.json({ request: null, documents: [] });
      return;
    }

    const [docRows] = await db.query<RowDataPacket[]>(
      `SELECT id, request_id, doc_type, file_name, mime_type, file_size, uploaded_at
       FROM verification_documents
       WHERE request_id = ?
       ORDER BY id ASC`,
      [request.id]
    );

    res.json({ request, documents: docRows });
  } catch (err) {
    console.error('Admin get verification failed:', err);
    res.status(500).json({ message: 'Could not load verification documents.' });
  }
});

// Admin: view/download one private verification document safely
app.get('/api/admin/verification-documents/:docId/file', async (req: Request, res: Response) => {
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT id, file_name, mime_type, storage_path
       FROM verification_documents
       WHERE id = ?
       LIMIT 1`,
      [req.params.docId]
    );
    const doc = rows[0];
    if (!doc) {
      res.status(404).json({ message: 'Document not found.' });
      return;
    }

    const safeFileName = path.basename(String(doc.storage_path));
    const fullPath = path.resolve(VERIFICATION_UPLOAD_DIR, safeFileName);
    if (!fullPath.startsWith(VERIFICATION_UPLOAD_DIR + path.sep)) {
      res.status(400).json({ message: 'Invalid file path.' });
      return;
    }
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ message: 'File missing on server.' });
      return;
    }

    res.setHeader('Content-Type', doc.mime_type || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(doc.file_name)}"`);
    fs.createReadStream(fullPath).pipe(res);
  } catch (err) {
    console.error('Admin view document failed:', err);
    res.status(500).json({ message: 'Could not open document.' });
  }
});

// Admin: approve verification request (SRD 1.2.10.3 & 13.3.3)
app.post('/api/admin/verification/:requestId/approve', async (req: Request, res: Response) => {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.query<RowDataPacket[]>(
      `SELECT vr.id, vr.user_id, vr.status, u.firm_name, u.mobile
       FROM verification_requests vr
       JOIN users u ON u.id = vr.user_id
       WHERE vr.id = ?
       LIMIT 1 FOR UPDATE`,
      [req.params.requestId]
    );
    const vr = rows[0];
    if (!vr) {
      await conn.rollback();
      res.status(404).json({ message: 'Verification request not found.' });
      return;
    }

    await conn.query(
      `UPDATE verification_requests
       SET status = 'approved', rejection_reason = NULL, reviewed_at = NOW()
       WHERE id = ?`,
      [vr.id]
    );
    await conn.query(
      `UPDATE users SET verification_status = 'approved' WHERE id = ?`,
      [vr.user_id]
    );
    await conn.query(
      `INSERT INTO notifications (user_id, type, title, body)
       VALUES (?, 'verification', 'Verification approved', 'Your business documents are approved. Your Verified badge is now active.')`,
      [vr.user_id]
    );

    await conn.commit();
        sendPushToUsers([vr.user_id], 'Verification approved', 'Your business documents are approved. Your Verified badge is now active.', { type: 'verification' });
    addAuditLog(
      `Approved verification request #${vr.id}`,
      `${vr.firm_name} (${vr.mobile})`,
      res.locals.admin.name
    );
    res.json({ message: 'Verification approved.' });
  } catch (err) {
    await conn.rollback();
    console.error('Approve verification failed:', err);
    res.status(500).json({ message: 'Could not approve verification.' });
  } finally {
    conn.release();
  }
});

// Admin: reject verification request with a reason (SRD 1.2.10.4 & 13.3.4)
app.post('/api/admin/verification/:requestId/reject', async (req: Request, res: Response) => {
  const reason = String(req.body?.reason ?? '').trim();
  if (reason.length < 3 || reason.length > 255) {
    res.status(400).json({ message: 'Enter a rejection reason of 3 to 255 characters.' });
    return;
  }

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.query<RowDataPacket[]>(
      `SELECT vr.id, vr.user_id, vr.status, u.firm_name, u.mobile
       FROM verification_requests vr
       JOIN users u ON u.id = vr.user_id
       WHERE vr.id = ?
       LIMIT 1 FOR UPDATE`,
      [req.params.requestId]
    );
    const vr = rows[0];
    if (!vr) {
      await conn.rollback();
      res.status(404).json({ message: 'Verification request not found.' });
      return;
    }

    await conn.query(
      `UPDATE verification_requests
       SET status = 'rejected', rejection_reason = ?, reviewed_at = NOW()
       WHERE id = ?`,
      [reason, vr.id]
    );
    await conn.query(
      `UPDATE users SET verification_status = 'rejected' WHERE id = ?`,
      [vr.user_id]
    );
    await conn.query(
      `INSERT INTO notifications (user_id, type, title, body)
       VALUES (?, 'verification', 'Verification rejected', ?)`,
      [vr.user_id, `Reason: ${reason}. You can update and submit your documents again.`]
    );

    await conn.commit();
        sendPushToUsers([vr.user_id], 'Verification rejected', `Reason: ${reason}. You can update and submit your documents again.`, { type: 'verification' });
    addAuditLog(
      `Rejected verification request #${vr.id} (${reason})`,
      `${vr.firm_name} (${vr.mobile})`,
      res.locals.admin.name
    );
    res.json({ message: 'Verification rejected.' });
  } catch (err) {
    await conn.rollback();
    console.error('Reject verification failed:', err);
    res.status(500).json({ message: 'Could not reject verification.' });
  } finally {
    conn.release();
  }
});

// 5. Admin: List All Users & Audit Logs
app.get('/api/admin/dashboard', (_req: Request, res: Response) => {
  const safeUsers = users.map(({ pin: _hiddenPin, ...rest }) => rest);
  res.json({ users: safeUsers, auditLogs });
});

// 6. Admin: Extend Pro Subscription
app.post('/api/admin/users/:id/extend-pro', (req: Request, res: Response) => {
  const days = Number(req.body?.days) || 30;
  const user = users.find((u) => u.id === req.params.id);
  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  user.plan = 'PRO';
  user.status = 'ACTIVE';
  user.proExpiresAt = addDaysToExpiry(user.proExpiresAt, days);

  addAuditLog(
    `Extended Pro by +${days} days (new expiry: ${user.proExpiresAt})`,
    `${user.firmName} (${user.mobile})`,
    res.locals.admin.name
  );

  const { pin: _hiddenPin, ...safeUser } = user;
  res.json({ user: safeUser, auditLogs });
});

// 7. Admin: Downgrade to Free
app.post('/api/admin/users/:id/downgrade', (req: Request, res: Response) => {
  const user = users.find((u) => u.id === req.params.id);
  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  user.plan = 'FREE';
  user.proExpiresAt = null;
  addAuditLog(
    'Downgraded subscription to FREE',
    `${user.firmName} (${user.mobile})`,
    res.locals.admin.name
  );

  const { pin: _hiddenPin, ...safeUser } = user;
  res.json({ user: safeUser, auditLogs });
});

// 8. Admin: Toggle Verified Badge
app.post('/api/admin/users/:id/toggle-verify', (req: Request, res: Response) => {
  const user = users.find((u) => u.id === req.params.id);
  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  user.verified = !user.verified;
  addAuditLog(
    user.verified ? 'Approved Verified badge (KYC)' : 'Revoked Verified badge',
    `${user.firmName} (${user.mobile})`,
    res.locals.admin.name
  );

  const { pin: _hiddenPin, ...safeUser } = user;
  res.json({ user: safeUser, auditLogs });
});

// 9. Admin: Reset User 6-Digit PIN
app.post('/api/admin/users/:id/reset-pin', (req: Request, res: Response) => {
  const newPin = String(req.body?.newPin || '').trim();
  if (!/^\d{6}$/.test(newPin)) {
    res.status(400).json({ error: 'New PIN must be exactly 6 digits.' });
    return;
  }

  const user = users.find((u) => u.id === req.params.id);
  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  user.pin = newPin;
  user.tokenVersion += 1; // Force re-login with new PIN
  addAuditLog(
    'Reset 6-digit login PIN',
    `${user.firmName} (${user.mobile})`,
    res.locals.admin.name
  );

  const { pin: _hiddenPin, ...safeUser } = user;
  res.json({ user: safeUser, auditLogs });
});

// 10. Admin: Remove or Restore User Account
app.post('/api/admin/users/:id/toggle-status', (req: Request, res: Response) => {
  const user = users.find((u) => u.id === req.params.id);
  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  user.status = user.status === 'ACTIVE' ? 'REMOVED' : 'ACTIVE';
  if (user.status === 'REMOVED') {
    user.plan = 'FREE';
    user.proExpiresAt = null;
    user.tokenVersion += 1;
  }

  addAuditLog(
    user.status === 'REMOVED'
      ? 'Removed user account & revoked active access'
      : 'Restored removed user account',
    `${user.firmName} (${user.mobile})`,
    res.locals.admin.name
  );

  const { pin: _hiddenPin, ...safeUser } = user;
  res.json({ user: safeUser, auditLogs });
});

// ===================== NEWS =====================

// ===== COMPLAINTS =====
const MAX_OPEN_COMPLAINTS = 3;

async function ensureComplaintsTable() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS complaints (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      message VARCHAR(500) NOT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'open',
      admin_reply VARCHAR(500) NULL,
      resolved_by VARCHAR(100) NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      resolved_at DATETIME NULL,
      INDEX idx_complaints_user (user_id),
      INDEX idx_complaints_status (status, created_at)
    )
  `);
}
ensureComplaintsTable().catch((err) => console.error('Complaints table setup failed:', err));

// User: send a complaint
app.post('/api/complaints', requireUser, async (req: Request, res: Response) => {
  const userId = res.locals.userId as number;
  const message = String(req.body?.message ?? '').trim();

  if (message.length < 10 || message.length > 500) {
    res.status(400).json({ error: 'Complaint must be 10 to 500 characters.' });
    return;
  }

  try {
    const [open] = await db.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS n FROM complaints WHERE user_id = ? AND status = 'open'",
      [userId]
    );
    if (Number(open[0].n) >= MAX_OPEN_COMPLAINTS) {
      res.status(403).json({
        error: `You already have ${MAX_OPEN_COMPLAINTS} open complaints. Please wait for admin to reply.`,
      });
      return;
    }

    const [ins] = await db.query<ResultSetHeader>(
      'INSERT INTO complaints (user_id, message) VALUES (?, ?)',
      [userId, message]
    );
    res.status(201).json({ message: 'Complaint sent. Admin will reply soon.', id: ins.insertId });
  } catch (err) {
    console.error('Submit complaint failed:', err);
    res.status(500).json({ error: 'Could not send your complaint.' });
  }
});

// User: my complaints
app.get('/api/complaints/mine', requireUser, async (_req: Request, res: Response) => {
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT id, message, status, admin_reply, created_at, resolved_at
       FROM complaints
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 30`,
      [res.locals.userId]
    );
    res.json({
      complaints: rows.map((r) => ({
        id: r.id,
        message: r.message,
        status: r.status,
        adminReply: r.admin_reply,
        createdAt: r.created_at,
        resolvedAt: r.resolved_at,
      })),
    });
  } catch (err) {
    console.error('My complaints failed:', err);
    res.status(500).json({ error: 'Could not load your complaints.' });
  }
});

// Admin: list complaints (?status=open|resolved|all), open first
app.get('/api/admin/complaints', async (req: Request, res: Response) => {
  const status = String(req.query.status ?? 'all');
  const where: string[] = ['1 = 1'];
  const params: any[] = [];
  if (status === 'open' || status === 'resolved') {
    where.push('c.status = ?');
    params.push(status);
  }
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT c.id, c.user_id, c.message, c.status, c.admin_reply, c.resolved_by,
              c.created_at, c.resolved_at,
              u.full_name, u.firm_name, u.mobile
       FROM complaints c
       JOIN users u ON u.id = c.user_id
       WHERE ${where.join(' AND ')}
       ORDER BY c.status = 'open' DESC, c.created_at DESC
       LIMIT 200`,
      params
    );
    res.json({ complaints: rows });
  } catch (err) {
    console.error('Admin list complaints failed:', err);
    res.status(500).json({ message: 'Could not load complaints.' });
  }
});

// Admin: reply and mark resolved
app.post('/api/admin/complaints/:id/resolve', async (req: Request, res: Response) => {
  const reply = String(req.body?.reply ?? '').trim();
  if (reply.length < 3 || reply.length > 500) {
    res.status(400).json({ message: 'Enter a reply of 3 to 500 characters.' });
    return;
  }

  try {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT c.id, c.user_id, c.status, u.firm_name, u.mobile
       FROM complaints c
       JOIN users u ON u.id = c.user_id
       WHERE c.id = ?
       LIMIT 1`,
      [req.params.id]
    );
    const c = rows[0];
    if (!c) {
      res.status(404).json({ message: 'Complaint not found.' });
      return;
    }

    const [result] = await db.query<ResultSetHeader>(
      `UPDATE complaints
       SET status = 'resolved', admin_reply = ?, resolved_by = ?, resolved_at = NOW()
       WHERE id = ? AND status = 'open'`,
      [reply, res.locals.admin.name, c.id]
    );
    if (result.affectedRows === 0) {
      res.status(400).json({ message: 'This complaint is already resolved.' });
      return;
    }

    // The notice must never break the resolve itself
    try {
      await db.query(
        "INSERT INTO notifications (user_id, type, title, body) VALUES (?, 'complaint', 'Complaint resolved', ?)",
        [c.user_id, `Admin replied to your complaint: ${reply}`]
      );
    } catch (notifyErr) {
      console.error('Complaint notification failed:', notifyErr);
    }
    sendPushToUsers([c.user_id], 'Complaint resolved', `Admin replied to your complaint: ${reply}`, { type: 'complaint' });
    addAuditLog(`Resolved complaint #${c.id}`, `${c.firm_name} (${c.mobile})`, res.locals.admin.name);
    res.json({ message: 'Complaint resolved.' });
  } catch (err) {
    console.error('Resolve complaint failed:', err);
    res.status(500).json({ message: 'Could not resolve the complaint.' });
  }
});

// Admin: edit the reply of a resolved complaint
app.put('/api/admin/complaints/:id', async (req: Request, res: Response) => {
  const reply = String(req.body?.reply ?? '').trim();
  if (reply.length < 3 || reply.length > 500) {
    res.status(400).json({ message: 'Enter a reply of 3 to 500 characters.' });
    return;
  }
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT c.id, c.user_id, c.status, u.firm_name, u.mobile
       FROM complaints c JOIN users u ON u.id = c.user_id
       WHERE c.id = ? LIMIT 1`,
      [req.params.id]
    );
    const c = rows[0];
    if (!c) {
      res.status(404).json({ message: 'Complaint not found.' });
      return;
    }
    if (c.status !== 'resolved') {
      res.status(400).json({ message: 'Only a resolved complaint reply can be edited.' });
      return;
    }

    await db.query('UPDATE complaints SET admin_reply = ?, resolved_by = ? WHERE id = ?', [
      reply,
      res.locals.admin.name,
      c.id,
    ]);

    try {
      await db.query(
        "INSERT INTO notifications (user_id, type, title, body) VALUES (?, 'complaint', 'Complaint reply updated', ?)",
        [c.user_id, `Admin updated the reply to your complaint: ${reply}`]
      );
    } catch (notifyErr) {
      console.error('Complaint notification failed:', notifyErr);
    }
        sendPushToUsers([c.user_id], 'Complaint reply updated', `Admin updated the reply to your complaint: ${reply}`, { type: 'complaint' });
    addAuditLog(`Edited reply of complaint #${c.id}`, `${c.firm_name} (${c.mobile})`, res.locals.admin.name);
    res.json({ message: 'Reply updated.' });
  } catch (err) {
    console.error('Edit complaint reply failed:', err);
    res.status(500).json({ message: 'Could not update the reply.' });
  }
});

// Admin: delete a complaint permanently
app.delete('/api/admin/complaints/:id', async (req: Request, res: Response) => {
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT c.id, u.firm_name, u.mobile
       FROM complaints c JOIN users u ON u.id = c.user_id
       WHERE c.id = ? LIMIT 1`,
      [req.params.id]
    );
    const c = rows[0];
    if (!c) {
      res.status(404).json({ message: 'Complaint not found.' });
      return;
    }
    await db.query('DELETE FROM complaints WHERE id = ?', [c.id]);
    addAuditLog(`Deleted complaint #${c.id}`, `${c.firm_name} (${c.mobile})`, res.locals.admin.name);
    res.json({ message: 'Complaint deleted.' });
  } catch (err) {
    console.error('Delete complaint failed:', err);
    res.status(500).json({ message: 'Could not delete the complaint.' });
  }
});

const pool = db;
const NEWS_CATEGORIES = ['Prices', 'Policy', 'Market', 'General'];

async function ensureNewsTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS news (
      id INT AUTO_INCREMENT PRIMARY KEY,
      title VARCHAR(150) NOT NULL,
      body TEXT NOT NULL,
      category VARCHAR(20) NOT NULL DEFAULT 'General',
      source_name VARCHAR(80) NULL,
      link VARCHAR(500) NULL,
      status VARCHAR(10) NOT NULL DEFAULT 'published',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_news_created (created_at),
      INDEX idx_news_status (status)
    )
  `);
}

async function deleteOldNews() {
  const [result]: any = await pool.query(
    'DELETE FROM news WHERE created_at < (NOW() - INTERVAL 30 DAY)'
  );
  if (result?.affectedRows) console.log(`News cleanup: removed ${result.affectedRows} old item(s)`);
}

// async function deleteOldNotifications() {
//   await pool.query(
//     `DELETE FROM notification_reads
//      WHERE notification_id IN (
//        SELECT id FROM (
//          SELECT id FROM notifications WHERE created_at < (NOW() - INTERVAL 3 DAY)
//        ) AS old_notifs
//      )`
//   );
//   const [result]: any = await pool.query(
//     'DELETE FROM notifications WHERE created_at < (NOW() - INTERVAL 3 DAY)'
//   );
//   if (result?.affectedRows) {
//     console.log(`Notifications cleanup: removed ${result.affectedRows} old item(s)`);
//   }
// }

ensureNewsTable()
  .then(() => deleteOldNews())
  .catch((err) => console.error('News setup failed:', err));
setInterval(() => deleteOldNews().catch((e) => console.error('News cleanup failed:', e)), 24 * 60 * 60 * 1000);

function mapNews(r: any) {
  return {
    id: r.id,
    title: r.title,
    body: r.body,
    category: r.category,
    sourceName: r.source_name,
    link: r.link,
    status: r.status,
    createdAt: r.created_at,
  };
}

function cleanNewsInput(b: any): { error?: string; data?: any } {
  const title = String(b?.title ?? '').trim();
  const body = String(b?.body ?? '').trim();
  const category = String(b?.category ?? 'General').trim();
  const sourceName = String(b?.sourceName ?? '').trim();
  const link = String(b?.link ?? '').trim();

  if (title.length < 3 || title.length > 150) return { error: 'Title must be 3 to 150 characters.' };
  if (body.length < 10 || body.length > 5000) return { error: 'News text must be 10 to 5000 characters.' };
  if (!NEWS_CATEGORIES.includes(category)) return { error: 'Invalid category.' };
  if (sourceName.length > 80) return { error: 'Source name is too long (max 80).' };
  if (link && (!/^https?:\/\/\S+$/i.test(link) || link.length > 500)) {
    return { error: 'Link must start with http:// or https://' };
  }
  return { data: { title, body, category, sourceName: sourceName || null, link: link || null } };
}

// ---------- Admin ----------
app.get('/api/admin/news', async (req, res) => {
  try {
    const status = String(req.query.status ?? 'all');
    const where = status === 'published' || status === 'hidden' ? 'WHERE status = ?' : '';
    const params = where ? [status] : [];
    const [rows]: any = await pool.query(
      `SELECT * FROM news ${where} ORDER BY created_at DESC, id DESC`,
      params
    );
    res.json({ news: rows.map(mapNews) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load news.' });
  }
});

app.post('/api/admin/news', async (req, res) => {
  try {
    const { error, data } = cleanNewsInput(req.body);
    if (error) return res.status(400).json({ error });
    await pool.query(
      'INSERT INTO news (title, body, category, source_name, link) VALUES (?, ?, ?, ?, ?)',
      [data.title, data.body, data.category, data.sourceName, data.link]
    );
    sendPushToAllUsers('New news', data.title, { type: 'news' });
    res.json({ message: 'News posted.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not post news.' });
  }
});

app.put('/api/admin/news/:id', async (req, res) => {
  try {
    const { error, data } = cleanNewsInput(req.body);
    if (error) return res.status(400).json({ error });
    const [result]: any = await pool.query(
      'UPDATE news SET title = ?, body = ?, category = ?, source_name = ?, link = ? WHERE id = ?',
      [data.title, data.body, data.category, data.sourceName, data.link, Number(req.params.id)]
    );
    if (!result.affectedRows) return res.status(404).json({ error: 'News not found.' });
    res.json({ message: 'News updated.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not update news.' });
  }
});

app.patch('/api/admin/news/:id/status', async (req, res) => {
  try {
    const status = String(req.body?.status ?? '');
    if (status !== 'published' && status !== 'hidden') {
      return res.status(400).json({ error: 'Status must be published or hidden.' });
    }
    const [result]: any = await pool.query('UPDATE news SET status = ? WHERE id = ?', [
      status,
      Number(req.params.id),
    ]);
    if (!result.affectedRows) return res.status(404).json({ error: 'News not found.' });
    res.json({ message: status === 'hidden' ? 'News hidden.' : 'News is live again.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not change status.' });
  }
});

app.delete('/api/admin/news/:id', async (req, res) => {
  try {
    const [result]: any = await pool.query('DELETE FROM news WHERE id = ?', [Number(req.params.id)]);
    if (!result.affectedRows) return res.status(404).json({ error: 'News not found.' });
    res.json({ message: 'News deleted.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not delete news.' });
  }
});

// ---------- Users (everyone: Free and paid) ----------
app.get('/api/news', requireUser, async (req, res) => {
  try {
    const category = String(req.query.category ?? '');
    const limit = Math.min(Number(req.query.limit) || 50, 100);
    const catSql = NEWS_CATEGORIES.includes(category) ? 'AND category = ?' : '';
    const params: any[] = catSql ? [category, limit] : [limit];
    const [rows]: any = await pool.query(
      `SELECT * FROM news
       WHERE status = 'published' AND created_at >= (NOW() - INTERVAL 30 DAY) ${catSql}
       ORDER BY created_at DESC, id DESC
       LIMIT ?`,
      params
    );
    res.json({ news: rows.map(mapNews) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load news.' });
  }
});

app.get('/api/news/:id', requireUser, async (req, res) => {
  try {
    const [rows]: any = await pool.query(
      `SELECT * FROM news
       WHERE id = ? AND status = 'published' AND created_at >= (NOW() - INTERVAL 30 DAY)`,
      [Number(req.params.id)]
    );
    if (!rows.length) return res.status(404).json({ error: 'News not found.' });
    res.json({ news: mapNews(rows[0]) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load news.' });
  }
});

// ===== REPORTS (Excel downloads, admin only) =====
const REPORT_MONTHS = [1, 3, 6, 12];

function readReportMonths(req: Request): number | null {
  const m = Number(req.query.months);
  return REPORT_MONTHS.includes(m) ? m : null;
}

function addSheet(
  wb: ExcelJS.Workbook,
  name: string,
  columns: { header: string; key: string; width: number }[],
  rows: any[]
) {
  const ws = wb.addWorksheet(name);
  ws.columns = columns;
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  for (const r of rows) ws.addRow(r);
}

async function sendWorkbook(res: Response, wb: ExcelJS.Workbook, fileName: string) {
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  await wb.xlsx.write(res);
  res.end();
}

const FMT = "'%d-%m-%Y %H:%i'";

// Business report: one Excel file with several sheets
app.get('/api/admin/reports/business', async (req: Request, res: Response) => {
  const months = readReportMonths(req);
  if (!months) {
    res.status(400).json({ message: 'Choose 1, 3, 6 or 12 months.' });
    return;
  }

  try {
    const since = 'DATE_SUB(NOW(), INTERVAL ? MONTH)';

    const [users] = await db.query<RowDataPacket[]>(
      `SELECT id, full_name, firm_name, mobile, email, business_type, city, state,
              verification_status, account_status, DATE_FORMAT(created_at, ${FMT}) AS created_at
       FROM users
          WHERE account_type = 'subscriber' AND created_at >= ${since}
         AND (block_reason IS NULL OR block_reason <> 'Account deleted by user')
       ORDER BY created_at DESC LIMIT 50000`,
      [months]
    );

    const [planReqs] = await db.query<RowDataPacket[]>(
      `SELECT pr.id, u.firm_name, u.mobile, p.name AS plan_name, pr.amount, pr.duration_days,
              pr.status, pr.review_note,
              DATE_FORMAT(pr.created_at, ${FMT}) AS created_at,
              DATE_FORMAT(pr.reviewed_at, ${FMT}) AS reviewed_at
       FROM plan_requests pr
       JOIN users u ON u.id = pr.user_id
       JOIN plans p ON p.id = pr.plan_id
       WHERE pr.created_at >= ${since}
       ORDER BY pr.created_at DESC LIMIT 50000`,
      [months]
    );

    const [offers] = await db.query<RowDataPacket[]>(
      `SELECT o.id, o.offer_type, o.polymer, o.product_form, o.grade, o.quantity, o.unit,
              o.price_per_kg, o.negotiable, o.city, o.state, o.status, o.views, o.contact_taps,
              u.firm_name, u.mobile,
              DATE_FORMAT(o.created_at, ${FMT}) AS created_at,
              DATE_FORMAT(o.valid_until, ${FMT}) AS valid_until
       FROM offers o
       JOIN users u ON u.id = o.user_id
       WHERE o.created_at >= ${since}
       ORDER BY o.created_at DESC LIMIT 50000`,
      [months]
    );

    const [ads] = await db.query<RowDataPacket[]>(
      `SELECT a.id, a.product, a.ad_type, a.company, a.contact, a.status, a.theme, a.is_admin_ad,
              DATE_FORMAT(a.created_at, ${FMT}) AS created_at,
              DATE_FORMAT(a.starts_at, ${FMT}) AS starts_at,
              DATE_FORMAT(a.ends_at, ${FMT}) AS ends_at
       FROM ads a
       WHERE a.created_at >= ${since}
       ORDER BY a.created_at DESC LIMIT 50000`,
      [months]
    );

    const [rates] = await db.query<RowDataPacket[]>(
      `SELECT rh.id, ri.polymer, ri.product_form, ri.grade, rh.rate,
              DATE_FORMAT(rh.published_at, ${FMT}) AS published_at
       FROM rate_history rh
       JOIN rate_items ri ON ri.id = rh.item_id
       WHERE rh.published_at >= ${since}
       ORDER BY rh.published_at DESC LIMIT 50000`,
      [months]
    );

    const [complaints] = await db.query<RowDataPacket[]>(
      `SELECT c.id, u.firm_name, u.mobile, c.message, c.status, c.admin_reply, c.resolved_by,
              DATE_FORMAT(c.created_at, ${FMT}) AS created_at,
              DATE_FORMAT(c.resolved_at, ${FMT}) AS resolved_at
       FROM complaints c
       JOIN users u ON u.id = c.user_id
       WHERE c.created_at >= ${since}
       ORDER BY c.created_at DESC LIMIT 50000`,
      [months]
    );

    const count = (arr: RowDataPacket[], fn: (r: RowDataPacket) => boolean) => arr.filter(fn).length;
    const revenue = planReqs
      .filter((r) => r.status === 'approved')
      .reduce((sum, r) => sum + Number(r.amount || 0), 0);

    const wb = new ExcelJS.Workbook();

    addSheet(
      wb,
      'Summary',
      [
        { header: 'Item', key: 'item', width: 38 },
        { header: 'Value', key: 'value', width: 18 },
      ],
      [
        { item: 'Report period', value: `Last ${months} month(s)` },
        { item: 'Generated on', value: new Date().toLocaleString('en-IN') },
        { item: 'New users', value: users.length },
        { item: 'New users verified', value: count(users, (r) => r.verification_status === 'approved') },
        { item: 'Plan requests', value: planReqs.length },
        { item: 'Plan requests approved', value: count(planReqs, (r) => r.status === 'approved') },
        { item: 'Plan requests rejected', value: count(planReqs, (r) => r.status === 'rejected') },
        { item: 'Plan requests pending', value: count(planReqs, (r) => r.status === 'pending') },
        { item: 'Approved plan amount (Rs)', value: revenue },
        { item: 'Offers posted', value: offers.length },
        { item: 'Buy offers', value: count(offers, (r) => r.offer_type === 'buy') },
        { item: 'Sell offers', value: count(offers, (r) => r.offer_type === 'sell') },
        { item: 'Ads submitted', value: ads.length },
        { item: 'Rate rows published', value: rates.length },
        { item: 'Complaints', value: complaints.length },
        { item: 'Complaints resolved', value: count(complaints, (r) => r.status === 'resolved') },
        { item: 'Complaints open', value: count(complaints, (r) => r.status === 'open') },
      ]
    );

    addSheet(
      wb,
      'New Users',
      [
        { header: 'ID', key: 'id', width: 8 },
        { header: 'Name', key: 'full_name', width: 24 },
        { header: 'Firm', key: 'firm_name', width: 26 },
        { header: 'Mobile', key: 'mobile', width: 14 },
        { header: 'Email', key: 'email', width: 28 },
        { header: 'Type', key: 'business_type', width: 18 },
        { header: 'City', key: 'city', width: 16 },
        { header: 'State', key: 'state', width: 16 },
        { header: 'Verification', key: 'verification_status', width: 14 },
        { header: 'Account', key: 'account_status', width: 10 },
        { header: 'Joined', key: 'created_at', width: 18 },
      ],
      users
    );

    addSheet(
      wb,
      'Plan Requests',
      [
        { header: 'ID', key: 'id', width: 8 },
        { header: 'Firm', key: 'firm_name', width: 26 },
        { header: 'Mobile', key: 'mobile', width: 14 },
        { header: 'Plan', key: 'plan_name', width: 18 },
        { header: 'Amount (Rs)', key: 'amount', width: 12 },
        { header: 'Days', key: 'duration_days', width: 8 },
        { header: 'Status', key: 'status', width: 12 },
        { header: 'Note', key: 'review_note', width: 30 },
        { header: 'Requested', key: 'created_at', width: 18 },
        { header: 'Reviewed', key: 'reviewed_at', width: 18 },
      ],
      planReqs
    );

    addSheet(
      wb,
      'Offers',
      [
        { header: 'ID', key: 'id', width: 8 },
        { header: 'Type', key: 'offer_type', width: 8 },
        { header: 'Polymer', key: 'polymer', width: 10 },
        { header: 'Form', key: 'product_form', width: 16 },
        { header: 'Grade', key: 'grade', width: 14 },
        { header: 'Quantity', key: 'quantity', width: 10 },
        { header: 'Unit', key: 'unit', width: 8 },
        { header: 'Price/kg', key: 'price_per_kg', width: 10 },
        { header: 'Negotiable', key: 'negotiable', width: 11 },
        { header: 'City', key: 'city', width: 16 },
        { header: 'State', key: 'state', width: 16 },
        { header: 'Status', key: 'status', width: 12 },
        { header: 'Views', key: 'views', width: 8 },
        { header: 'Contact taps', key: 'contact_taps', width: 12 },
        { header: 'Firm', key: 'firm_name', width: 26 },
        { header: 'Mobile', key: 'mobile', width: 14 },
        { header: 'Posted', key: 'created_at', width: 18 },
        { header: 'Valid until', key: 'valid_until', width: 18 },
      ],
      offers
    );

    addSheet(
      wb,
      'Ads',
      [
        { header: 'ID', key: 'id', width: 8 },
        { header: 'Product', key: 'product', width: 24 },
        { header: 'Type', key: 'ad_type', width: 8 },
        { header: 'Company', key: 'company', width: 24 },
        { header: 'Contact', key: 'contact', width: 14 },
        { header: 'Status', key: 'status', width: 12 },
        { header: 'Theme', key: 'theme', width: 10 },
        { header: 'Admin ad', key: 'is_admin_ad', width: 10 },
        { header: 'Submitted', key: 'created_at', width: 18 },
        { header: 'Started', key: 'starts_at', width: 18 },
        { header: 'Ends', key: 'ends_at', width: 18 },
      ],
      ads
    );

    addSheet(
      wb,
      'Rate History',
      [
        { header: 'ID', key: 'id', width: 8 },
        { header: 'Polymer', key: 'polymer', width: 10 },
        { header: 'Form', key: 'product_form', width: 16 },
        { header: 'Grade', key: 'grade', width: 14 },
        { header: 'Rate (Rs/kg)', key: 'rate', width: 12 },
        { header: 'Published', key: 'published_at', width: 18 },
      ],
      rates
    );

    addSheet(
      wb,
      'Complaints',
      [
        { header: 'ID', key: 'id', width: 8 },
        { header: 'Firm', key: 'firm_name', width: 26 },
        { header: 'Mobile', key: 'mobile', width: 14 },
        { header: 'Complaint', key: 'message', width: 50 },
        { header: 'Status', key: 'status', width: 10 },
        { header: 'Admin reply', key: 'admin_reply', width: 40 },
        { header: 'Resolved by', key: 'resolved_by', width: 16 },
        { header: 'Sent', key: 'created_at', width: 18 },
        { header: 'Resolved', key: 'resolved_at', width: 18 },
      ],
      complaints
    );

    addAuditLog(`Downloaded business report (${months} months)`, 'Reports', res.locals.admin.name);
    const stamp = new Date().toISOString().slice(0, 10);
    await sendWorkbook(res, wb, `business-report-${months}-months-${stamp}.xlsx`);
  } catch (err) {
    console.error('Business report failed:', err);
    if (!res.headersSent) res.status(500).json({ message: 'Could not create the report.' });
  }
});

// Audit log export: separate file, for programmers
app.get('/api/admin/reports/audit-log', async (req: Request, res: Response) => {
  const months = readReportMonths(req);
  if (!months) {
    res.status(400).json({ message: 'Choose 1, 3, 6 or 12 months.' });
    return;
  }

  try {
    const [logs] = await db.query<RowDataPacket[]>(
      `SELECT id, action, target, admin_name, DATE_FORMAT(created_at, ${FMT}) AS created_at
       FROM audit_logs
       WHERE created_at >= DATE_SUB(NOW(), INTERVAL ? MONTH)
       ORDER BY id DESC LIMIT 100000`,
      [months]
    );

    const wb = new ExcelJS.Workbook();
    addSheet(
      wb,
      'Audit Log',
      [
        { header: 'ID', key: 'id', width: 8 },
        { header: 'Time', key: 'created_at', width: 18 },
        { header: 'Admin', key: 'admin_name', width: 18 },
        { header: 'Action', key: 'action', width: 70 },
        { header: 'Target', key: 'target', width: 40 },
      ],
      logs
    );

    addAuditLog(`Downloaded audit log (${months} months)`, 'Reports', res.locals.admin.name);
    const stamp = new Date().toISOString().slice(0, 10);
    await sendWorkbook(res, wb, `audit-log-${months}-months-${stamp}.xlsx`);
  } catch (err) {
    console.error('Audit log export failed:', err);
    if (!res.headersSent) res.status(500).json({ message: 'Could not create the audit log file.' });
  }
});

// ===================== END NEWS =====================

app.listen(PORT, '0.0.0.0', async () => {
  console.log(`Backend API running on port ${PORT}`);
  console.log(`Local: http://localhost:${PORT}`);
  console.log(`Mobile: http://192.168.1.38:${PORT}`);

  // Check the MySQL connection at startup so problems show up immediately
  try {
    await db.query('SELECT 1');
    console.log('MySQL connected');
  } catch (err: any) {
    console.error('MySQL connection FAILED:', err?.message || err);
  }
}); 