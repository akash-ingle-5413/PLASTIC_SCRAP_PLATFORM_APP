import 'dotenv/config';
import bcrypt from 'bcryptjs';

export type PlanTier = 'FREE' | 'PRO';
export type AccountStatus = 'ACTIVE' | 'REMOVED';
export type UserRole = 'Recycler' | 'Trader / Supplier' | 'Manufacturer';

export interface PlatformUser {
  id: string;
  fullName: string;
  firmName: string;
  role: UserRole;
  mobile: string;
  city: string;
  state: string;
  pin: string; // Will be replaced by bcrypt hash when MySQL/Prisma is wired
  plan: PlanTier;
  proExpiresAt: string | null;
  verified: boolean;
  gstin?: string;
  pan?: string;
  status: AccountStatus;
  tokenVersion: number;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  adminName: string;
  action: string;
  targetUser: string;
}

export interface AdminAccount {
  id: string;
  name: string;
  email: string;
  pinHash: string;
  failedAttempts: number;
  lockUntil: number | null; // timestamp in ms
}

export const users: PlatformUser[] = [
  {
    id: 'USR-101',
    fullName: 'Rajesh Patil',
    firmName: 'Sahyadri Polymers Pvt Ltd',
    role: 'Recycler',
    mobile: '9822012345',
    city: 'Pune',
    state: 'Maharashtra',
    pin: '123456',
    plan: 'PRO',
    proExpiresAt: '2027-03-15',
    verified: true,
    gstin: '27AABCS1234F1Z5',
    status: 'ACTIVE',
    tokenVersion: 1,
  },
  {
    id: 'USR-102',
    fullName: 'Mehul Shah',
    firmName: 'Shreeji Recyclers',
    role: 'Trader / Supplier',
    mobile: '9825098765',
    city: 'Ahmedabad',
    state: 'Gujarat',
    pin: '123456',
    plan: 'FREE',
    proExpiresAt: null,
    verified: false,
    status: 'ACTIVE',
    tokenVersion: 1,
  },
  {
    id: 'USR-103',
    fullName: 'Kiran Patel',
    firmName: 'Narmada Plast Industries',
    role: 'Manufacturer',
    mobile: '9879044556',
    city: 'Surat',
    state: 'Gujarat',
    pin: '123456',
    plan: 'PRO',
    proExpiresAt: '2027-01-20',
    verified: true,
    status: 'ACTIVE',
    tokenVersion: 1,
  },
  {
    id: 'USR-104',
    fullName: 'Vikram Joshi',
    firmName: 'Deccan Scrap Traders',
    role: 'Trader / Supplier',
    mobile: '9765432109',
    city: 'Nashik',
    state: 'Maharashtra',
    pin: '123456',
    plan: 'FREE',
    proExpiresAt: null,
    verified: false,
    status: 'REMOVED',
    tokenVersion: 1,
  },
];

// Admin accounts (created from .env at startup, PIN stored hashed)
export const admins: AdminAccount[] = [
  {
    id: 'ADM-1',
    name: 'CodeOne Admin',
    email: (process.env.ADMIN_EMAIL || 'superadmin@codeone.in').toLowerCase(),
    pinHash: bcrypt.hashSync(process.env.ADMIN_PIN || '246810', 10),
    failedAttempts: 0,
    lockUntil: null,
  },
];

export const auditLogs: AuditEntry[] = [
  {
    id: 'LOG-1',
    timestamp: new Date().toISOString(),
    adminName: 'CodeOne Admin',
    action: 'Backend API initialized',
    targetUser: 'System',
  },
];

export function addAuditLog(
  action: string,
  targetUser: string,
  adminName: string = 'CodeOne Admin'
) {
  auditLogs.unshift({
    id: `LOG-${Date.now()}`,
    timestamp: new Date().toISOString(),
    adminName,
    action,
    targetUser,
  });
}

export function addDaysToExpiry(currentExpiry: string | null, days: number): string {
  const now = new Date();
  const base =
    currentExpiry && new Date(currentExpiry) > now ? new Date(currentExpiry) : now;
  base.setDate(base.getDate() + days);
  return base.toISOString().split('T')[0];
}