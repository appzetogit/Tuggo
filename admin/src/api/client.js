// Access token sirf memory me; refresh token httpOnly cookie me rehta hai
let accessToken = null;
let refreshing = null;
let onExpired = () => {};

export const setSessionExpiredHandler = (fn) => {
  onExpired = fn;
};

// Ek time par ek hi refresh, kyunki refresh token ek baar hi chalta hai
export function refreshSession() {
  refreshing ??= fetch('/api/v1/auth/admin/refresh', { method: 'POST' })
    .then(async (res) => {
      if (!res.ok) throw new Error('Session expired');
      const { data } = await res.json();
      accessToken = data.accessToken;
      return data.admin;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

async function send(path, options = {}) {
  const request = () =>
    fetch(`/api/v1${path}`, {
      ...options,
      headers: {
        ...(options.body && { 'Content-Type': 'application/json' }),
        ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
      },
    });

  let res = await request();
  if (res.status === 401 && !/^\/auth\/admin\/(login|refresh|logout)/.test(path)) {
    try {
      await refreshSession();
    } catch {
      onExpired();
      throw new Error('Session expired, please log in again');
    }
    res = await request();
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.details?.[0]?.message || body?.message || `Request failed (${res.status})`);
  }
  return res;
}

export async function api(path, { body, ...options } = {}) {
  const res = await send(path, { ...options, ...(body && { body: JSON.stringify(body) }) });
  return (await res.json()).data;
}

export const apiBlob = async (path) => (await send(path)).blob();

export async function login(email, password) {
  const data = await api('/auth/admin/login', { method: 'POST', body: { email, password } });
  accessToken = data.accessToken;
  return data.admin;
}

export async function logout() {
  await send('/auth/admin/logout', { method: 'POST' });
  accessToken = null;
}

export async function changePassword(body) {
  const data = await api('/auth/admin/password', { method: 'POST', body });
  accessToken = data.accessToken;
}
