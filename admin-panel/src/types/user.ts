export type PlanTier = "FREE" | "PRO";
export type AccountStatus = "ACTIVE" | "REMOVED";

export interface PlatformUser {
  id: string;
  fullName: string;
  firmName: string;
  role: string;
  mobile: string;
  city: string;
  state: string;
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

export interface DashboardResponse {
  users: PlatformUser[];
  auditLogs: AuditEntry[];
}