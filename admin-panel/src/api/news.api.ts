import api from "./axios";

export interface News {
  id: number;
  title: string;
  body: string;
  category: string;
  sourceName: string | null;
  link: string | null;
  status: "published" | "hidden";
  createdAt: string;
}

export interface NewsFormValues {
  title: string;
  body: string;
  category: string;
  sourceName: string;
  link: string;
}

export const fetchNews = async () => {
  const res = await api.get<{ news: News[] }>("/admin/news?status=all");
  return res.data.news;
};

export const createNews = (body: NewsFormValues) => api.post("/admin/news", body);

export const updateNews = (id: number, body: NewsFormValues) =>
  api.put(`/admin/news/${id}`, body);

export const setNewsStatus = (id: number, status: "published" | "hidden") =>
  api.patch(`/admin/news/${id}/status`, { status });

export const deleteNews = (id: number) => api.delete(`/admin/news/${id}`);