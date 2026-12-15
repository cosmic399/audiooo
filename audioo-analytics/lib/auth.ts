import 'server-only';
import { cookies } from 'next/headers';
import { SignJWT, jwtVerify } from 'jose';

const COOKIE_NAME = 'audiooo_analytics_session';

export interface AuthSession {
  username: string;
  exp?: number;
}

export function getAdminCredentials() {
  const username = process.env.ADMIN_USERNAME?.trim() || 'cosmic399';
  const password = process.env.ADMIN_PASSWORD || 'audiooo2026';
  const usingDefaultPassword = !process.env.ADMIN_PASSWORD;
  const syncToken = process.env.INGEST_SYNC_TOKEN?.trim() || 'audiooo-sync-2026';
  const usingDefaultSyncToken = !process.env.INGEST_SYNC_TOKEN;
  return { username, password, usingDefaultPassword, syncToken, usingDefaultSyncToken };
}

function getSecretKey(): Uint8Array {
  const secret =
    process.env.SESSION_SECRET?.trim() ||
    'dev-fallback-session-secret-change-in-vercel-env';
  return new TextEncoder().encode(secret);
}

export async function signSessionToken(username: string): Promise<string> {
  return new SignJWT({ username })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('14d')
    .sign(getSecretKey());
}

export async function verifySessionToken(token: string | undefined): Promise<AuthSession | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getSecretKey(), {
      algorithms: ['HS256'],
    });
    const username = typeof payload.username === 'string' ? payload.username : null;
    if (!username) return null;
    return { username, exp: payload.exp };
  } catch {
    return null;
  }
}

export async function getSession(): Promise<AuthSession | null> {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export async function setSessionCookie(username: string) {
  const token = await signSessionToken(username);
  const store = await cookies();
  store.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 14,
  });
}

export async function clearSessionCookie() {
  const store = await cookies();
  store.delete(COOKIE_NAME);
}

export function verifySyncBearer(authHeader: string | null): boolean {
  const { syncToken } = getAdminCredentials();
  if (!authHeader) return false;
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  return token === syncToken;
}
