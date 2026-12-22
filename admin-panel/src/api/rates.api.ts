import api from "./axios";

export interface RateItem {
  id: number;
  polymer?: string;
  product_form?: string;
  grade?: string;
  name?: string;
  item_name?: string;
  title?: string;
  category?: string;
  unit?: string;
  rate?: number | string | null;
  current_rate?: number | string | null;
  price?: number | string | null;
  previous_rate?: number | string | null;
  prev_rate?: number | string | null;
  show_to_free?: number | boolean;
  updated_at?: string;
}

export interface PublishRateEntry {
  id: number;
  rate: string;
}

function normalizeRatesList(data: unknown): RateItem[] {
  if (Array.isArray(data)) return data;
  if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    if (Array.isArray(obj.rates)) return obj.rates as RateItem[];
    if (Array.isArray(obj.items)) return obj.items as RateItem[];
    if (Array.isArray(obj.data)) return obj.data as RateItem[];
  }
  return [];
}

export async function fetchAdminRates(): Promise<RateItem[]> {
  const res = await api.get("/admin/rates");
  return normalizeRatesList(res.data);
}

export async function publishAdminRates(rates: PublishRateEntry[]) {
  const res = await api.post("/admin/rates/publish", { rates });
  return res.data;
}

export async function toggleRateFreeAccess(id: number, show: boolean) {
  const res = await api.post(`/admin/rates/${id}/free`, { show });
  return res.data;
}

export interface RatePayload {
  category?: "plastic" | "other";
  name: string;
  polymer?: string;
  productForm?: string;
  grade?: string;
  type?: string;
  unit: "kg" | "tonne";
  rate: string;
  showToFree: boolean;
}

export interface RateOptions {
  polymers: string[];
  productForms: string[];
  grades: string[];
}

export async function fetchRateOptions(): Promise<RateOptions> {
  const res = await api.get("/admin/rates/options");
  return res.data;
}

export async function createRateItem(payload: RatePayload) {
  const res = await api.post("/admin/rates", payload);
  return res.data;
}

export async function updateRateItem(id: number, payload: Partial<RatePayload>) {
  const res = await api.put(`/admin/rates/${id}`, payload);
  return res.data;
}

export async function deleteRateItem(id: number) {
  const res = await api.delete(`/admin/rates/${id}`);
  return res.data;
}

export interface AutoRatesStatus {
  autoMode: boolean;
  lastRunAt: string | null;
  lastStatus: "success" | "failed" | null;
  lastMessage: string | null;
}

export async function fetchAutoStatus(): Promise<AutoRatesStatus> {
  const res = await api.get("/admin/rates-auto");
  return res.data;
}

export async function setAutoMode(auto: boolean) {
  const res = await api.post("/admin/rates-auto/mode", { auto });
  return res.data;
}

export async function runAutoNow() {
  const res = await api.post("/admin/rates-auto/run");
  return res.data;
}