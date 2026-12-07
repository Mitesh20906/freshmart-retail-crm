import { NextResponse } from 'next/server';
import {
  SESSION_COOKIE,
  CSRF_COOKIE,
  verifyCsrf,
} from '../../../../lib/auth-server';

export async function POST(request) {
  const csrfValid = await verifyCsrf(request);
  if (!csrfValid) {
    return NextResponse.json(
      { success: false, message: 'Invalid or missing CSRF token.' },
      { status: 403 }
    );
  }

  const response = NextResponse.json(
    { success: true, message: 'Logged out successfully.' },
    { status: 200 }
  );

  response.cookies.set(SESSION_COOKIE, '', { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 0 });
  response.cookies.set(CSRF_COOKIE, '', { httpOnly: false, sameSite: 'lax', path: '/', maxAge: 0 });

  return response;
}
