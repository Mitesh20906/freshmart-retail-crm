import { NextResponse } from 'next/server';
import {
  SESSION_COOKIE,
  CSRF_COOKIE,
  cookieOptions,
  generateCsrfToken,
  getBackendApiUrl,
} from '../../../../lib/auth-server';

export async function POST(request) {
  try {
    const body = await request.json();

    const backendRes = await fetch(`${getBackendApiUrl()}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: body?.email,
        password: body?.password,
      }),
      cache: 'no-store',
    });

    const payload = await backendRes.json();

    if (!backendRes.ok || !payload?.success || !payload?.data?.token) {
      return NextResponse.json(
        {
          success: false,
          message: payload?.message || 'Login failed.',
          errors: payload?.errors || null,
        },
        { status: backendRes.status }
      );
    }

    const csrfToken = generateCsrfToken();
    const response = NextResponse.json(
      {
        success: true,
        message: 'Login successful.',
        data: {
          user: payload.data.user,
        },
      },
      { status: 200 }
    );

    // Store JWT exclusively in an HttpOnly cookie; never expose it to client JS
    response.cookies.set(SESSION_COOKIE, payload.data.token, cookieOptions(true, request));
    response.cookies.set(CSRF_COOKIE, csrfToken, cookieOptions(false, request));

    return response;
  } catch {
    return NextResponse.json(
      {
        success: false,
        message: 'Unable to reach authentication server.',
      },
      { status: 503 }
    );
  }
}
