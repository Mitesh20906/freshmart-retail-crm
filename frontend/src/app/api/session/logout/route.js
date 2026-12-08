import { NextResponse } from 'next/server';
import {
  SESSION_COOKIE,
  CSRF_COOKIE,
  verifyCsrf,
  isHttpsRequest,
} from '../../../../lib/auth-server';

export async function POST(request) {
  const origin = request.headers.get('origin');
  const host = request.headers.get('host');
  if (origin && host) {
    try {
      if (new URL(origin).host !== host) {
        return NextResponse.json(
          { success: false, message: 'Cross-origin logout rejected.' },
          { status: 403 }
        );
      }
    } catch {
      return NextResponse.json(
        { success: false, message: 'Invalid origin.' },
        { status: 403 }
      );
    }
  }

  // Enforce CSRF if CSRF cookie exists; if cookies are absent/stale on same-origin, still clear session.
  const csrfCookie = request.cookies.get(CSRF_COOKIE)?.value;
  if (csrfCookie) {
    const csrfValid = await verifyCsrf(request);
    if (!csrfValid) {
      return NextResponse.json(
        { success: false, message: 'Invalid or missing CSRF token.' },
        { status: 403 }
      );
    }
  }

  const secure = isHttpsRequest(request);
  const response = NextResponse.json(
    { success: true, message: 'Logged out successfully.' },
    { status: 200 }
  );

  response.cookies.set(SESSION_COOKIE, '', { httpOnly: true, sameSite: 'lax', secure, path: '/', maxAge: 0 });
  response.cookies.set(CSRF_COOKIE, '', { httpOnly: false, sameSite: 'lax', secure, path: '/', maxAge: 0 });

  return response;
}
