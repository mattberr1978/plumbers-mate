import { NextResponse, type NextRequest } from 'next/server';
import { isAdminAuthorized } from '@/lib/admin-auth';

function unauthorized() {
  return new NextResponse('Authentication required', { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="Plumbers Mate admin"' } });
}

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname.startsWith('/admin')) {
    const expected = process.env.ADMIN_PASSWORD || (process.env.NODE_ENV === 'production' ? '' : 'admin');
    if (!expected || !isAdminAuthorized(req.headers.get('authorization'), expected)) return unauthorized();
  }
  // Custom engineer domains (e.g. garygas.co.uk) serve that engineer's site at "/".
  const host = (req.headers.get('host') ?? '').toLowerCase();
  const appHost = new URL(process.env.APP_URL || 'http://localhost:3000').host.toLowerCase();
  const isAppHost = host === appHost || host.startsWith('localhost') || host.startsWith('127.0.0.1') || host.endsWith('.vercel.app') || host.endsWith('.onrender.com');
  if (!isAppHost && host && (pathname === '/' || pathname === '/privacy')) {
    const url = req.nextUrl.clone();
    url.pathname = `/site/${encodeURIComponent(host)}${pathname === '/' ? '' : pathname}`;
    return NextResponse.rewrite(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ['/((?!_next/|favicon.ico|api/).*)'] };
