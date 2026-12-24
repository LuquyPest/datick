import axios from 'axios';
import { askIdentity } from './utils/identity';

const api = axios.create({
  baseURL: '/api',
  withCredentials: true,
  headers: { 'X-Requested-With': 'XMLHttpRequest' }
});

api.interceptors.response.use(
  r => r,
  async err => {
    const path = window.location.pathname;
    if (err.response?.status === 401 && path !== '/login' && !path.startsWith('/espace') && !path.startsWith('/formulaire/') && !path.startsWith('/suivi/') && !path.startsWith('/invite') && path !== '/confidentialite' && path !== '/demo' && path !== '/reset-password' && path !== '/installation' && path !== '/invitation' && path !== '/validation' && path !== '/signature' && path !== '/solution' && path !== '/enquete' && path !== '/secret' && !path.startsWith('/aide/')) {
      window.location.href = err.response.data?.code === 'idle' ? '/login?expired=idle' : '/login';
    }
    // The server requires 2FA for this account: only the profile (to turn it on) is reachable
    if (err.response?.status === 403 && err.response.data?.code === '2fa_required' && !['/profile', '/reglages/profil'].includes(path)) {
      window.location.href = '/profile?2fa=required';
    }
    // A sensitive setting (v16.0): the person confirms who they are, then the same request goes again
    if (err.response?.status === 403 && !err.config?.confirmed) {
      let data = err.response.data;
      if (data instanceof Blob) data = await data.text().then(t => JSON.parse(t)).catch(() => null);
      if (data?.code === 'identity_required' && await askIdentity(data.methods || [])) return api.request({ ...err.config, confirmed: true });
    }
    return Promise.reject(err);
  }
);

export default api;
