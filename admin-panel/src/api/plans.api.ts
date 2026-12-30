import api from "./axios";

export interface PlanFeature {
  key: string;
  label: string;
}

export interface Plan {
  id: number;
  name: string;
  description: string | null;
  price: number;
  durationDays: number;
  activeOfferLimit: number;
  photosPerOffer: number;
  offerValidityOptions: string;
  contactsPerMonth: number;
  isFree: boolean;
  isActive: boolean;
  sortOrder: number;
  activeUsers: number;
  features: Record<string, boolean>;
}

export interface PlanRequest {
  id: number;
  user_id: number;
  plan_id: number;
  amount: string | number;
  duration_days: number;
  payment_method: string | null;
  payment_ref: string | null;
  status: "pending" | "approved" | "rejected";
  review_note: string | null;
  created_at: string;
  reviewed_at: string | null;
  full_name: string | null;
  firm_name: string | null;
  mobile: string | null;
  email: string | null;
  plan_name: string;
  is_free: number;
}

export interface PlanFormValues {
  name: string;
  description: string;
  price: number;
  durationDays: number;
  activeOfferLimit: number;
  photosPerOffer: number;
  offerValidityOptions: string;
  contactsPerMonth: number;
  features: Record<string, boolean>;
}

// The backend may send features as strings or as { key, label } objects
const normalizeFeatures = (raw: unknown): PlanFeature[] => {
  if (!Array.isArray(raw)) return [];
  return raw.map((f: any) =>
    typeof f === "string"
      ? { key: f, label: f.replace(/_/g, " ") }
      : { key: f.key, label: f.label ?? String(f.key).replace(/_/g, " ") }
  );
};

export const fetchPlans = async () => {
  const res = await api.get<{ features: unknown; plans: Plan[] }>("/admin/plans");
  return { features: normalizeFeatures(res.data.features), plans: res.data.plans };
};

export const createPlan = (body: PlanFormValues) => api.post("/admin/plans", body);

export const updatePlan = (id: number, body: PlanFormValues) =>
  api.put(`/admin/plans/${id}`, body);

export const removePlan = (id: number) => api.post(`/admin/plans/${id}/remove`);

export const restorePlan = (id: number) => api.post(`/admin/plans/${id}/restore`);

export const fetchPlanRequests = async () => {
  const res = await api.get<{ requests: PlanRequest[] }>("/admin/plan-requests");
  return res.data.requests;
};

export const approvePlanRequest = (id: number) =>
  api.post(`/admin/plan-requests/${id}/approve`);

export const rejectPlanRequest = (id: number, reason: string) =>
  api.post(`/admin/plan-requests/${id}/reject`, { reason });
