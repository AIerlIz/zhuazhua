import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { AppError, badRequest, unauthorized, forbidden, notFound, tooManyRequests } from './errors.js';
import { nowStr } from './time.js';
import { sha256 } from './auth.js';
import { get, run } from '../db/db.js';

// ============ Cookie ============
export function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of String(header).split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (!k) continue;
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

export function serializeCookie(name, value, opts = {}) {
  const { maxAge, path: cookiePath = '/', httpOnly = true, sameSite = 'Lax', secure = false } = opts;
  let s = `${name}=${encodeURIComponent(value)}; Path=${cookiePath}`;
  if (httpOnly) s += '; HttpOnly';
  if (sameSite) s += `; SameSite=${sameSite}`;
  if (secure) s += '; Secure';
  if (maxAge !== undefined) s += `; Max-Age=${Math.floor(maxAge)}`;
  return s;
}

// ============ 路由 ============
export class Router {
  constructor() {
    this.routes = [];
  }

  add(method, pattern, handler, opts = {}) {
    const segments = pattern.split('/').filter((s) => s !== '');
    const names = [];
    const regexParts = segments.map((seg) => {
      if (seg.startsWith(':')) {
        names.push(seg.slice(1));
        return '([^/]+)';
      }
      return seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    });
    const regex = new RegExp(`^/${regexParts.join('/')}/?$`);
    this.routes.push({ method, pattern, regex, names, handler, opts });
    return this;
  }

  get(p, h, o) {
    return this.add('GET', p, h, o);
  }
  post(p, h, o) {
    return this.add('POST', p, h, o);
  }
  put(p, h, o) {
    return this.add('PUT', p, h, o);
  }
  patch(p, h, o) {
    return this.add('PATCH', p, h, o);
  }
  delete(p, h, o) {
    return this.add('DELETE', p, h, o);
  }

  match(method, pathname) {
    const allowed = [];
    for (const route of this.routes) {
      const m = route.regex.exec(pathname);
      if (!m) continue;
      if (route.method === method) {
        const params = {};
        route.names.forEach((n, i) => {
          let v = m[i + 1];
          try {
            v = decodeURIComponent(v);
          } catch {
            /* keep raw */
          }
          params[n] = v;
        });
        return { route, params };
      }
      allowed.push(route.method);
    }
    return allowed.length ? { allowed } : null;
  }
}

// ============ 限流（内存，单进程） ============
const rateBuckets = new Map();
export function checkRate(key, max, windowMs) {
  const now = Date.now();
  let b = rateBuckets.get(key);
  if (!b || now > b.resetAt) {
    b = { count: 0, resetAt: now + windowMs };
    rateBuckets.set(key, b);
  }
  b.count += 1;
  if (rateBuckets.size > 5000) {
    for (const [k, v] of rateBuckets) {
      if (now > v.resetAt) rateBuckets.delete(k);
    }
  }
  if (b.count > max) throw tooManyRequests();
}
export function clearRate(key) {
  rateBuckets.delete(key);
}

// ============ 请求辅助 ============
export function clientIp(req, trustProxy) {
  if (trustProxy) {
    // 仅信任代理在右侧追加的地址（最右侧为直连代理观测到的客户端地址），避免客户端伪造 X-Forwarded-For 首个地址
    const xff = req.headers['x-forwarded-for'];
    if (xff) {
      const parts = String(xff)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (parts.length > 0) return parts[parts.length - 1];
    }
    const realIp = req.headers['x-real-ip'];
    if (realIp) return String(realIp).trim();
  }
  return (req.socket && req.socket.remoteAddress) || '';
}

export function isSecureReq(req, trustProxy) {
  if (req.socket && req.socket.encrypted) return true;
  if (trustProxy) {
    const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
    if (proto === 'https') return true;
  }
  return false;
}

export function cookieOpts(ctx, req, maxAgeSeconds) {
  return {
    maxAge: maxAgeSeconds,
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    secure: isSecureReq(req, ctx.trustProxy),
  };
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let done = false;
    req.on('data', (c) => {
      if (done) return;
      size += c.length;
      if (size > limit) {
        done = true;
        reject(new AppError(413, 'PAYLOAD_TOO_LARGE', '请求内容过大'));
        req.resume();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!done) resolve(Buffer.concat(chunks));
    });
    req.on('error', (e) => {
      if (!done) reject(e);
    });
  });
}

// ============ 会话解析 ============
function bearerToken(req) {
  const h = req.headers['authorization'];
  if (!h) return null;
  const m = /^Bearer\s+(.+)$/i.exec(String(h).trim());
  return m ? m[1].trim() : null;
}

export function lookupStaffSession(ctx, token) {
  if (!token) return null;
  const row = get(
    ctx,
    `SELECT s.token_hash, s.kind, s.expires_at, u.id, u.username, u.name, u.role, u.phone, u.commission_bp, u.is_groomer, u.active
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?`,
    sha256(token)
  );
  if (!row || !row.active) return null;
  if (row.expires_at <= ctx.now()) return null;
  return {
    id: row.id,
    username: row.username,
    name: row.name,
    role: row.role,
    phone: row.phone,
    commission_bp: row.commission_bp,
    is_groomer: row.is_groomer,
    kind: row.kind,
    tokenHash: row.token_hash,
  };
}

export function lookupCustomerSession(ctx, token) {
  if (!token) return null;
  const row = get(
    ctx,
    `SELECT s.token_hash, s.expires_at, c.id, c.name, c.phone, c.app_enabled, c.must_change_password
       FROM customer_sessions s JOIN customers c ON c.id = s.customer_id
      WHERE s.token_hash = ?`,
    sha256(token)
  );
  if (!row || !row.app_enabled) return null;
  if (row.expires_at <= ctx.now()) return null;
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    must_change_password: row.must_change_password,
    tokenHash: row.token_hash,
  };
}

// ---- 省流量（需求 17）：静态文本 Gzip（优先预压缩 .gz 文件，否则内存缓存压缩） ----
const GZIP_EXT = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.txt', '.map', '.webmanifest', '.wasm']);
const staticGzipCache = new Map();

function gzipForStatic(filePath, stat) {
  const ext = path.extname(filePath).toLowerCase();
  if (!GZIP_EXT.has(ext)) return null;
  const pre = `${filePath}.gz`;
  try {
    const pst = fs.statSync(pre);
    if (pst.mtimeMs >= stat.mtimeMs) return fs.readFileSync(pre);
  } catch {
    /* no precompressed file */

  }
  const key = `${filePath}:${stat.mtimeMs}:${stat.size}`;
  let bufOut = staticGzipCache.get(key);
  if (!bufOut) {
    if (stat.size > 8 * 1024 * 1024) return null;
    try {
      bufOut = zlib.gzipSync(fs.readFileSync(filePath), { level: 9 });
    } catch {
      return null;
    }
    if (staticGzipCache.size > 200) staticGzipCache.clear();
    staticGzipCache.set(key, bufOut);
  }
  return bufOut;
}

// ============ 静态文件 ============
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
};

function serveStatic(ctx, req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }
  if (pathname === '/') {
    res.writeHead(302, { Location: '/admin/' });
    res.end();
    return;
  }
  if (pathname === '/admin' || pathname === '/app') {
    res.writeHead(301, { Location: `${pathname}/` });
    res.end();
    return;
  }
  let prefix = null;
  if (pathname === '/admin/' || pathname.startsWith('/admin/')) prefix = '/admin/';
  else if (pathname === '/app/' || pathname.startsWith('/app/')) prefix = '/app/';
  else {
    if (pathname === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, time: nowStr() }));
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }

  const root = path.resolve(ctx.publicDir, prefix === '/admin/' ? 'admin' : 'app');
  const relRaw = pathname.slice(prefix.length);
  let rel;
  try {
    rel = decodeURIComponent(relRaw);
  } catch {
    rel = relRaw;
  }
  const target = path.resolve(root, rel || 'index.html');
  if (target !== root && !target.startsWith(root + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  let filePath = target;
  let stat = null;
  try {
    stat = fs.statSync(filePath);
    if (stat.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
      stat = fs.statSync(filePath);
    }
  } catch {
    stat = null;
  }

  if (!stat) {
    const lastSeg = rel.split('/').pop() || '';
    const looksLikeAsset = lastSeg.includes('.');
    if (looksLikeAsset) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    filePath = path.join(root, 'index.html');
    try {
      stat = fs.statSync(filePath);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<meta charset="utf-8"><p>前端尚未构建，请先执行构建并放入 public 目录。</p>');
      return;
    }
  }

  const ext = path.extname(filePath).toLowerCase();
  const base = path.basename(filePath);
  const headers = {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': stat.size,
    'X-Content-Type-Options': 'nosniff',
  };
  const relToRoot = path.relative(root, filePath).split(path.sep).join('/');
  if (relToRoot.startsWith('assets/') || relToRoot.includes('/assets/')) {
    headers['Cache-Control'] = 'public, max-age=31536000, immutable';
  } else if (/^(index\.html|sw\.js|registerSW\.js|manifest\.webmanifest|workbox-)/.test(base)) {
    headers['Cache-Control'] = 'no-cache';
  } else {
    headers['Cache-Control'] = 'public, max-age=3600';
  }
  headers['Vary'] = 'Accept-Encoding';
  const etag = `W/"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
  headers['ETag'] = etag;
  const inm = req.headers['if-none-match'];
  if (inm && String(inm).split(',').map((s) => s.trim()).includes(etag)) {
    res.writeHead(304, { ETag: etag, Vary: 'Accept-Encoding', 'Cache-Control': headers['Cache-Control'] });
    res.end();
    return;
  }
  const acceptGzip = /\bgzip\b/i.test(String(req.headers['accept-encoding'] || ''));
  const gz = acceptGzip ? gzipForStatic(filePath, stat) : null;
  if (gz) {
    headers['Content-Encoding'] = 'gzip';
    headers['Content-Length'] = gz.length;
  }
  res.writeHead(200, headers);
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  if (gz) {
    res.end(gz);
    return;
  }
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    try {
      res.destroy();
    } catch {
      /* ignore */
    }
  });
  stream.pipe(res);
}

// 省流量（需求 17）：稳定 GET 接口支持 ETag / 304
const ETAG_API_RE = /^\/api\/(pwa\/(store|services|member-plans|rewards|products|groomers|errand-staff|pricing-info)|services|products|payment-methods|rewards|room-types|cages|member-plans|special-hours|calendar)$/;

// ============ 主处理 ============
async function handleRequest(ctx, router, req, res) {
  const started = Date.now();
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');

  let url;
  try {
    url = new URL(req.url, 'http://localhost');
  } catch {
    res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: { code: 'BAD_REQUEST', message: '请求地址不合法' } }));
    return;
  }
  let pathname = url.pathname;

  const basePath = ctx.basePath || '';
  if (basePath && pathname.startsWith(basePath)) {
    pathname = pathname.slice(basePath.length) || '/';
  }

  const isApi = pathname === '/api' || pathname.startsWith('/api/');
  if (!isApi) {
    serveStatic(ctx, req, res, pathname);
    return;
  }

  const acceptGzipApi = /\bgzip\b/i.test(String(req.headers['accept-encoding'] || ''));
  const sendJson = (status, data, extraHeaders = null) => {
    const text = JSON.stringify(data);
    let body = Buffer.from(text, 'utf8');
    const headers = {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      Vary: 'Accept-Encoding',
    };
    if (extraHeaders) Object.assign(headers, extraHeaders);
    if (acceptGzipApi && body.length >= 512) {
      body = zlib.gzipSync(body, { level: 6 });
      headers['Content-Encoding'] = 'gzip';
    }
    headers['Content-Length'] = body.length;
    res.writeHead(status, headers);
    if (req.method === 'HEAD') res.end();
    else res.end(body);
  };

  try {
    const matched = router.match(req.method, pathname);
    if (!matched) {
      throw notFound('接口不存在');
    }
    if (matched.allowed) {
      res.setHeader('Allow', [...new Set([...matched.allowed, 'GET'].filter((m) => matched.allowed.includes(m)))].join(', '));
      throw new AppError(405, 'METHOD_NOT_ALLOWED', '请求方法不支持');
    }

    const { route, params } = matched;
    const opts = route.opts || {};
    const auth = opts.auth || 'staff';

    req.ctx = ctx;
    req.params = params;
    req.query = {};
    for (const [k, v] of url.searchParams) req.query[k] = v;
    req.queryAll = (k) => url.searchParams.getAll(k);
    req.cookies = parseCookies(req.headers.cookie);
    req.ip = clientIp(req, ctx.trustProxy);
    req.secure = isSecureReq(req, ctx.trustProxy);
    req.setCookies = [];
    req.addCookie = (name, value, opts = {}) => {
      req.setCookies.push(serializeCookie(name, value, opts));
    };
    req.clearCookie = (name) => {
      req.setCookies.push(serializeCookie(name, '', { maxAge: 0, path: '/' }));
    };

    if (!opts.allowBeforeSetup && !ctx.isSetupComplete()) {
      throw new AppError(409, 'SETUP_REQUIRED', '系统尚未初始化，请先完成首次设置');
    }

    if (auth === 'staff') {
      const bearer = bearerToken(req);
      const token = bearer || req.cookies.ps_staff;
      req.staff = lookupStaffSession(ctx, token);
      if (!req.staff) throw unauthorized('请先登录');
      if (opts.roles && !opts.roles.includes(req.staff.role)) throw forbidden();
      run(ctx, 'UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?', ctx.now(), req.staff.tokenHash);
    } else if (auth === 'customer') {
      req.customer = lookupCustomerSession(ctx, req.cookies.ps_customer);
      if (!req.customer) throw unauthorized('请先登录');
      run(ctx, 'UPDATE customer_sessions SET last_seen_at = ? WHERE token_hash = ?', ctx.now(), req.customer.tokenHash);
    } else if (auth !== 'public') {
      throw forbidden();
    }

    // 请求体
    req.body = {};
    if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH' || req.method === 'DELETE') {
      const limit = opts.bodyLimit || 2 * 1024 * 1024;
      const raw = await readBody(req, limit);
      if (raw.length > 0) {
        const ct = String(req.headers['content-type'] || '').toLowerCase();
        if (ct.includes('json') || (raw[0] === 0x7b || raw[0] === 0x5b)) {
          try {
            req.body = JSON.parse(raw.toString('utf8'));
          } catch {
            throw badRequest('请求内容不是合法的 JSON');
          }
        } else if (ct.includes('multipart/') || ct.includes('application/octet-stream') || ct.includes('image/')) {
          req.rawBody = raw;
          req.body = {};
        } else {
          try {
            req.body = JSON.parse(raw.toString('utf8'));
          } catch {
            req.rawBody = raw;
            req.body = {};
          }
        }
      }
    }

    const result = await route.handler(ctx, req);
    if (res.writableEnded) return;
    if (req.setCookies.length > 0) res.setHeader('Set-Cookie', req.setCookies);
    if (result && result.__raw) {
      const r = result.__raw;
      res.writeHead(r.status || 200, r.headers || {});
      if (r.stream) {
        r.stream.on('error', () => {
          try {
            res.destroy();
          } catch {
            /* ignore */
          }
        });
        r.stream.pipe(res);
        return;
      }
      if (req.method === 'HEAD' || r.body === undefined || r.body === null) {
        res.end();
        return;
      }
      res.end(r.body);
      return;
    }
    if (req.method === 'GET' && result !== undefined && ETAG_API_RE.test(pathname)) {
      const text = JSON.stringify(result);
      const etag = `W/"${crypto.createHash('sha1').update(text).digest('base64url').slice(0, 20)}"`;
      const cacheHeaders = { ETag: etag, 'Cache-Control': 'private, max-age=0, must-revalidate', Vary: 'Accept-Encoding' };
      const inm = req.headers['if-none-match'];
      if (inm && String(inm).split(',').map((s) => s.trim()).includes(etag)) {
        res.writeHead(304, cacheHeaders);
        res.end();
        return;
      }
      sendJson(200, result, cacheHeaders);
      return;
    }
    sendJson(200, result === undefined ? { ok: true } : result);
  } catch (err) {
    if (res.writableEnded) return;
    if (err instanceof AppError) {
      sendJson(err.status, { error: { code: err.code, message: err.message, details: err.details } });
    } else {
      console.error(`[${nowStr()}] 未处理异常 ${req.method} ${pathname}:`, err);
      sendJson(500, { error: { code: 'INTERNAL_ERROR', message: '服务器内部错误，请稍后重试' } });
    }
  } finally {
    if (!ctx.quiet && pathname !== '/api/healthz') {
      const ms = Date.now() - started;
      const who = req.staff ? `staff:${req.staff.username}` : req.customer ? `cust:${req.customer.phone}` : '-';
      console.log(`[${nowStr()}] ${req.method} ${pathname} ${res.statusCode} ${ms}ms ${who}`);
    }
  }
}

export function createHttpServer(ctx, router) {
  const server = http.createServer((req, res) => {
    handleRequest(ctx, router, req, res).catch((err) => {
      console.error('请求处理失败:', err);
      try {
        if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: { code: 'INTERNAL_ERROR', message: '服务器内部错误' } }));
      } catch {
        /* ignore */
      }
    });
  });
  server.requestTimeout = 120000;
  server.headersTimeout = 30000;
  return server;
}

// 下载响应辅助（CSV / 备份文件等）
export function fileResponse(buffer, contentType, filename) {
  const safeName = encodeURIComponent(filename).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  return {
    __raw: {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Length': buffer.length,
        'Content-Disposition': `attachment; filename*=UTF-8''${safeName}`,
        'Cache-Control': 'no-store',
      },
      body: buffer,
    },
  };
}

export function binaryResponse(buffer, contentType, extraHeaders = {}) {
  return {
    __raw: {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Length': buffer.length,
        'Cache-Control': 'private, max-age=3600',
        ...extraHeaders,
      },
      body: buffer,
    },
  };
}

// 视频/大文件响应：支持 HTTP Range 分段请求（iOS Safari 播放必需），返回 206 Partial Content
export function rangeFileResponse(req, absPath, contentType, extraHeaders = {}) {
  let stat;
  try {
    stat = fs.statSync(absPath);
  } catch {
    throw notFound('媒体文件不存在');
  }
  const size = stat.size;
  const baseHeaders = {
    'Content-Type': contentType,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  };
  const range = req.headers && req.headers.range;
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
    if (m && (m[1] !== '' || m[2] !== '')) {
      let start;
      let end;
      if (m[1] === '') {
        const suffix = Number(m[2]);
        start = Math.max(0, size - suffix);
        end = size - 1;
      } else {
        start = Number(m[1]);
        end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
      }
      if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) {
        return {
          __raw: {
            status: 416,
            headers: { ...baseHeaders, 'Content-Range': `bytes */${size}`, 'Content-Length': 0 },
            body: Buffer.alloc(0),
          },
        };
      }
      const len = end - start + 1;
      return {
        __raw: {
          status: 206,
          headers: { ...baseHeaders, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': len },
          stream: req.method === 'HEAD' ? null : fs.createReadStream(absPath, { start, end }),
        },
      };
    }
  }
  return {
    __raw: {
      status: 200,
      headers: { ...baseHeaders, 'Content-Length': size },
      stream: req.method === 'HEAD' ? null : fs.createReadStream(absPath),
    },
  };
}
