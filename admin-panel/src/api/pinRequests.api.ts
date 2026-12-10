import api from "./axios";

export interface PinRequest {
  id: number;
  status: "open" | "done";
  requested_at: string;
  handled_at: string | null;
  user_id: number;
  full_name: string | null;
  firm_name: string | null;
  mobile: string | null;
}

export const fetchPinRequests = async () => {
  const res = await api.get<{ requests: PinRequest[] }>("/admin/pin-requests");
  return res.data.requests;
};

export const resetPinForRequest = (id: number, newPin: string) =>
  api.post(`/admin/pin-requests/${id}/reset`, { newPin });
