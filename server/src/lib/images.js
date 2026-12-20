import fs from 'node:fs';
import path from 'node:path';
import { randomToken } from './auth.js';
import { validationError, notFound } from './errors.js';

const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
export const MAX_MEDIA_TOTAL_BYTES = 200 * 1024 * 1024;

function detectImage(buf) {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return { ext: 'png', mime: 'image/png' };
  if (buf.length >= 6 && /^GIF8[79]a/.test(buf.slice(0, 6).toString('latin1'))) return { ext: 'gif', mime: 'image/gif' };
  if (buf.length >= 12 && buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP') {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

// 支持手机常见浏览器可播放视频：MP4 / MOV（ISO BMFF ftyp）、WebM（EBML），服务器不转码
function detectVideo(buf) {
  if (buf.length >= 12 && buf.slice(4, 8).toString('latin1') === 'ftyp') {
    const brand = buf.slice(8, 12).toString('latin1');
    if (brand === 'qt  ') return { ext: 'mov', mime: 'video/quicktime' };
    return { ext: 'mp4', mime: 'video/mp4' };
  }
  if (buf.length >= 4 && buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return { ext: 'webm', mime: 'video/webm' };
  }
  return null;
}

const MIME_BY_EXT = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
};

export function mediaMimeByPath(relPath) {
  return MIME_BY_EXT[path.extname(String(relPath || '')).toLowerCase()] || 'application/octet-stream';
}

function photosRoot(ctx) {
  return path.resolve(ctx.dataDir, 'photos');
}

// 接受 base64 DataURL，落盘后返回相对路径（如 care/ab12cd34.jpg）
export function saveImageDataUrl(ctx, dataUrl, subdir, maxBytes = MAX_IMAGE_BYTES) {
  if (typeof dataUrl !== 'string') throw validationError('图片数据格式不正确');
  const m = /^data:image\/[a-zA-Z0-9.+-]+;base64,(.+)$/s.exec(dataUrl.trim());
  if (!m) throw validationError('仅支持 JPG / PNG / GIF / WebP 图片');
  let buf;
  try {
    buf = Buffer.from(m[1], 'base64');
  } catch {
    throw validationError('图片数据解析失败');
  }
  return saveImageBuffer(ctx, buf, subdir, maxBytes);
}

export function saveImageBuffer(ctx, buf, subdir, maxBytes = MAX_IMAGE_BYTES) {
  if (!buf || buf.length === 0) throw validationError('图片内容为空');
  if (buf.length > maxBytes) throw validationError(`单张图片不能超过 ${Math.round(maxBytes / 1024 / 1024)}MB`);
  const info = detectImage(buf);
  if (!info) throw validationError('图片格式不支持（仅支持 JPG / PNG / GIF / WebP）');
  const safeSub = String(subdir || 'misc').replace(/[^a-z0-9_-]/gi, '');
  const dir = path.join(photosRoot(ctx), safeSub);
  fs.mkdirSync(dir, { recursive: true });
  const name = `${randomToken(12)}.${info.ext}`;
  fs.writeFileSync(path.join(dir, name), buf);
  return `${safeSub}/${name}`;
}

export function resolvePhotoPath(ctx, relPath) {
  const root = photosRoot(ctx);
  const abs = path.resolve(root, String(relPath || ''));
  if (abs !== root && !abs.startsWith(root + path.sep)) throw notFound('图片不存在');
  return abs;
}

export function readPhoto(ctx, relPath) {
  const abs = resolvePhotoPath(ctx, relPath);
  if (!fs.existsSync(abs)) throw notFound('图片不存在');
  const ext = path.extname(abs).toLowerCase();
  return { buffer: fs.readFileSync(abs), mime: MIME_BY_EXT[ext] || 'application/octet-stream' };
}

export function readMediaFile(ctx, relPath) {
  const abs = resolvePhotoPath(ctx, relPath);
  if (!fs.existsSync(abs)) throw notFound('媒体文件不存在');
  return { abs, mime: mediaMimeByPath(relPath), size: fs.statSync(abs).size };
}

export function saveVideoDataUrl(ctx, dataUrl, subdir = 'care') {
  if (typeof dataUrl !== 'string') throw validationError('视频数据格式不正确');
  const m = /^data:video\/[a-zA-Z0-9.+-]+;base64,(.+)$/s.exec(dataUrl.trim());
  if (!m) throw validationError('仅支持 MP4 / MOV / WebM 视频');
  let buf;
  try {
    buf = Buffer.from(m[1], 'base64');
  } catch {
    throw validationError('视频数据解析失败');
  }
  return saveVideoBuffer(ctx, buf, subdir);
}

export function saveVideoBuffer(ctx, buf, subdir) {
  if (!buf || buf.length === 0) throw validationError('视频内容为空');
  const info = detectVideo(buf);
  if (!info) throw validationError('视频格式不支持（仅支持 MP4 / MOV / WebM，建议在员工 App 上传前自动压缩）');
  const safeSub = String(subdir || 'care').replace(/[^a-z0-9_-]/gi, '');
  const dir = path.join(photosRoot(ctx), safeSub);
  fs.mkdirSync(dir, { recursive: true });
  const name = `${randomToken(12)}.${info.ext}`;
  fs.writeFileSync(path.join(dir, name), buf);
  return { rel: `${safeSub}/${name}`, mime: info.mime, size_bytes: buf.length };
}

export function deletePhotoFile(ctx, relPath) {
  try {
    const abs = resolvePhotoPath(ctx, relPath);
    if (fs.existsSync(abs)) fs.unlinkSync(abs);
  } catch {
    /* ignore */
  }
}
