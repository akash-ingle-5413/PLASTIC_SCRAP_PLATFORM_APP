import api from "./axios";
import type { LoginResponse } from "../types/common";

export const loginAdmin = async (email: string, pin: string) => {
  const res = await api.post<LoginResponse>("/admin/login", { email, pin });
  return res.data;
};

export const logoutAdmin = async () => {
  await api.post("/admin/logout");
};