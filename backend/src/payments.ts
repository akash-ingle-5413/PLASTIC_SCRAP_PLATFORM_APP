import crypto from 'crypto';
import express, { NextFunction, Request, Response } from 'express';
import Razorpay from 'razorpay';
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { db } from './db';

// Things that live in server.ts are passed in, so there is no circular import
type Deps = {
  requireUser: (req: Request, res: Response, next: NextFunction) => unknown;
  sendPushToUsers: (
    userIds: Array<number | string>,
    title: string,
    body: string,
    data?: Record<string, unknown>
  ) => unknown;
  addAuditLog: (action: string, target: string, adminName: string) => void;
};

function getClient() {
  const key_id = process.env.RAZORPAY_KEY_ID || '';
  const key_secret = process.env.RAZORPAY_KEY_SECRET || '';
  if (!key_id || !key_secret) {
    throw new Error('RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET are missing in .env');
  }
  return new Razorpay({ key_id, key_secret });
}

// One row per Razorpay order. This is how we know which user and plan a payment belongs to.
async function ensurePaymentTable() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS payment_orders (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      plan_id INT NOT NULL,
      razorpay_order_id VARCHAR(64) NOT NULL,
      razorpay_payment_id VARCHAR(64) NULL,
      amount DECIMAL(10,2) NOT NULL,
      duration_days INT NOT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'created',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      paid_at DATETIME NULL,
      UNIQUE KEY uq_payment_order (razorpay_order_id),
      INDEX idx_payment_user (user_id)
    )
  `);
}
ensurePaymentTable().catch((err) => console.error('payment_orders setup failed:', err));

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export function createPaymentRouter(deps: Deps) {
  const router = express.Router();

  // Activates the plan for a paid order. Safe to call twice (checkout + webhook).
  async function activateOrder(razorpayOrderId: string, razorpayPaymentId: string) {
    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();

      const [rows] = await conn.query<RowDataPacket[]>(
        `SELECT po.*, p.name AS plan_name, u.firm_name, u.mobile
         FROM payment_orders po
         JOIN plans p ON p.id = po.plan_id
         JOIN users u ON u.id = po.user_id
         WHERE po.razorpay_order_id = ?
         LIMIT 1 FOR UPDATE`,
        [razorpayOrderId]
      );
      const o = rows[0];
      if (!o) {
        await conn.rollback();
        return { ok: false as const, status: 404, error: 'Order not found.' };
      }
      if (o.status === 'paid') {
        await conn.rollback();
        return { ok: true as const, already: true, planName: o.plan_name as string };
      }

      const days = Number(o.duration_days) || 30;

      // Same rule as admin approve: extend from the current expiry if still active
      await conn.query(
        `UPDATE users
         SET plan_id = ?,
             plan_expires_at = DATE_ADD(GREATEST(COALESCE(plan_expires_at, NOW()), NOW()), INTERVAL ? DAY)
         WHERE id = ?`,
        [o.plan_id, days, o.user_id]
      );

      await conn.query(
        `UPDATE payment_orders
         SET status = 'paid', razorpay_payment_id = ?, paid_at = NOW()
         WHERE id = ?`,
        [razorpayPaymentId, o.id]
      );

      // Keep a record in plan_requests so the admin panel and reports show this payment
      await conn.query(
        `INSERT INTO plan_requests
           (user_id, plan_id, amount, duration_days, payment_method, payment_ref,
            status, review_note, review_expires_at, reviewed_at)
         VALUES (?, ?, ?, ?, 'RAZORPAY', ?, 'approved', 'Paid online via Razorpay', NOW(), NOW())`,
        [o.user_id, o.plan_id, Number(o.amount), days, razorpayPaymentId]
      );

      const body = `Payment received. Your "${o.plan_name}" plan for ${days} days is now active.`;
      await conn.query(
        "INSERT INTO notifications (user_id, type, title, body) VALUES (?, 'plan', 'Plan activated', ?)",
        [o.user_id, body]
      );

      await conn.commit();

      deps.sendPushToUsers([o.user_id], 'Plan activated', body, { type: 'plan' });
      deps.addAuditLog(
        `Razorpay payment ${razorpayPaymentId} activated plan "${o.plan_name}" (${days} days)`,
        `${o.firm_name} (${o.mobile})`,
        'Razorpay'
      );
      return { ok: true as const, already: false, planName: o.plan_name as string };
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  // 1) App asks for an order
  router.post('/create-order', deps.requireUser, async (req: Request, res: Response) => {
    const userId = res.locals.userId as number;
    const planId = Number(req.body?.planId);
    if (!Number.isInteger(planId) || planId <= 0) {
      res.status(400).json({ error: 'Choose a valid plan.' });
      return;
    }

    try {
      const [planRows] = await db.query<RowDataPacket[]>(
        `SELECT id, name, price, duration_days, is_free
         FROM plans WHERE id = ? AND is_active = 1 LIMIT 1`,
        [planId]
      );
      const plan = planRows[0];
      if (!plan) {
        res.status(404).json({ error: 'Selected plan is not available.' });
        return;
      }
      if (plan.is_free || Number(plan.price) <= 0) {
        res.status(400).json({ error: 'This plan does not need payment.' });
        return;
      }

      const [userRows] = await db.query<RowDataPacket[]>(
        'SELECT full_name, mobile, email FROM users WHERE id = ? LIMIT 1',
        [userId]
      );
      const u = userRows[0];

      const amountPaise = Math.round(Number(plan.price) * 100);
      const order = await getClient().orders.create({
        amount: amountPaise,
        currency: 'INR',
        receipt: `u${userId}_p${planId}_${Date.now()}`.slice(0, 40),
        notes: { userId: String(userId), planId: String(planId) },
      });

      await db.query(
        `INSERT INTO payment_orders (user_id, plan_id, razorpay_order_id, amount, duration_days)
         VALUES (?, ?, ?, ?, ?)`,
        [userId, plan.id, order.id, Number(plan.price), Number(plan.duration_days)]
      );

      res.json({
        orderId: order.id,
        amount: amountPaise,
        currency: 'INR',
        keyId: process.env.RAZORPAY_KEY_ID,
        planName: plan.name,
        prefill: { name: u?.full_name ?? '', contact: u?.mobile ?? '', email: u?.email ?? '' },
      });
    } catch (err) {
      console.error('Create Razorpay order failed:', err);
      res.status(500).json({ error: 'Could not start the payment. Please try again.' });
    }
  });

  // 2) App sends the payment proof. We check the signature, then activate the plan.
  router.post('/verify', deps.requireUser, async (req: Request, res: Response) => {
    const userId = res.locals.userId as number;
    const orderId = String(req.body?.razorpay_order_id ?? '');
    const paymentId = String(req.body?.razorpay_payment_id ?? '');
    const signature = String(req.body?.razorpay_signature ?? '');

    if (!orderId || !paymentId || !signature) {
      res.status(400).json({ error: 'Payment details are missing.' });
      return;
    }

    try {
      const [own] = await db.query<RowDataPacket[]>(
        'SELECT id FROM payment_orders WHERE razorpay_order_id = ? AND user_id = ? LIMIT 1',
        [orderId, userId]
      );
      if (own.length === 0) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }

      const expected = crypto
        .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET || '')
        .update(`${orderId}|${paymentId}`)
        .digest('hex');

      if (!safeEqual(expected, signature)) {
        res.status(400).json({ error: 'Payment could not be verified.' });
        return;
      }

      const result = await activateOrder(orderId, paymentId);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ message: `Payment successful. ${result.planName} plan is now active.` });
    } catch (err) {
      console.error('Verify payment failed:', err);
      res.status(500).json({ error: 'Could not confirm the payment. If money was deducted, your plan will activate shortly.' });
    }
  });

  // 3) Razorpay calls this by itself (backup if the app was closed after paying)
  router.post('/webhook', async (req: Request, res: Response) => {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET || '';
    const signature = String(req.headers['x-razorpay-signature'] ?? '');
    const raw: Buffer | undefined = (req as any).rawBody;

    if (!secret || !signature || !raw) {
      res.status(400).json({ error: 'Webhook not configured.' });
      return;
    }
    const expected = crypto.createHmac('sha256', secret).update(raw).digest('hex');
    if (!safeEqual(expected, signature)) {
      res.status(400).json({ error: 'Bad signature.' });
      return;
    }

    try {
      const event = String(req.body?.event ?? '');
      if (event === 'payment.captured' || event === 'order.paid') {
        const payment = req.body?.payload?.payment?.entity;
        const orderId = String(payment?.order_id ?? req.body?.payload?.order?.entity?.id ?? '');
        const paymentId = String(payment?.id ?? '');
        if (orderId && paymentId) {
          await activateOrder(orderId, paymentId);
        }
      }
      res.json({ ok: true });
    } catch (err) {
      console.error('Razorpay webhook failed:', err);
      res.status(500).json({ error: 'Webhook failed.' });
    }
  });

  return router;
}