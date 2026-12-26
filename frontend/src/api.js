const API_BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/+$/, '');
const TOKEN_KEY = 'queueease_staff_jwt';
const USER_KEY = 'queueease_staff_user';

export function getAuthToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function getStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveAuthSession(token, user) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearAuthSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

async function request(path, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };

  if (options.auth) {
    const jwt = getAuthToken();
    if (jwt) {
      headers.Authorization = `Bearer ${jwt}`;
    }
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}/api${path}`, {
      ...options,
      headers
    });
  } catch {
    const error = new Error('Unable to reach the server. Please check your internet connection.');
    error.isNetworkError = true;
    throw error;
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(data.error || `Request failed with status ${response.status}.`);
    error.status = response.status;
    throw error;
  }

  return data;
}

export const api = {
  getServices: () => request('/services'),
  issueToken: (serviceId, visitorName) =>
    request('/tokens', {
      method: 'POST',
      body: JSON.stringify({ serviceId, visitorName })
    }),
  getTokenByPublicId: (publicId) => request(`/tokens/${encodeURIComponent(publicId)}`),
  cancelToken: (publicId) =>
    request(`/tokens/${encodeURIComponent(publicId)}/cancel`, {
      method: 'POST'
    }),
  getDisplaySnapshot: (serviceId) =>
    request(serviceId ? `/display?serviceId=${encodeURIComponent(serviceId)}` : '/display'),
  login: (email, password) =>
    request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    }),
  getMe: () => request('/auth/me', { auth: true }),
  getStaffQueue: (serviceId) => request(`/staff/queue/${serviceId}`, { auth: true }),
  callNext: (serviceId) =>
    request(`/staff/queue/${serviceId}/call-next`, {
      method: 'POST',
      auth: true
    }),
  skipToken: (tokenId) =>
    request(`/staff/tokens/${tokenId}/skip`, {
      method: 'POST',
      auth: true
    }),
  recallToken: (tokenId) =>
    request(`/staff/tokens/${tokenId}/recall`, {
      method: 'POST',
      auth: true
    }),
  completeToken: (tokenId) =>
    request(`/staff/tokens/${tokenId}/complete`, {
      method: 'POST',
      auth: true
    }),
  getReportsSummary: ({ days = 7, serviceId = '' } = {}) => {
    const params = new URLSearchParams({ days: String(days) });
    if (serviceId) params.set('serviceId', String(serviceId));
    return request(`/reports/summary?${params.toString()}`, { auth: true });
  }
};

export { API_BASE_URL };
