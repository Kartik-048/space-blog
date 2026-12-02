import { NextResponse } from 'next/server';
import { adminPassword, createSession, isAdmin, sessionCookie } from '@/lib/admin-session';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const { password } = await request.json();
    const validPassword = adminPassword();
    if (!validPassword) {
      return NextResponse.json({ success: false, error: 'Admin access is not configured. Set ADMIN_PANEL on the server.' }, { status: 503 });
    }

    if (password === validPassword) {
      const response = NextResponse.json({
        success: true,
        message: 'Authentication successful',
      });
      response.cookies.set(sessionCookie, createSession(), { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/', maxAge: 8 * 60 * 60 });
      return response;
    }

    return NextResponse.json(
      { success: false, error: 'Invalid security code' },
      { status: 401 }
    );
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: 'Authentication error: ' + error.message },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  return NextResponse.json({ success: isAdmin(request) });
}

export async function DELETE() {
  const response = NextResponse.json({ success: true });
  response.cookies.set(sessionCookie, '', { path: '/', maxAge: 0 });
  return response;
}
