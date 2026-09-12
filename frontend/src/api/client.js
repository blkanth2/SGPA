import axios from 'axios';

const client = axios.create({
  // In local dev, Vite's proxy (vite.config.js) forwards '/api' to the backend, so the
  // default same-origin path works with no env var needed. For a split cloud deploy
  // (frontend on Vercel/Netlify, backend on Render/Railway), set VITE_API_BASE_URL to
  // the backend's full URL, e.g. https://jntu-calculator-api.onrender.com/api
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  withCredentials: true, // send the httpOnly refresh cookie
});

let accessToken = null;
let onLogout = () => {};

export function setAccessToken(token) {
  accessToken = token;
}

export function setLogoutHandler(fn) {
  onLogout = fn;
}

client.interceptors.request.use((config) => {
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

let refreshingPromise = null;

client.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    if (error.response?.status === 401 && !original._retry && !original.url.includes('/auth/')) {
      original._retry = true;
      try {
        if (!refreshingPromise) {
          refreshingPromise = client.post('/auth/refresh').finally(() => {
            refreshingPromise = null;
          });
        }
        const { data } = await refreshingPromise;
        setAccessToken(data.accessToken);
        original.headers.Authorization = `Bearer ${data.accessToken}`;
        return client(original);
      } catch (refreshErr) {
        onLogout();
        return Promise.reject(refreshErr);
      }
    }
    return Promise.reject(error);
  }
);

export function assetUrl(path) {
  if (!path) return path;
  if (/^https?:\/\//i.test(path)) return path; // already absolute
  const base = import.meta.env.VITE_API_BASE_URL || '';
  // VITE_API_BASE_URL points at .../api — strip that suffix to get the server origin.
  const origin = base.replace(/\/api\/?$/, '');
  return `${origin}${path}`;
}

export default client;
