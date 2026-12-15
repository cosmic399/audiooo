import { NextRequest, NextResponse } from 'next/server';
import { getAdminCredentials, setSessionCookie } from '@/lib/auth';

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { username?: string; password?: string };
    const creds = getAdminCredentials();

    if (
      body.username?.trim() !== creds.username ||
      body.password !== creds.password
    ) {
      return NextResponse.json(
        { error: 'Invalid username or password' },
        { status: 401 }
      );
    }

    await setSessionCookie(creds.username);
    return NextResponse.json({ ok: true, username: creds.username });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}
