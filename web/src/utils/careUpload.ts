export const CARE_MEDIA_MAX_BYTES = 200 * 1024 * 1024;

export function totalMediaBytes(photos: File[], videos: File[]): number {
  let n = 0;
  for (const f of photos) n += f.size;
  for (const f of videos) n += f.size;
  return n;
}

// 单次上传（一条记录全部照片+视频）整体不超过 200MB，统一用 multipart/form-data 提交
export function buildCareFormData(meta: Record<string, any>, photos: File[], videos: File[]): FormData {
  const fd = new FormData();
  fd.append('meta', JSON.stringify(meta));
  for (const f of photos) fd.append('photos', f, f.name);
  for (const f of videos) fd.append('videos', f, f.name);
  return fd;
}

export function fileSizeLabel(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)}KB`;
  return `${bytes}B`;
}
