import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { getConsolidatedAnalytics } from '@/lib/analytics';
import { resetAllStoredData } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const profile = request.nextUrl.searchParams.get('profile') || 'ALL';
  const data = await getConsolidatedAnalytics(profile);
  return NextResponse.json(data);
}

export async function DELETE(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const profile = request.nextUrl.searchParams.get('profile') || 'ALL';
  await resetAllStoredData(profile);
  return NextResponse.json({ ok: true });
}
