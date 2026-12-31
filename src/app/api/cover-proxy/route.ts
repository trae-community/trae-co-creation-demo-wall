import { NextRequest, NextResponse } from 'next/server';
import { CoverProxyError, fetchCoverImage, getCoverImageHosts, validateCoverImageUrl } from '@/lib/cover-proxy';

export const runtime = 'nodejs';

let activeRequests = 0;
let windowStart = Date.now();
let windowRequests = 0;
const MAX_CONCURRENT = 8;
const MAX_PER_MINUTE = 120;

function imageError(error: unknown) {
  const status = error instanceof CoverProxyError ? error.status : 502;
  const message = error instanceof CoverProxyError ? error.message : 'Failed to fetch image';
  return NextResponse.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
}

/**
 * 封面图代理：仅从受控图片来源读取，保留海报合成的 data URL 接口。
 *
 * GET /api/cover-proxy?url=<encoded-image-url>
 */
export async function GET(req: NextRequest) {
  const url = req.nextUrl.searchParams.get('url');

  if (!url) {
    return NextResponse.json({ error: 'Missing url parameter' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }
  let hosts: string[];
  try {
    hosts = getCoverImageHosts();
    validateCoverImageUrl(url, hosts);
  } catch (error) {
    return imageError(error);
  }
  if (Date.now() - windowStart >= 60000) {
    windowStart = Date.now(); windowRequests = 0;
  }
  if (activeRequests >= MAX_CONCURRENT || windowRequests >= MAX_PER_MINUTE) {
    return NextResponse.json({ error: 'Too many image requests' }, {
      status: 429, headers: { 'Cache-Control': 'no-store', 'Retry-After': '60' },
    });
  }
  windowRequests++; activeRequests++;
  try {
    const dataUrl = await fetchCoverImage(url, { hosts });
    return new NextResponse(dataUrl, {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    return imageError(error);
  } finally {
    activeRequests--;
  }
}
