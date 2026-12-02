import { createHmac, timingSafeEqual } from 'crypto';

export const sessionCookie = 'astronomia_admin_session';
export function adminPassword(): string {
  return process.env.ADMIN_PANEL || '';
}
function signature(value: string): string {
  const password = adminPassword();
  if (!password) throw new Error('ADMIN_PANEL is not configured');
  return createHmac('sha256', password).update(value).digest('hex');
}
export function createSession(): string {
  const expires = String(Date.now() + 8 * 60 * 60 * 1000);
  return `${expires}.${signature(expires)}`;
}
export function isAdmin(request: Request): boolean {
  if (!adminPassword()) return false;
  const token = request.headers.get('cookie')?.split(';').map(value => value.trim()).find(value => value.startsWith(sessionCookie + '='))?.slice(sessionCookie.length + 1);
  if (!token) return false;
  const [expires, supplied] = token.split('.');
  if (!expires || !supplied || !/^\d+$/.test(expires) || Number(expires) <= Date.now()) return false;
  const expected = signature(expires);
  return supplied.length === expected.length && timingSafeEqual(Buffer.from(supplied), Buffer.from(expected));
}
