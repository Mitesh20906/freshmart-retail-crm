import crypto from 'crypto';
import { cookies } from 'next/headers';

export const SESSION_COOKIE = 'crm_session';
export const CSRF_COOKIE = 'crm_csrf';

export function getBackendApiUrl() {
  return process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
}

export function generateCsrfToken() {
  return crypto.randomBytes(32).toString('hex');
}

export function isHttpsRequest(request) {
  if (process.env.COOKIE_SECURE === 'true') return true;
  if (!request) return false;
  const forwardedProto = request.headers?.get?.('x-forwarded-proto');
  if (forwardedProto) {
    return forwardedProto.split(',')[0].trim() === 'https';
  }
  return request.nextUrl?.protocol === 'https:';
}

export function cookieOptions(isHttpOnly, request = null) {
  return {
    httpOnly: isHttpOnly,
    sameSite: 'lax',
    secure: isHttpsRequest(request),
    path: '/',
    maxAge: 60 * 60 * 24, // 1 day
  };
}

export async function verifyCsrf(request) {
  const origin = request.headers.get('origin');
  const host = request.headers.get('host');
  if (origin && host) {
    try {
      const parsedOrigin = new URL(origin);
      if (parsedOrigin.host !== host) {
        return false;
      }
    } catch {
      return false;
    }
  }

  const headerToken = request.headers.get('x-csrf-token');
  const cookieStore = await cookies();
  const cookieToken = cookieStore.get(CSRF_COOKIE)?.value;

  if (!headerToken || !cookieToken) {
    return false;
  }

  const headerBuf = Buffer.from(headerToken, 'utf8');
  const cookieBuf = Buffer.from(cookieToken, 'utf8');
  if (headerBuf.length !== cookieBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(headerBuf, cookieBuf);
}

export async function getServerSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) {
    return null;
  }

  try {
    const res = await fetch(`${getBackendApiUrl()}/api/auth/me`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: 'no-store',
    });

    if (!res.ok) {
      return null;
    }

    const payload = await res.json();
    if (!payload?.success || !payload?.data?.user) {
      return null;
    }

    return {
      user: payload.data.user,
      token,
    };
  } catch {
    return null;
  }
}
