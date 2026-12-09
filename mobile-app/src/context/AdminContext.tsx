import React, { createContext, useContext, useEffect, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import { router } from 'expo-router';
import { API_BASE_URL } from './UserContext';

const TOKEN_KEY = 'admin_token';

export interface AdminInfo {
  id: string;
  email: string;
  name: string;
}

type AdminContextType = {
  admin: AdminInfo | null;
  loading: boolean;
  // Returns an error message, or null when login worked
  login: (email: string, pin: string) => Promise<string | null>;
  logout: () => Promise<void>;
};

const AdminContext = createContext<AdminContextType | undefined>(undefined);

export function AdminProvider({ children }: { children: React.ReactNode }) {
  const [admin, setAdmin] = useState<AdminInfo | null>(null);
  const [loading, setLoading] = useState(true);

  // On start: if a saved token is still valid, keep the admin logged in
  useEffect(() => {
    const restore = async () => {
      try {
        const token = await SecureStore.getItemAsync(TOKEN_KEY);
        if (!token) return;

        const res = await fetch(`${API_BASE_URL}/admin/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          setAdmin(data.admin);
        } else {
          await SecureStore.deleteItemAsync(TOKEN_KEY);
        }
      } catch {
        // Backend not reachable: stay logged out
      } finally {
        setLoading(false);
      }
    };
    restore();
  }, []);

  const login = async (email: string, pin: string) => {
    try {
      const res = await fetch(`${API_BASE_URL}/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim().toLowerCase(), pin }),
      });
      const data = await res.json();

      if (!res.ok) return data.message || 'Could not sign in.';

      await SecureStore.setItemAsync(TOKEN_KEY, data.token);
      setAdmin(data.admin);
      return null;
    } catch {
      return `Could not reach backend at ${API_BASE_URL}. Check your PC IPv4 and Wi-Fi connection.`;
    }
  };

  const logout = async () => {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
    setAdmin(null);
    router.replace('/admin/login');
  };

  return (
    <AdminContext.Provider value={{ admin, loading, login, logout }}>
      {children}
    </AdminContext.Provider>
  );
}

export function useAdmin() {
  const context = useContext(AdminContext);
  if (!context) {
    throw new Error('useAdmin must be used inside an AdminProvider');
  }
  return context;
}