import { API_BASE_URL, authEvents } from '../context/UserContext';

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

     if (res.status === 401 && data.code === 'LOGGED_IN_ELSEWHERE') {
      authEvents.onLoggedOut?.();
    }
    if (!res.ok) throw new Error((data as any).error || (data as any).message || 'Something went wrong.');
  return data as T;
}