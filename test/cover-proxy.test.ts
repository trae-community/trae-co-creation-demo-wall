import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { test } from 'node:test';
import type { ClientRequest, IncomingMessage } from 'node:http';
import type { CoverImageRequestOptions } from '../src/lib/cover-proxy';
import { CoverProxyError, fetchCoverImage, getCoverImageHosts, isPublicImageAddress, validateCoverImageUrl } from '../src/lib/cover-proxy';
import { NextRequest } from 'next/server';
import { GET } from '../src/app/api/cover-proxy/route';

const HOST = 'images.example.com';
const URL = `https://${HOST}/cover.png`;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const lookup = async () => [{ address: '93.184.216.34', family: 4 }];
const hasStatus = (status: number) => (error: unknown) => error instanceof CoverProxyError && error.status === status;

function fixture({ status = 200, type = 'image/png', chunks = [PNG], length, neverEnd = false, requestError = false }: {
  status?: number; type?: string; chunks?: Buffer[]; length?: string; neverEnd?: boolean; requestError?: boolean;
} = {}) {
  const calls: { url: globalThis.URL; options: CoverImageRequestOptions }[] = [];
  const request = (url: globalThis.URL, options: CoverImageRequestOptions, callback: (response: IncomingMessage) => void) => {
    calls.push({ url, options });
    const req = new EventEmitter() as ClientRequest;
    let destroyed = false;
    const abort = () => req.emit('error', new Error('aborted'));
    options.signal?.addEventListener('abort', abort, { once: true });
    req.destroy = () => { destroyed = true; options.signal?.removeEventListener('abort', abort); return req; };
    req.end = (() => {
      queueMicrotask(() => {
        if (requestError) { req.emit('error', new Error('sensitive internal transport error')); return; }
        const response = new PassThrough() as unknown as IncomingMessage;
        response.statusCode = status;
        response.headers = { 'content-type': type, ...(length ? { 'content-length': length } : {}) };
        callback(response);
        if (!destroyed) {
          for (const chunk of chunks) if (!response.destroyed) response.push(chunk);
          if (!neverEnd && !response.destroyed) response.push(null);
        }
      });
      return req;
    }) as ClientRequest['end'];
    return req;
  };
  return { calls, request };
}

test('supports the exact legacy and configured COS hosts without a provider wildcard', () => {
  const hosts = getCoverImageHosts({ COS_BUCKET: 'new-bucket-123', COS_REGION: 'ap-shanghai', COVER_PROXY_ALLOWED_HOSTS: 'IMAGES.EXAMPLE.COM., project.supabase.co' });
  assert.deepEqual(hosts, ['traedemo-1300167186.cos.ap-guangzhou.myqcloud.com', 'new-bucket-123.cos.ap-shanghai.myqcloud.com', HOST, 'project.supabase.co']);
  assert.throws(() => getCoverImageHosts({ COVER_PROXY_ALLOWED_HOSTS: '*.myqcloud.com' }), hasStatus(503));
  assert.throws(() => getCoverImageHosts({ COVER_PROXY_ALLOWED_HOSTS: '127.0.0.1' }), hasStatus(503));
});

for (const address of ['0.1.2.3', '10.0.0.1', '100.64.0.1', '100.127.255.255', '127.0.0.1', '169.254.169.254', '172.16.0.1', '172.31.255.255', '192.0.0.9', '192.0.2.1', '192.88.99.1', '192.168.0.1', '198.18.0.1', '198.51.100.1', '203.0.113.1', '224.0.0.1', '240.0.0.1', '255.255.255.255', '::', '::1', '::ffff:127.0.0.1', '64:ff9b::a00:1', '100:0:0:1::1', '2001::1', '2001:db8::1', '2002:a00:1::1', '3fff::1', '5f00::1', 'fc00::1', 'fe80::1', 'fe80::1%en0']) {
  test(`blocks non-public or transition destination ${address}`, () => assert.equal(isPublicImageAddress(address), false));
}
for (const address of ['93.184.216.34', '1.1.1.1', '100.63.255.255', '100.128.0.1', '172.15.255.255', '172.32.0.1', '2001:4860:4860::8888', '2606:4700:4700::1111', '3fff:1000::1']) {
  test(`allows global destination ${address}`, () => assert.equal(isPublicImageAddress(address), true));
}

test('normalizes a trusted hostname and its default HTTPS port', () => {
  assert.equal(validateCoverImageUrl('https://IMAGES.EXAMPLE.COM.:443/a.png', [HOST]).href, `https://${HOST}/a.png`);
});
for (const input of ['http://images.example.com/a.png', 'file:///a.png', 'https://images.example.com:8443/a.png', 'https://user:pass@images.example.com/a.png', 'https://images.example.com/a.png#fragment', 'https://images.example.com.evil.test/a.png', 'https://other.example.com/a.png', 'http://2130706433/a.png', 'https://[::1]/a.png']) {
  test(`rejects disallowed input ${input}`, () => assert.throws(() => validateCoverImageUrl(input, [HOST]), hasStatus(400)));
}

test('rejects an untrusted host before any DNS lookup or transport request', async () => {
  let dnsCalls = 0;
  const fake = fixture();
  await assert.rejects(fetchCoverImage('https://other.example.com/a.png', { hosts: [HOST], lookup: async () => { dnsCalls++; return lookup(); }, request: fake.request }), hasStatus(400));
  assert.equal(dnsCalls, 0); assert.equal(fake.calls.length, 0);
});

test('rejects a mixed public/private DNS answer before connecting', async () => {
  const fake = fixture();
  await assert.rejects(fetchCoverImage(URL, { hosts: [HOST], lookup: async () => [...await lookup(), { address: '127.0.0.1', family: 4 }], request: fake.request }), hasStatus(400));
  assert.equal(fake.calls.length, 0);
});

test('pins the checked address, retains the TLS hostname and returns the existing data URL', async () => {
  let dnsCalls = 0;
  const fake = fixture();
  const result = await fetchCoverImage(URL, { hosts: [HOST], lookup: async () => { dnsCalls++; return lookup(); }, request: fake.request });
  assert.equal(result, `data:image/png;base64,${PNG.toString('base64')}`);
  const { url, options } = fake.calls[0];
  assert.equal(url.hostname, HOST); assert.equal(options.agent, false); assert.equal(options.autoSelectFamily, false);
  assert.equal(options.rejectUnauthorized, true); assert.equal(options.servername, HOST);
  const pinnedLookup = options.lookup;
  assert.ok(pinnedLookup);
  await new Promise<void>(resolve => {
    pinnedLookup(HOST, { family: 4, hints: 0 }, (error, address, family) => {
      assert.equal(error, null); assert.equal(address, '93.184.216.34'); assert.equal(family, 4); resolve();
    });
  });
  assert.equal(dnsCalls, 1); assert.equal(fake.calls.length, 1);
  assert.equal(Object.keys(options.headers ?? {}).some(name => /cookie|authorization/i.test(name)), false);
});

test('does not follow an upstream redirect', async () => {
  const fake = fixture({ status: 302 });
  await assert.rejects(fetchCoverImage(URL, { hosts: [HOST], lookup, request: fake.request }), hasStatus(400));
  assert.equal(fake.calls.length, 1);
});
test('rejects HTML and SVG rather than exposing their body', async () => {
  for (const type of ['text/html', 'image/svg+xml']) {
    await assert.rejects(fetchCoverImage(URL, { hosts: [HOST], lookup, request: fixture({ type, chunks: [Buffer.from('<html>internal response</html>')] }).request }), hasStatus(415));
  }
});
test('rejects a body that only claims to be PNG', async () => {
  await assert.rejects(fetchCoverImage(URL, { hosts: [HOST], lookup, request: fixture({ chunks: [Buffer.from('<html>internal response</html>')] }).request }), hasStatus(415));
});
test('caps declared and streamed bodies, including responses without Content-Length', async () => {
  await assert.rejects(fetchCoverImage(URL, { hosts: [HOST], lookup, request: fixture({ length: '1000' }).request, maxBytes: 20 }), hasStatus(413));
  await assert.rejects(fetchCoverImage(URL, { hosts: [HOST], lookup, request: fixture({ chunks: [PNG, PNG] }).request, maxBytes: PNG.length + 1 }), hasStatus(413));
});
test('rejects empty image bodies', async () => {
  await assert.rejects(fetchCoverImage(URL, { hosts: [HOST], lookup, request: fixture({ chunks: [] }).request }), hasStatus(415));
});
const WEBP = Buffer.alloc(30);
WEBP.write('RIFF', 0); WEBP.write('WEBP', 8); WEBP.write('VP8X', 12);
for (const [type, body] of [
  ['image/jpeg', Buffer.from('ffd8ffc00011080001000103012200021101031101ffd9', 'hex')],
  ['image/gif', Buffer.from('47494638396101000100', 'hex')],
  ['image/webp', WEBP],
] as const) {
  test(`preserves supported ${type} data URL output`, async () => {
    const result = await fetchCoverImage(URL, { hosts: [HOST], lookup, request: fixture({ type, chunks: [body] }).request });
    assert.equal(result, `data:${type};base64,${body.toString('base64')}`);
  });
}
test('reuses the upload image dimension limits for remote images', async () => {
  const tooWide = Buffer.from(PNG);
  tooWide.writeUInt32BE(100000, 16);
  await assert.rejects(fetchCoverImage(URL, { hosts: [HOST], lookup, request: fixture({ chunks: [tooWide] }).request }), hasStatus(415));
});
test('the total deadline includes unresolved DNS', async () => {
  const fake = fixture();
  await assert.rejects(fetchCoverImage(URL, { hosts: [HOST], lookup: () => new Promise(() => {}), request: fake.request, timeoutMs: 20 }), hasStatus(504));
  assert.equal(fake.calls.length, 0);
});
test('the total deadline aborts an unfinished response', async () => {
  await assert.rejects(fetchCoverImage(URL, { hosts: [HOST], lookup, request: fixture({ neverEnd: true }).request, timeoutMs: 20 }), hasStatus(504));
});
test('transport failures return a generic message without internal details', async () => {
  await assert.rejects(fetchCoverImage(URL, { hosts: [HOST], lookup, request: fixture({ requestError: true }).request }), error => hasStatus(502)(error) && !String(error).includes('sensitive'));
});
test('the route rejects invalid sources without consuming the global read budget', async () => {
  for (let i = 0; i < 140; i++) {
    const request = new NextRequest('https://traedemos.com/api/cover-proxy?url=https%3A%2F%2Fnot-approved.test%2Fimage.png');
    const response = await GET(request);
    assert.equal(response.status, 400);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  }
  const missing = await GET(new NextRequest('https://traedemos.com/api/cover-proxy'));
  assert.equal(missing.status, 400);
});
