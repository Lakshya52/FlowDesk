import axios from 'axios';
import { API_BASE_URL } from './urls';

const api = axios.create({
    baseURL: API_BASE_URL,
    headers: { 'Content-Type': 'application/json' },
});

let refreshPromise: Promise<string | null> | null = null;

function getStoredToken(): string | null {
    return localStorage.getItem('flowdesk_token');
}

function clearAuthStorage() {
    localStorage.removeItem('flowdesk_token');
    localStorage.removeItem('flowdesk_user');
}

async function maybeRefreshToken(): Promise<string | null> {
    const token = getStoredToken();
    if (!token) return null;

    try {
        const parts = token.split('.');
        if (parts.length !== 3) return token;
        const payload = JSON.parse(atob(parts[1]));
        const exp = typeof payload?.exp === 'number' ? payload.exp * 1000 : null;
        if (!exp) return token;
        const expiresInMs = exp - Date.now();
        if (expiresInMs > 24 * 60 * 60 * 1000) return token;
        if (expiresInMs <= 0) return null;
    } catch {
        return token;
    }

    if (!refreshPromise) {
        refreshPromise = api.post('/auth/refresh')
            .then(({ data }) => {
                if (data?.token) {
                    localStorage.setItem('flowdesk_token', data.token);
                    return data.token as string;
                }
                return null;
            })
            .catch(() => null)
            .finally(() => { refreshPromise = null; });
    }

    return refreshPromise;
}

api.interceptors.request.use(async (config) => {
    const isRefreshCall = config.url?.includes('/auth/refresh');
    if (isRefreshCall) {
        const token = getStoredToken();
        if (token) config.headers.Authorization = `Bearer ${token}`;
        return config;
    }

    const token = await maybeRefreshToken();
    if (token) {
        config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
});

api.interceptors.response.use(
    (response) => response,
    (error) => {
        const url = error.config?.url || '';
        const isImportRoute = url.includes('/import/');

        if (error.response?.status === 401 && !isImportRoute) {
            clearAuthStorage();
            const currentPath = window.location.hash ? window.location.hash.replace('#', '') : window.location.pathname;
            if (!currentPath.includes('/login')) {
                window.location.href = window.location.hash ? '/#/login' : '/login';
            }
        }
        return Promise.reject(error);
    }
);

export default api;
