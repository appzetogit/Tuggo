import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useState } from 'react';
import * as client from '../api/client.js';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [admin, setAdmin] = useState(null);
  const [loading, setLoading] = useState(true);
  const queryClient = useQueryClient();

  useEffect(() => {
    client.setSessionExpiredHandler(() => setAdmin(null));
    client
      .refreshSession()
      .then(setAdmin)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  // Super admin access badle to bina reload ke menu update ho; band account logout ho
  const signedIn = Boolean(admin);
  useEffect(() => {
    if (!signedIn) return undefined;
    const sync = () =>
      client
        .api('/auth/admin/me')
        .then((next) => setAdmin((old) => (old && JSON.stringify(old) !== JSON.stringify(next) ? next : old)))
        .catch(() => client.refreshSession().catch(() => setAdmin(null)));
    const timer = setInterval(sync, 20_000);
    window.addEventListener('focus', sync);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', sync);
    };
  }, [signedIn]);

  const value = {
    admin,
    loading,
    login: async (email, password) => setAdmin(await client.login(email, password)),
    logout: async () => {
      await client.logout();
      queryClient.clear();
      setAdmin(null);
    },
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
