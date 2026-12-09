export interface Admin {
  id: string;
  email: string;
  name?: string;
}

export interface LoginResponse {
  token: string;
  admin: Admin;
}

export interface Paginated<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
}