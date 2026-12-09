import 'dotenv/config';
import crypto from 'crypto';
import { sendOtpEmail, sendPinChangedEmail } from './mailer';
import bcrypt from 'bcryptjs';
import cors from 'cors';
import express, { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { db } from './db';
import {
  addAuditLog,
  addDaysToExpiry,
  admins,
  auditLogs,
  PlatformUser,
  users,
} from './store';
import fs from 'fs';
import path from 'path';
import multer from 'multer';

const app = express();
const PORT = Number(process.env.PORT) || 4000;

const JWT_SECRET = process.env.JWT_SECRET || 'dev-only-secret-change-me';
if (!process.env.JWT_SECRET) {
  console.warn('WARNING: JWT_SECRET is not set in .env. Using an unsafe dev secret.');
}

const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 30;

app.use(cors());
app.use(express.json());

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
async function requireUser(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) {
    res.status(401).json({ error: 'Not logged in.' });
    return;
  }
  try {
    const payload = jwt.verify(token, JWT_SECRET) as { id: number; role: string };
    if (payload.role !== 'user') {
      res.status(403).json({ error: 'Not allowed.' });
      return;
    }
    const [rows] = await db.query<RowDataPacket[]>(
      'SELECT id, account_status, plan_expires_at FROM users WHERE id = ? LIMIT 1',
      [payload.id]
    );
    const u = rows[0];
    if (!u || u.account_status === 'blocked') {
      res.status(403).json({ error: 'Your account is blocked. Contact admin.' });
      return;
    }
    res.locals.userId = u.id;
    res.locals.isSubscriber =
      !!u.plan_expires_at && new Date(u.plan_expires_at).getTime() > Date.now();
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
        token: user.must_change_pin
          ? undefined
          : jwt.sign({ id: user.id, role: 'user' }, JWT_SECRET, { expiresIn: '30d' }),
      },
    });
  } catch (err) {
    console.error('Login failed:', err);
    res.status(500).json({ error: 'Could not sign in. Please try again.' });
  }
});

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
app.get('/api/offers/options', requireUser, (_req: Request, res: Response) => {
  const isSubscriber = res.locals.isSubscriber as boolean;
  res.json({
    ...OFFER_OPTIONS,
    isSubscriber,
    offerLimit: isSubscriber ? SUBSCRIBER_OFFER_LIMIT : FREE_OFFER_LIMIT,
  });
});

// Offers list (SRD 6.1 and 6.2). Poster details only for subscribers, and only
// when the poster is a subscriber too (SRD 6.3.5.1).
app.get('/api/offers', requireUser, async (req: Request, res: Response) => {
  const isSubscriber = res.locals.isSubscriber as boolean;
  const userId = res.locals.userId as number;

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
  const search = String(req.query.search ?? '').trim().slice(0, 50);
  if (search) {
    where.push('(o.polymer LIKE ? OR o.grade LIKE ? OR o.city LIKE ?)');
    const like = `%${search}%`;
    params.push(like, like, like);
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
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT o.id, o.user_id, o.offer_type, o.polymer, o.product_form, o.grade, o.colour,
              o.quantity, o.unit, o.price_per_kg, o.negotiable, o.city, o.state,
              o.created_at, o.valid_until,
              u.firm_name, u.verification_status,
              (u.plan_expires_at > NOW()) AS poster_is_subscriber
       FROM offers o
       JOIN users u ON u.id = o.user_id
       WHERE ${where.join(' AND ')}
       ORDER BY o.created_at DESC
       LIMIT 100`,
      params
    );

    const offers = rows.map((r) => {
      const posterIsSubscriber = !!r.poster_is_subscriber;
      const canSee = isSubscriber && posterIsSubscriber;
      return {
        id: r.id,
        offerType: r.offer_type,
        polymer: r.polymer,
        productForm: r.product_form,
        grade: r.grade,
        colour: r.colour,
        quantity: Number(r.quantity),
        unit: r.unit,
        pricePerKg: r.price_per_kg === null ? null : Number(r.price_per_kg),
        negotiable: !!r.negotiable,
        city: r.city,
        state: r.state,
        postedAt: r.created_at,
        validUntil: r.valid_until,
        isMine: r.user_id === userId,
        posterIsSubscriber,
        poster: canSee
          ? { firmName: r.firm_name, verified: r.verification_status === 'approved' }
          : null,
      };
    });

    res.json({ offers, isSubscriber });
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
  if (!OFFER_OPTIONS.validDays.includes(validDays)) return fail('Choose how long the offer is valid.');

  try {
    const limit = isSubscriber ? SUBSCRIBER_OFFER_LIMIT : FREE_OFFER_LIMIT;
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
app.get('/api/my-offers', requireUser, async (_req: Request, res: Response) => {
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT id, offer_type, polymer, product_form, grade, colour, quantity, unit,
              price_per_kg, negotiable, city, state, created_at, valid_until, views, contact_taps,
              CASE WHEN status = 'active' AND valid_until <= NOW() THEN 'expired' ELSE status END AS display_status
       FROM offers
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 100`,
      [res.locals.userId]
    );

    res.json({
      isSubscriber: res.locals.isSubscriber,
      offers: rows.map((r) => ({
        id: r.id,
        offerType: r.offer_type,
        polymer: r.polymer,
        productForm: r.product_form,
        grade: r.grade,
        colour: r.colour,
        quantity: Number(r.quantity),
        unit: r.unit,
        pricePerKg: r.price_per_kg === null ? null : Number(r.price_per_kg),
        negotiable: !!r.negotiable,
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

// Offer details (SRD 6.3). Contact details only for subscribers viewing a subscriber's offer.
app.get('/api/offers/:id', requireUser, async (req: Request, res: Response) => {
  const isSubscriber = res.locals.isSubscriber as boolean;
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

    if (!mine) {
      await db.query('UPDATE offers SET views = views + 1 WHERE id = ?', [r.id]);
    }

    const posterIsSubscriber = !!r.poster_is_subscriber;
    const canSee = isSubscriber && posterIsSubscriber && !mine;

    res.json({
      offer: {
        id: r.id,
        offerType: r.offer_type,
        polymer: r.polymer,
        productForm: r.product_form,
        grade: r.grade,
        colour: r.colour,
        state: r.state,
        city: r.city,
        quantity: Number(r.quantity),
        unit: r.unit,
        pricePerKg: r.price_per_kg === null ? null : Number(r.price_per_kg),
        negotiable: !!r.negotiable,
        deliveryTerms: r.delivery_terms,
        paymentTerms: r.payment_terms,
        qualityNotes: r.quality_notes,
        postedAt: r.created_at,
        validUntil: r.valid_until,
        isMine: !!mine,
        isSubscriber,
        posterIsSubscriber,
        poster: canSee
          ? {
              firmName: r.firm_name,
              city: r.poster_city,
              verified: r.verification_status === 'approved',
              memberSince: r.member_since,
              mobile: r.mobile,
            }
          : null,
      },
    });
  } catch (err) {
    console.error('Offer details failed:', err);
    res.status(500).json({ error: 'Could not load the offer.' });
  }
});

// Remove my own offer (SRD 8.4)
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

// Contact an offer's poster: records the tap and returns the number (SRD 6.3). Subscribers only.
app.post('/api/offers/:id/contact', requireUser, async (req: Request, res: Response) => {
  if (!res.locals.isSubscriber) {
    res.status(403).json({ error: 'Subscribe to contact.' });
    return;
  }
  const channel = req.body?.channel === 'whatsapp' ? 'whatsapp' : 'call';

  try {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT o.id, o.user_id, o.offer_type, o.polymer, o.quantity, o.unit,
              u.full_name, u.mobile, (u.plan_expires_at > NOW()) AS poster_is_subscriber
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
    if (!r.poster_is_subscriber) {
      res.status(403).json({ error: 'Contact not available. Poster is a free member.' });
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
      polymer: r.polymer,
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
  const validDays = Number(req.body?.validDays);
  if (!OFFER_OPTIONS.validDays.includes(validDays)) {
    res.status(400).json({ error: 'Choose how long the offer is valid.' });
    return;
  }

  try {
    const limit = res.locals.isSubscriber ? SUBSCRIBER_OFFER_LIMIT : FREE_OFFER_LIMIT;
    const [counts] = await db.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS n FROM offers
       WHERE user_id = ? AND status IN ('active', 'under_review') AND valid_until > NOW()`,
      [res.locals.userId]
    );
    if (Number(counts[0].n) >= limit) {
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
        ...planOf(u.plan_expires_at),
        verified: u.verification_status === 'approved',
        status: 'ACTIVE',
      },
    });
  } catch (err) {
    console.error('Load profile failed:', err);
    res.status(500).json({ error: 'Could not load your profile.' });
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

// ---------------------------------------------------------------------------
// Daily rates + notifications (user side)
// ---------------------------------------------------------------------------

// Rates list (SRD 5). Free users see only the rows the admin marked "show to Free".
app.get('/api/rates', requireUser, async (_req: Request, res: Response) => {
  const isSubscriber = res.locals.isSubscriber as boolean;

  try {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT id, polymer, product_form, grade, current_rate, previous_rate, updated_at
       FROM rate_items
       WHERE active = 1 AND current_rate IS NOT NULL ${isSubscriber ? '' : 'AND show_to_free = 1'}
       ORDER BY polymer, product_form, grade`
    );

    let lockedCount = 0;
    if (!isSubscriber) {
      const [c] = await db.query<RowDataPacket[]>(
        `SELECT COUNT(*) AS n FROM rate_items
         WHERE active = 1 AND current_rate IS NOT NULL AND show_to_free = 0`
      );
      lockedCount = Number(c[0].n);
    }

    const now = Date.now();
    res.json({
      isSubscriber,
      lockedCount,
      rates: rows.map((r) => {
        const cur = Number(r.current_rate);
        const prev = r.previous_rate === null ? null : Number(r.previous_rate);
        const diff = prev === null ? 0 : Math.round((cur - prev) * 100) / 100;
        return {
          id: r.id,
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

// 30 day rate history, subscribers only (SRD 5.5)
app.get('/api/rates/:id/history', requireUser, async (req: Request, res: Response) => {
  if (!res.locals.isSubscriber) {
    res.status(403).json({ error: 'Subscribe to see rate history.' });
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

// Admin: list subscribers (search + filter)
app.get('/api/admin/subscribers', async (req: Request, res: Response) => {
  const search = String(req.query.search ?? '').trim().slice(0, 50);
  const filter = String(req.query.filter ?? 'all');

  const where: string[] = ["account_type = 'subscriber'"];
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
              account_status, verification_status, created_at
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
              active_device_id, plan_expires_at, terms_accepted_at, created_at
       FROM users
       WHERE id = ? AND account_type = 'subscriber'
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
       WHERE account_type = 'subscriber'`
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

// Admin: give or remove a plan (temporary until real plans and payment exist)
app.post('/api/admin/subscribers/:id/plan', async (req: Request, res: Response) => {
  const days = Number(req.body?.days);
  if (!Number.isInteger(days) || days < 0 || days > 365) {
    res.status(400).json({ message: 'Days must be a whole number from 0 to 365.' });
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

    if (days === 0) {
      await db.query('UPDATE users SET plan_expires_at = NULL WHERE id = ?', [user.id]);
    } else {
      await db.query(
        `UPDATE users
         SET plan_expires_at = DATE_ADD(GREATEST(COALESCE(plan_expires_at, NOW()), NOW()), INTERVAL ? DAY)
         WHERE id = ?`,
        [days, user.id]
      );
    }
    addAuditLog(
      days === 0 ? 'Removed plan (back to Free)' : `Gave plan for ${days} days`,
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
      `SELECT id, polymer, product_form, grade, show_to_free, current_rate, previous_rate, updated_at
       FROM rate_items WHERE active = 1
       ORDER BY polymer, product_form, grade`
    );
    res.json({ items: rows });
  } catch (err) {
    console.error('Admin rates failed:', err);
    res.status(500).json({ message: 'Could not load rates.' });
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
    if (!Number.isInteger(id) || !/^\d+(\.\d{1,2})?$/.test(text) || Number(text) <= 0) {
      res.status(400).json({ message: 'Every rate must be more than 0, with up to 2 decimals.' });
      return;
    }
    entries.push({ id, rate: Number(text) });
  }

  try {
    const result = await publishRates(entries, res.locals.admin.name);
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