import { NextRequest, NextResponse } from 'next/server';
import { verifySyncBearer } from '@/lib/auth';
import { ingestPhoneBatch } from '@/lib/db';
import { IngestPayload } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (!verifySyncBearer(request.headers.get('authorization'))) {
    return NextResponse.json({ error: 'Invalid sync token' }, { status: 401 });
  }

  try {
    const payload = (await request.json()) as IngestPayload;
    if (!payload || !payload.profileId) {
      return NextResponse.json({ error: 'Missing profileId' }, { status: 400 });
    }

    const result = await ingestPhoneBatch(payload);
    return NextResponse.json({
      ok: true,
      ...result,
      serverTimeMs: Date.now(),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Ingest failed';
    console.error('[api/ingest]', msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
