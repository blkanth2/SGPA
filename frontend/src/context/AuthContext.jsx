import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import client, { setAccessToken, setLogoutHandler } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const handleAuthResponse = useCallback((data) => {
    setAccessToken(data.accessToken);
    setUser(data.user);
  }, []);

  const clearAuth = useCallback(() => {
    setAccessToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    setLogoutHandler(clearAuth);
    // Try to silently restore a session via the refresh cookie on first load.
    (async () => {
      try {
        const { data } = await client.post('/auth/refresh');
        handleAuthResponse(data);
      } catch {
        clearAuth();
      } finally {
        setLoading(false);
      }
    })();
  }, [clearAuth, handleAuthResponse]);

  const login = useCallback(
    async (identifier, password) => {
      const { data } = await client.post('/auth/login', { identifier, password });
      handleAuthResponse(data);
      return data.user;
    },
    [handleAuthResponse]
  );

  const loginWithOtp = useCallback(
    async (phoneNumber, code) => {
      const { data } = await client.post('/auth/otp/verify', { phoneNumber, code });
      handleAuthResponse(data);
      return data.user;
    },
    [handleAuthResponse]
  );

  const register = useCallback(
    async (payload) => {
      const { data } = await client.post('/auth/register', payload);
      handleAuthResponse(data);
      return data.user;
    },
    [handleAuthResponse]
  );

  const logout = useCallback(async () => {
    try {
      await client.post('/auth/logout');
    } finally {
      clearAuth();
    }
  }, [clearAuth]);

  const refreshProfile = useCallback(async () => {
    const { data } = await client.get('/profile');
    setUser((prev) => ({ ...prev, ...data }));
    return data;
  }, []);

  return (
    <AuthContext.Provider value={{ user, setUser, loading, login, loginWithOtp, register, logout, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
