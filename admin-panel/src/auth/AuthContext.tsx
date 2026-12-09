import { createContext, useContext, useState } from "react";
import type { ReactNode } from "react";
import { loginAdmin, logoutAdmin } from "../api/auth.api";
import { storage } from "../utils/storage";
import type { Admin } from "../types/common";

interface AuthContextValue {
  admin: Admin | null;
  isLoggedIn: boolean;
  login: (email: string, pin: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [admin, setAdmin] = useState<Admin | null>(storage.getAdmin());

  const login = async (email: string, pin: string) => {
    const data = await loginAdmin(email, pin);
    storage.setToken(data.token);
    storage.setAdmin(data.admin);
    setAdmin(data.admin);
  };

  const logout = async () => {
    try {
      await logoutAdmin();
    } catch {
      // even if the API fails, log out on this side
    }
    storage.clear();
    setAdmin(null);
  };

  return (
    <AuthContext.Provider
      value={{ admin, isLoggedIn: !!admin && !!storage.getToken(), login, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}