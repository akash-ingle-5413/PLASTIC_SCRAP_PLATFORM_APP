import { API_BASE_URL } from '../context/UserContext';

// Use for every user call. Example: userFetch('/offers', token)
export async function userFetch<T = any>(
  path: string,
  token: string | undefined,
  options: RequestInit = {}
): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
      Authorization: `Bearer ${token ?? ''}`,
    },
  });

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new Error(data.error || data.message || `Request failed (status ${res.status})`);
  }
  return data as T;
}