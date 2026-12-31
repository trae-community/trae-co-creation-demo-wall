import { lookup as dnsLookup } from 'node:dns/promises';
import type { LookupAddress } from 'node:dns';
import { type ClientRequest, type IncomingMessage } from 'node:http';
import { request as httpsRequest, type RequestOptions } from 'node:https';
import { isIP } from 'node:net';
import { UPLOAD_IMAGE_MIME, validateUploadImage } from './upload-image';

const LEGACY_COS_HOST = 'traedemo-1300167186.cos.ap-guangzhou.myqcloud.com';
const MAX_BYTES = 5 * 1024 * 1024;
const TIMEOUT_MS = 8000;
const IMAGE_TYPES = new Set<string>(Object.values(UPLOAD_IMAGE_MIME));

export class CoverProxyError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

export function getCoverImageHosts(env: Record<string, string | undefined> = process.env): string[] {
  const hosts = [LEGACY_COS_HOST];
  if (env.COS_BUCKET && env.COS_REGION) {
    hosts.push(`${env.COS_BUCKET}.cos.${env.COS_REGION}.myqcloud.com`);
  }
  hosts.push(...(env.COVER_PROXY_ALLOWED_HOSTS || '').split(',').map(host => host.trim()).filter(Boolean));
  return [...new Set(hosts.map(host => {
    const normalized = host.toLowerCase().replace(/\.$/, '');
    if (!/^[a-z0-9]+(?:[a-z0-9.-]*[a-z0-9])?$/.test(normalized) || isIP(normalized)) {
      throw new CoverProxyError(503, 'Image source configuration is invalid');
    }
    return normalized;
  }))];
}

export function isPublicImageAddress(address: string): boolean {
  if (isIP(address) === 4) {
    const [a, b, c] = address.split('.').map(Number);
    return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
      (a === 192 && b === 0 && (c === 0 || c === 2)) ||
      (a === 192 && b === 88 && c === 99) ||
      (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
      (a === 203 && b === 0 && c === 113));
  }
  if (isIP(address) !== 6 || address.includes('%')) return false;
  const [first, second = '0'] = address.toLowerCase().split(':');
  const a = parseInt(first, 16);
  const b = parseInt(second || '0', 16);
  // Only global unicast; exclude transition, IETF special-use and documentation ranges.
  return a >= 0x2000 && a <= 0x3fff && a !== 0x2002 &&
    !(a === 0x2001 && (b <= 0x1ff || b === 0xdb8)) &&
    !(a === 0x3fff && b < 0x1000);
}

export function validateCoverImageUrl(input: string, hosts: readonly string[]): URL {
  let url: URL;
  try { url = new URL(input); } catch { throw new CoverProxyError(400, 'Invalid image URL'); }
  const hostname = url.hostname.toLowerCase().replace(/\.$/, '');
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash ||
      isIP(hostname) || !hosts.includes(hostname)) {
    throw new CoverProxyError(400, 'Image URL is not allowed');
  }
  url.hostname = hostname;
  return url;
}

export type CoverImageRequestOptions = RequestOptions & { autoSelectFamily?: boolean };
type ImageRequest = (url: URL, options: CoverImageRequestOptions, callback: (response: IncomingMessage) => void) => ClientRequest;
type ImageLookup = (hostname: string) => Promise<LookupAddress[]>;
export interface CoverImageOptions {
  hosts: readonly string[];
  lookup?: ImageLookup;
  request?: ImageRequest;
  maxBytes?: number;
  timeoutMs?: number;
}

async function lookupBeforeDeadline(lookup: ImageLookup, hostname: string, signal: AbortSignal): Promise<LookupAddress[]> {
  let onAbort: (() => void) | undefined;
  try {
    return await Promise.race([
      lookup(hostname),
      new Promise<never>((_, reject) => {
        onAbort = () => reject(new CoverProxyError(504, 'Image request timed out'));
        signal.addEventListener('abort', onAbort, { once: true });
        if (signal.aborted) onAbort();
      }),
    ]);
  } finally {
    if (onAbort) signal.removeEventListener('abort', onAbort);
  }
}

export async function fetchCoverImage(input: string, options: CoverImageOptions): Promise<string> {
  const url = validateCoverImageUrl(input, options.hosts);
  const maxBytes = options.maxBytes ?? MAX_BYTES;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? TIMEOUT_MS);
  try {
    const addresses = await lookupBeforeDeadline(
      options.lookup ?? (hostname => dnsLookup(hostname, { all: true, verbatim: true })),
      url.hostname, controller.signal,
    );
    if (!addresses.length || addresses.some(item => !isPublicImageAddress(item.address))) {
      throw new CoverProxyError(400, 'Image destination is not allowed');
    }
    controller.signal.throwIfAborted();
    const destination = addresses.find(item => item.family === 4) ?? addresses[0];
    const request: ImageRequest = options.request ?? ((target, requestOptions, callback) => httpsRequest(target, requestOptions, callback));
    return await new Promise<string>((resolve, reject) => {
      const fail = (error: CoverProxyError) => { reject(error); req.destroy(); };
      const req = request(url, {
        agent: false,
        family: destination.family,
        autoSelectFamily: false,
        rejectUnauthorized: true,
        servername: url.hostname,
        signal: controller.signal,
        // Pin the checked address while preserving hostname-based TLS verification.
        lookup: (_hostname, _opts, callback) => callback(null, destination.address, destination.family),
        headers: { 'User-Agent': 'TraeDemoWall/1.0', Accept: [...IMAGE_TYPES].join(', '), 'Accept-Encoding': 'identity' },
      }, response => {
        const status = response.statusCode ?? 502;
        if (status !== 200) {
          response.destroy();
          fail(new CoverProxyError(status >= 300 && status < 400 ? 400 : 502, 'Image response is not allowed'));
          return;
        }
        const type = String(response.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
        if (!IMAGE_TYPES.has(type)) {
          response.destroy(); fail(new CoverProxyError(415, 'Unsupported image content')); return;
        }
        const declaredLength = response.headers['content-length'];
        if (declaredLength && (!/^\d+$/.test(declaredLength) || Number(declaredLength) > maxBytes)) {
          response.destroy(); fail(new CoverProxyError(413, 'Image is too large')); return;
        }
        const chunks: Buffer[] = [];
        let length = 0;
        response.on('data', chunk => {
          const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          length += bytes.length;
          if (length > maxBytes) { response.destroy(); fail(new CoverProxyError(413, 'Image is too large')); return; }
          chunks.push(bytes);
        });
        response.on('end', () => {
          const bytes = Buffer.concat(chunks);
          const validation = validateUploadImage(bytes, {
            maxBytes, allowedMime: Object.values(UPLOAD_IMAGE_MIME), declaredMime: type,
          });
          if (!validation.ok) { fail(new CoverProxyError(415, 'Unsupported image content')); return; }
          resolve(`data:${type};base64,${bytes.toString('base64')}`);
        });
        const responseFailure = () => fail(new CoverProxyError(controller.signal.aborted ? 504 : 502,
          controller.signal.aborted ? 'Image request timed out' : 'Failed to fetch image'));
        response.on('error', responseFailure);
        response.on('aborted', responseFailure);
      });
      req.on('error', () => reject(new CoverProxyError(controller.signal.aborted ? 504 : 502,
        controller.signal.aborted ? 'Image request timed out' : 'Failed to fetch image')));
      req.end();
    });
  } catch (error) {
    if (error instanceof CoverProxyError) throw error;
    throw new CoverProxyError(controller.signal.aborted ? 504 : 502,
      controller.signal.aborted ? 'Image request timed out' : 'Failed to fetch image');
  } finally {
    clearTimeout(timer);
  }
}
