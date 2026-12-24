import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

dns.setDefaultResultOrder('ipv4first');
if (typeof net.setDefaultAutoSelectFamily === 'function') {
  net.setDefaultAutoSelectFamily(false);
}

function headerObject(headers) {
  if (!headers) return {};
  if (typeof headers.forEach === 'function') {
    const out = {};
    headers.forEach((value, key) => {
      out[key] = value;
    });
    return out;
  }
  return { ...headers };
}

function requestBody(body) {
  if (body == null) return null;
  if (typeof body === 'string' || Buffer.isBuffer(body) || body instanceof Uint8Array) return body;
  if (body instanceof ArrayBuffer) return Buffer.from(body);
  return String(body);
}

export function ipv4Fetch(input, init = {}) {
  const url = typeof input === 'string' || input instanceof URL ? new URL(input) : new URL(input.url);
  const method = String(init.method || (typeof input === 'object' && input.method) || 'GET').toUpperCase();
  const headers = headerObject(init.headers || (typeof input === 'object' ? input.headers : undefined));
  const body = requestBody(init.body);
  const lib = url.protocol === 'http:' ? http : https;
  return new Promise((resolve, reject) => {
    const req = lib.request({
      protocol: url.protocol,
      hostname: url.hostname,
      port: url.port || (url.protocol === 'http:' ? 80 : 443),
      path: `${url.pathname}${url.search}`,
      method,
      headers,
      family: 4,
      timeout: 12000,
    }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const payload = Buffer.concat(chunks);
        const responseHeaders = new Headers();
        for (const [key, value] of Object.entries(res.headers)) {
          if (Array.isArray(value)) value.forEach((item) => responseHeaders.append(key, item));
          else if (value != null) responseHeaders.set(key, String(value));
        }
        resolve(new Response(payload, {
          status: res.statusCode || 0,
          statusText: res.statusMessage || '',
          headers: responseHeaders,
        }));
      });
    });
    const fail = (error) => {
      req.destroy();
      reject(error);
    };
    req.on('error', reject);
    req.on('timeout', () => fail(Object.assign(new Error('timeout'), { code: 'timeout', name: 'TimeoutError' })));
    if (init.signal) {
      if (init.signal.aborted) {
        fail(init.signal.reason || Object.assign(new Error('aborted'), { name: 'AbortError' }));
        return;
      }
      init.signal.addEventListener('abort', () => {
        fail(init.signal.reason || Object.assign(new Error('aborted'), { name: 'AbortError' }));
      }, { once: true });
    }
    if (body) req.write(body);
    req.end();
  });
}

if (!globalThis.__unicaIpv4Fetch) {
  globalThis.__unicaNativeFetch = globalThis.fetch.bind(globalThis);
  globalThis.fetch = ipv4Fetch;
  globalThis.__unicaIpv4Fetch = true;
}
