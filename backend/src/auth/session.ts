import { createHash, randomBytes } from 'node:crypto';
import type { CookieOptions, Request, Response } from 'express';

export const SESSION_DURATION_SECONDS: number = 12 * 60 * 60;

const cookieName: string = 'doron_session';
const tokenFormat: RegExp = /^[A-Za-z0-9_-]{43}$/;

export function sessionToken(request: Request): string | null {
  const cookies: string[] = (request.headers.cookie ?? '').split(';');
  for (const cookie of cookies) {
    const [name, value] = cookie.trim().split('=', 2);
    if (name === cookieName && value && tokenFormat.test(value)) return value;
  }
  return null;
}

export function newSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function cookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.COOKIE_SECURE === 'true',
    path: '/',
  };
}

export function setSessionCookie(response: Response, token: string): void {
  response.cookie(cookieName, token, {
    ...cookieOptions(),
    maxAge: SESSION_DURATION_SECONDS * 1_000,
  });
}

export function clearSessionCookie(response: Response): void {
  response.clearCookie(cookieName, cookieOptions());
}
