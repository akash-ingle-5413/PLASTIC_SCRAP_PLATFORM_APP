import api from "./axios";

export interface AdminOfferRow {
  id: number;
  offer_type: "buy" | "sell";
  polymer: string;
  product_form: string;
  grade: string;
  quantity: number | string;
  unit: string;
  price_per_kg: number | string | null;
  negotiable: number | boolean;
  city: string;
  state: string;
  status: string;
  display_status?: string;
  remove_reason?: string | null;
  valid_until: string;
  created_at: string;
  views: number;
  full_name: string;
  firm_name: string;
  mobile: string;
}

export type OfferFilterStatus = "all" | "active" | "expired" | "removed";

export async function fetchAdminOffers(params: {
  status?: OfferFilterStatus;
  search?: string;
}): Promise<AdminOfferRow[]> {
  const res = await api.get("/admin/offers", {
    params: {
      status: params.status || "all",
      search: params.search?.trim() || undefined,
    },
  });
  return Array.isArray(res.data?.offers) ? res.data.offers : [];
}

export async function removeAdminOffer(id: number, reason: string) {
  const res = await api.post(`/admin/offers/${id}/remove`, { reason });
  return res.data;
}

export async function restoreAdminOffer(id: number) {
  const res = await api.post(`/admin/offers/${id}/restore`);
  return res.data;
}