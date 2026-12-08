import { NextResponse } from 'next/server';
import { getBackendApiUrl } from '../../../../lib/auth-server';

export async function POST(request) {
  try {
    const body = await request.text();
    const targetUrl = `${getBackendApiUrl()}/api/public/enquiries`;
    const upstream = await fetch(targetUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body,
      cache: 'no-store',
    });

    const responseText = await upstream.text();
    let payload;
    try {
      payload = responseText ? JSON.parse(responseText) : null;
    } catch {
      payload = { success: false, message: 'Invalid response from CRM service.' };
    }

    return NextResponse.json(payload, { status: upstream.status });
  } catch {
    return NextResponse.json(
      { success: false, message: 'Unable to reach FreshMart CRM service right now.' },
      { status: 502 }
    );
  }
}
