import api from "./axios";

export interface Subscriber {
  id: number;
  full_name: string;
  firm_name: string;
  mobile: string;
  business_type: string;
  city: string;
  state: string;
  account_status: "active" | "blocked";
  verification_status: string; // not_submitted, pending, approved, rejected
  created_at: string;
  plan_expires_at: string | null;
  plan_name: string | null;
}

export interface SubscriberDetails {
  id: number;
  full_name: string;
  firm_name: string;
  mobile: string;
  email: string | null;
  business_type: string;
  city: string;
  state: string;
  account_status: "active" | "blocked";
  block_reason: string | null;
  verification_status: string;
  must_change_pin: number | boolean;
  active_device_id: string | null;
  plan_expires_at: string | null;
  terms_accepted_at: string | null;
  created_at: string;
}

export interface VerificationRequest {
  id: number;
  gstin: string | null;
  pan: string;
  address: string;
  pin_code: string;
  status: string;
  rejection_reason: string | null;
  submitted_at: string;
  reviewed_at: string | null;
}

export const fetchSubscribers = async (search: string) => {
  const res = await api.get<{ subscribers: Subscriber[] }>("/admin/subscribers", {
    params: { search },
  });
  return res.data.subscribers;
};

export const givePlanDays = (id: number, days: number, planId?: number) =>
  api.post(`/admin/subscribers/${id}/plan`, { days, planId });

export const blockSubscriber = (id: number, reason: string) =>
  api.post(`/admin/subscribers/${id}/block`, { reason });

export const unblockSubscriber = (id: number) =>
  api.post(`/admin/subscribers/${id}/unblock`);

export const fetchVerification = async (id: number) => {
  const res = await api.get<{ request: VerificationRequest | null }>(
    `/admin/subscribers/${id}/verification`
  );
  return res.data.request;
};

export const approveVerification = (requestId: number) =>
  api.post(`/admin/verification/${requestId}/approve`);

export const rejectVerification = (requestId: number, reason: string) =>
  api.post(`/admin/verification/${requestId}/reject`, { reason });

export const fetchSubscriberById = async (id: number) => {
  const res = await api.get<{ subscriber: SubscriberDetails }>(`/admin/subscribers/${id}`);
  return res.data.subscriber;
};