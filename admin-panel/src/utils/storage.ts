const TOKEN_KEY = "admin_token";
const ADMIN_KEY = "admin_info";

export const storage = {
  getToken: () => localStorage.getItem(TOKEN_KEY),
  setToken: (token: string) => localStorage.setItem(TOKEN_KEY, token),
  getAdmin: () => {
    const raw = localStorage.getItem(ADMIN_KEY);
    return raw ? JSON.parse(raw) : null;
  },
  setAdmin: (admin: unknown) =>
    localStorage.setItem(ADMIN_KEY, JSON.stringify(admin)),
  clear: () => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(ADMIN_KEY);
  },
};