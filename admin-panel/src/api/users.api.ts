import api from "./axios";
import type { DashboardResponse } from "../types/user";

export const fetchDashboard = async () => {
  const res = await api.get<DashboardResponse>("/admin/dashboard");
  return res.data;
};

export const extendPro = (id: string, days: number) =>
  api.post(`/admin/users/${id}/extend-pro`, { days });

export const downgradeUser = (id: string) =>
  api.post(`/admin/users/${id}/downgrade`);

export const toggleVerify = (id: string) =>
  api.post(`/admin/users/${id}/toggle-verify`);

export const resetUserPin = (id: string, newPin: string) =>
  api.post(`/admin/users/${id}/reset-pin`, { newPin });

export const toggleUserStatus = (id: string) =>
  api.post(`/admin/users/${id}/toggle-status`);