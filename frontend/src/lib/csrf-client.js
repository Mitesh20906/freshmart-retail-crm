'use client';

export function getCsrfCookie() {
  if (typeof document === 'undefined') return '';
  const match = document.cookie
    .split('; ')
    .find((row) => row.startsWith('crm_csrf='));
  return match ? decodeURIComponent(match.split('=')[1]) : '';
}

export async function apiRequest(url, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const headers = {
    ...(options.headers || {}),
  };

  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(method)) {
    headers['x-csrf-token'] = getCsrfCookie();
  }

  const response = await fetch(url, {
    ...options,
    method,
    headers,
    credentials: 'same-origin',
    cache: 'no-store',
  });

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  const isRevokedSession =
    response.status === 403 && /deactivated|removed/i.test(payload?.message || '');

  if ((response.status === 401 || isRevokedSession) && typeof window !== 'undefined') {
    if (!window.location.pathname.startsWith('/login')) {
      window.location.assign('/login?reason=expired');
    }
  }

  return {
    ok: response.ok,
    status: response.status,
    payload,
  };
}
