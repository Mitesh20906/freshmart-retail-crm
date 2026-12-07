import { NextResponse } from 'next/server';
import {
  SESSION_COOKIE,
  CSRF_COOKIE,
  getServerSession,
} from '../../../../lib/auth-server';

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    const res = NextResponse.json(
      { success: false, message: 'Not authenticated.' },
      { status: 401 }
    );
    res.cookies.set(SESSION_COOKIE, '', { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 0 });
    res.cookies.set(CSRF_COOKIE, '', { httpOnly: false, sameSite: 'lax', path: '/', maxAge: 0 });
    return res;
  }

  return NextResponse.json(
    {
      success: true,
      data: { user: session.user },
    },
    { status: 200 }
  );
}
