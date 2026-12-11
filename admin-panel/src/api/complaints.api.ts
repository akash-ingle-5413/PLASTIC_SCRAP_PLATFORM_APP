import api from "./axios";


export interface AdminComplaint {
  id: number;
  user_id: number;
  message: string;
  status: "open" | "resolved";
  admin_reply: string | null;
  resolved_by: string | null;
  created_at: string;
  resolved_at: string | null;
  full_name: string;
  firm_name: string;
  mobile: string;
}

export type ComplaintFilter = "all" | "open" | "resolved";

export const fetchComplaints = async (status: ComplaintFilter) => {
  const res = await api.get<{ complaints: AdminComplaint[] }>("/admin/complaints", {
    params: { status },
  });
  return res.data.complaints;
};

export const resolveComplaint = (id: number, reply: string) =>
  api.post(`/admin/complaints/${id}/resolve`, { reply });

export const editComplaintReply = (id: number, reply: string) =>
  api.put(`/admin/complaints/${id}`, { reply });

export const deleteComplaint = (id: number) => api.delete(`/admin/complaints/${id}`);