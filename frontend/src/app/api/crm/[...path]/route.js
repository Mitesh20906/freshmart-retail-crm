import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import {
  SESSION_COOKIE,
  CSRF_COOKIE,
  getBackendApiUrl,
  verifyCsrf,
  isHttpsRequest,
} from '../../../../lib/auth-server';

const ALLOWED_TOP_SEGMENTS = new Set(['leads', 'users', 'auth', 'notifications']);

async function proxyRequest(request, context) {
  const { path = [] } = await context.params;
  if (!Array.isArray(path) || path.length === 0 || !ALLOWED_TOP_SEGMENTS.has(path[0])) {
    return NextResponse.json(
      { success: false, message: 'Forbidden API route.' },
      { status: 403 }
    );
  }

  const method = request.method.toUpperCase();
  if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(method)) {
    const csrfValid = await verifyCsrf(request);
    if (!csrfValid) {
      return NextResponse.json(
        { success: false, message: 'Invalid or missing CSRF token.' },
        { status: 403 }
      );
    }
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) {
    return NextResponse.json(
      { success: false, message: 'Session expired. Please log in again.' },
      { status: 401 }
    );
  }

  const incomingUrl = new URL(request.url);
  const targetUrl = `${getBackendApiUrl()}/api/${path.join('/')}${incomingUrl.search}`;

  const fetchOptions = {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
    },
    cache: 'no-store',
  };

  if (['POST', 'PATCH', 'PUT'].includes(method)) {
    const rawBody = await request.text();
    fetchOptions.headers['Content-Type'] = 'application/json';
    fetchOptions.body = rawBody;
  }

  try {
    const backendRes = await fetch(targetUrl, fetchOptions);
    const data = await backendRes.json();
    const res = NextResponse.json(data, { status: backendRes.status });

    const isRevokedSession =
      backendRes.status === 403 && /deactivated|removed/i.test(data?.message || '');

    if (backendRes.status === 401 || isRevokedSession) {
      const secure = isHttpsRequest(request);
      res.cookies.set(SESSION_COOKIE, '', { httpOnly: true, sameSite: 'lax', secure, path: '/', maxAge: 0 });
      res.cookies.set(CSRF_COOKIE, '', { httpOnly: false, sameSite: 'lax', secure, path: '/', maxAge: 0 });
    }

    return res;
  } catch {
    return NextResponse.json(
      { success: false, message: 'Backend API is currently unavailable.' },
      { status: 503 }
    );
  }
}

export async function GET(request, context) {
  return proxyRequest(request, context);
}

export async function POST(request, context) {
  return proxyRequest(request, context);
}

export async function PATCH(request, context) {
  return proxyRequest(request, context);
}

export async function PUT(request, context) {
  return proxyRequest(request, context);
}

export async function DELETE(request, context) {
  return proxyRequest(request, context);
}
