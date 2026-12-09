import * as SecureStore from 'expo-secure-store';
import { API_BASE_URL } from '../context/UserContext';

// Use for every admin call. Example: adminFetch('/admin/pin-requests')
export async function adminFetch<T = any>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = await SecureStore.getItemAsync('admin_token');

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
        throw new Error(data.message || data.error || `Request failed (status ${res.status})`);
  }
  return data as T;
}