import api from "./axios";

export interface AdminStats {
  totalSubscribers: number;
  newThisWeek: number;
  freeUsers: number;
  verificationPending: number;
  verified: number;
  blocked: number;
  openPinRequests: number;
}

export const fetchStats = async () => {
  const res = await api.get<AdminStats>("/admin/stats");
  return res.data;
};