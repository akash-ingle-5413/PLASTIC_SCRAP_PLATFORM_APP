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

// Uploads one photo (multipart) via XMLHttpRequest for React Native FormData compatibility.
export function userUpload<T = any>(
  path: string,
  token: string | undefined,
  fileUri: string
): Promise<T> {
  return new Promise((resolve, reject) => {
    const normalizedUri = fileUri.startsWith('file://') ? fileUri : `file://${fileUri}`;
    const form = new FormData();
    form.append('photo', {
      uri: normalizedUri,
      name: `photo-${Date.now()}.jpg`,
      type: 'image/jpeg',
    } as any);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE_URL}${path}`);
    xhr.setRequestHeader('Authorization', `Bearer ${token ?? ''}`);

    xhr.onload = () => {
      let data: any = {};
      try {
        data = xhr.responseText ? JSON.parse(xhr.responseText) : {};
      } catch {
        data = {};
      }

      if (xhr.status === 401 && data.code === 'LOGGED_IN_ELSEWHERE') {
        authEvents.onLoggedOut?.();
      }
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new Error(data.error || data.message || 'Something went wrong.'));
        return;
      }
      resolve(data as T);
    };

    xhr.onerror = () => {
      reject(new Error('Network error while uploading photo.'));
    };

    xhr.send(form as any);
  });
}