import crypto from 'node:crypto';

// Cloudflare R2（S3 兼容）最小实现：AWS SigV4 签名，零依赖，仅支持需要的操作。

function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmac(key, data) {
  return crypto.createHmac('sha256', key).update(data).digest();
}

function uriEncode(str) {
  return encodeURIComponent(str).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
}

function encodeKeyPath(key) {
  return String(key)
    .split('/')
    .map((seg) => uriEncode(seg))
    .join('/');
}

function formatAmzDate(date) {
  const iso = date.toISOString(); // 2026-12-18T08:00:00.000Z
  const amz = iso.replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  return { amzDate: amz, dateStamp: amz.slice(0, 8) };
}

export function buildR2Url(cfg, key, query) {
  let url = `https://${cfg.account_id}.r2.cloudflarestorage.com`;
  if (key === undefined || key === null) {
    url += `/${encodeKeyPath(cfg.bucket)}`;
  } else if (key === '') {
    url += `/${encodeKeyPath(cfg.bucket)}/`;
  } else {
    url += `/${encodeKeyPath(cfg.bucket)}/${encodeKeyPath(key)}`;
  }
  if (query && Object.keys(query).length) {
    const qs = Object.keys(query)
      .sort()
      .map((k) => `${uriEncode(k)}=${uriEncode(String(query[k]))}`)
      .join('&');
    url += `?${qs}`;
  }
  return url;
}

export function signR2Request({ method, url, body = Buffer.alloc(0), headers = {}, accessKeyId, secretAccessKey, now = new Date(), region = 'auto', service = 's3' }) {
  const u = new URL(url);
  const payloadHash = sha256Hex(body);
  const { amzDate, dateStamp } = formatAmzDate(now);

  const allHeaders = { ...headers, host: u.host, 'x-amz-content-sha256': payloadHash, 'x-amz-date': amzDate };
  const lower = {};
  for (const [k, v] of Object.entries(allHeaders)) lower[k.toLowerCase()] = String(v).trim().replace(/\s+/g, ' ');
  const signedHeaderNames = Object.keys(lower).sort();
  const canonicalHeaders = signedHeaderNames.map((k) => `${k}:${lower[k]}\n`).join('');
  const signedHeaders = signedHeaderNames.join(';');

  const canonicalUri = u.pathname || '/';
  let canonicalQuery = '';
  if (u.search) {
    const pairs = [];
    for (const [k, v] of new URLSearchParams(u.search)) pairs.push([uriEncode(k), uriEncode(v)]);
    pairs.sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0) : a[0] < b[0] ? -1 : 1));
    canonicalQuery = pairs.map(([k, v]) => `${k}=${v}`).join('&');
  }

  const canonicalRequest = [method.toUpperCase(), canonicalUri, canonicalQuery, canonicalHeaders, signedHeaders, payloadHash].join('\n');
  const scope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonicalRequest)].join('\n');

  let kDate = hmac('AWS4' + secretAccessKey, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  const outHeaders = {
    ...headers,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
    Authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
  return outHeaders;
}

export function isR2Configured(cfg) {
  return Boolean(cfg && cfg.account_id && cfg.bucket && cfg.access_key_id && cfg.secret_access_key);
}

export async function r2Request(cfg, { method, key, query, body, headers = {}, timeoutMs = 30000 }) {
  if (!isR2Configured(cfg)) throw new Error('R2 尚未配置');
  let buf = body || Buffer.alloc(0);
  if (typeof buf === 'string') buf = Buffer.from(buf);
  const url = buildR2Url(cfg, key, query);
  const signed = signR2Request({
    method,
    url,
    body: buf,
    headers,
    accessKeyId: cfg.access_key_id,
    secretAccessKey: cfg.secret_access_key,
  });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method,
      headers: signed,
      body: method === 'GET' || method === 'HEAD' ? undefined : buf,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function r2HeadBucket(cfg) {
  const resp = await r2Request(cfg, { method: 'HEAD', key: null });
  if (!resp.ok && resp.status !== 200) {
    const text = await resp.text().catch(() => '');
    const err = new Error(`R2 连接失败（HTTP ${resp.status}）${text ? `: ${text.slice(0, 200)}` : ''}`);
    err.status = resp.status;
    throw err;
  }
  return true;
}

export async function r2PutObject(cfg, key, body, contentType = 'application/octet-stream') {
  const resp = await r2Request(cfg, {
    method: 'PUT',
    key,
    body,
    headers: { 'content-type': contentType },
  });
  if (!resp.ok) {
    const text = await resp.text().catch(() => '');
    throw new Error(`R2 上传失败（HTTP ${resp.status}）${text ? `: ${text.slice(0, 200)}` : ''}`);
  }
  return true;
}
