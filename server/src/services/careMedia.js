import { parseMultipartBuffer } from '../lib/upload.js';
import { validationError } from '../lib/errors.js';
import { MAX_MEDIA_TOTAL_BYTES, saveImageBuffer, saveVideoBuffer, deletePhotoFile } from '../lib/images.js';

export const MAX_CARE_PHOTOS = 6;

// 统一读取护理/洗护记录提交内容：支持 JSON（photos/videos 为 base64 dataURL）与 multipart/form-data（meta + 文件字段）
export function readCareInput(req) {
  const ct = String(req.headers['content-type'] || '').toLowerCase();
  if (ct.includes('multipart/form-data')) {
    const raw = req.rawBody;
    if (!raw || raw.length === 0) throw validationError('请求内容为空');
    const { fields, files } = parseMultipartBuffer(raw, ct);
    let meta = {};
    if (fields.meta) {
      try {
        meta = JSON.parse(fields.meta);
      } catch {
        throw validationError('表单数据格式不正确');
      }
      if (!meta || typeof meta !== 'object' || Array.isArray(meta)) throw validationError('表单数据格式不正确');
    }
    for (const [k, v] of Object.entries(fields)) {
      if (k !== 'meta' && meta[k] === undefined) meta[k] = v;
    }
    const photoBuffers = [];
    const videoBuffers = [];
    let total = 0;
    for (const f of files) {
      total += f.data.length;
      if (total > MAX_MEDIA_TOTAL_BYTES) throw validationError('单条记录本次上传的图片和视频总大小不能超过 200MB');
      const field = f.field || '';
      if (field.startsWith('video')) videoBuffers.push(f.data);
      else photoBuffers.push(f.data);
    }
    return { data: meta, photoBuffers, videoBuffers, jsonPhotos: [], jsonVideos: [] };
  }
  const data = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  return {
    data,
    photoBuffers: [],
    videoBuffers: [],
    jsonPhotos: Array.isArray(data.photos) ? data.photos : [],
    jsonVideos: Array.isArray(data.videos) ? data.videos : [],
  };
}

function decodeDataUrl(dataUrl, kind) {
  if (typeof dataUrl !== 'string') throw validationError(kind === 'image' ? '图片数据格式不正确' : '视频数据格式不正确');
  const re = kind === 'image' ? /^data:image\/[a-zA-Z0-9.+-]+;base64,(.+)$/s : /^data:video\/[a-zA-Z0-9.+-]+;base64,(.+)$/s;
  const m = re.exec(dataUrl.trim());
  if (!m) throw validationError(kind === 'image' ? '仅支持 JPG / PNG / GIF / WebP 图片' : '仅支持 MP4 / MOV / WebM 视频');
  try {
    return Buffer.from(m[1], 'base64');
  } catch {
    throw validationError(kind === 'image' ? '图片数据解析失败' : '视频数据解析失败');
  }
}

// 校验并把本次提交的照片/视频落盘；返回已保存路径与失败清理函数
export function saveCareMedia(ctx, input, subdir, existingPhotoCount = 0) {
  const savedPhotos = [];
  const savedVideos = [];
  const cleanup = () => {
    for (const rel of savedPhotos) deletePhotoFile(ctx, rel);
    for (const v of savedVideos) deletePhotoFile(ctx, v.rel);
  };
  try {
    let total = 0;
    for (const b of input.photoBuffers) total += b.length;
    for (const b of input.videoBuffers) total += b.length;
    const jsonPhotos = input.jsonPhotos.map((d) => decodeDataUrl(d, 'image'));
    const jsonVideos = input.jsonVideos.map((d) => decodeDataUrl(d, 'video'));
    for (const b of jsonPhotos) total += b.length;
    for (const b of jsonVideos) total += b.length;
    if (total > MAX_MEDIA_TOTAL_BYTES) throw validationError('单条记录本次上传的图片和视频总大小不能超过 200MB');
    if (existingPhotoCount + input.photoBuffers.length + jsonPhotos.length > MAX_CARE_PHOTOS) {
      throw validationError(`每条记录最多上传 ${MAX_CARE_PHOTOS} 张照片`);
    }
    for (const b of input.photoBuffers) savedPhotos.push(saveImageBuffer(ctx, b, subdir));
    for (const b of jsonPhotos) savedPhotos.push(saveImageBuffer(ctx, b, subdir));
    for (const b of input.videoBuffers) savedVideos.push(saveVideoBuffer(ctx, b, subdir));
    for (const b of jsonVideos) savedVideos.push(saveVideoBuffer(ctx, b, subdir));
    return { savedPhotos, savedVideos, cleanup };
  } catch (err) {
    cleanup();
    throw err;
  }
}

export function discardCareMedia(ctx, media) {
  if (!media) return;
  if (typeof media.cleanup === 'function') {
    media.cleanup();
    return;
  }
  for (const rel of media.savedPhotos || []) deletePhotoFile(ctx, rel);
  for (const v of media.savedVideos || []) deletePhotoFile(ctx, v.rel || v);
}
