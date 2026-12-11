import api from "./axios";

export interface Ad {
  id: number;
  is_admin_ad: number;
  product: string;
  ad_type: "sell" | "buy";
  quantity: string | number;
  unit: string;
  price: string | number | null;
  negotiable: number;
  company: string;
  city: string | null;
  message: string | null;
  contact: string;
  theme: string;
  status: "pending" | "live" | "rejected" | "stopped" | "deleted";
  display_status: string;
  reject_reason: string | null;
  delete_reason: string | null;
  starts_at: string | null;
  ends_at: string | null;
  created_at: string;
  full_name: string | null;
  firm_name: string | null;
  user_mobile: string | null;
}

export const fetchAds = async () => {
  const res = await api.get<{ ads: Ad[] }>("/admin/ads?status=all");
  return res.data.ads;
};

export const approveAd = (
  id: number,
  body: { durationValue: number; durationUnit: string; theme: string }
) => api.post(`/admin/ads/${id}/approve`, body);

export const rejectAd = (id: number, reason: string) =>
  api.post(`/admin/ads/${id}/reject`, { reason });

export const deleteAd = (id: number, reason: string) =>
  api.post(`/admin/ads/${id}/delete`, { reason });

export const stopAd = (id: number) => api.post(`/admin/ads/${id}/stop`);

export const postOwnAd = (body: Record<string, unknown>) =>
  api.post("/admin/ads", body);