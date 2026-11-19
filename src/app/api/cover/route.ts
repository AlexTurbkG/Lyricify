import { NextRequest, NextResponse } from 'next/server';

// Same-origin relay for Spotify album art. The browser can't read pixels from
// a cross-origin image (canvas gets "tainted"), so the colour-picker loads the
// cover through here instead. It only ever fetches Spotify's own image hosts
// and returns the bytes unchanged.
const ALLOWED_HOSTS = [/\.scdn\.co$/i, /\.spotifycdn\.com$/i];
const MAX_BYTES = 5_000_000;

export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get('url');
  if (!raw) return NextResponse.json({ error: 'Missing url.' }, { status: 400 });

  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    return NextResponse.json({ error: 'Invalid url.' }, { status: 400 });
  }

  if (target.protocol !== 'https:' || !ALLOWED_HOSTS.some((re) => re.test(target.hostname))) {
    return NextResponse.json({ error: 'Host not allowed.' }, { status: 403 });
  }

  try {
    const upstream = await fetch(target, {
      cache: 'no-store',
      redirect: 'error', // a redirect could point somewhere that isn't allowed
      signal: AbortSignal.timeout(8000),
    });
    if (!upstream.ok) return NextResponse.json({ error: 'Cover not available.' }, { status: 502 });

    const type = upstream.headers.get('content-type') || '';
    if (!type.startsWith('image/')) return NextResponse.json({ error: 'Not an image.' }, { status: 415 });

    const bytes = await upstream.arrayBuffer();
    if (bytes.byteLength > MAX_BYTES) return NextResponse.json({ error: 'Image too large.' }, { status: 413 });

    return new NextResponse(bytes, {
      headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=86400, immutable' },
    });
  } catch (err) {
    // Node's "fetch failed" hides the real reason in err.cause - log that.
    const cause = (err as any)?.cause;
    console.error('[cover] fetch failed:', cause?.code ?? '', cause?.message ?? (err as Error)?.message);
    return NextResponse.json({ error: 'Could not fetch cover.' }, { status: 502 });
  }
}
