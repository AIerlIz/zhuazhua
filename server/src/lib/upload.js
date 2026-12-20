import { validationError } from './errors.js';

// 解析 multipart/form-data（Buffer 已在请求体读取阶段收齐，整体上限由路由 bodyLimit 控制）
export function parseMultipartBuffer(raw, contentType) {
  const m = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(String(contentType || ''));
  if (!m) throw validationError('上传数据格式不正确');
  const boundary = (m[1] || m[2]).trim();
  const delim = Buffer.from(`--${boundary}`);
  const fields = {};
  const files = [];
  let pos = raw.indexOf(delim);
  if (pos < 0) throw validationError('上传数据格式不正确');
  while (pos >= 0) {
    pos += delim.length;
    if (raw[pos] === 0x2d && raw[pos + 1] === 0x2d) break;
    if (raw[pos] === 0x0d && raw[pos + 1] === 0x0a) pos += 2;
    else if (raw[pos] === 0x0a) pos += 1;
    const headerEnd = raw.indexOf('\r\n\r\n', pos);
    if (headerEnd < 0) throw validationError('上传数据格式不正确');
    const headText = raw.subarray(pos, headerEnd).toString('utf8');
    const bodyStart = headerEnd + 4;
    const next = raw.indexOf(delim, bodyStart);
    if (next < 0) throw validationError('上传数据格式不正确');
    let bodyEnd = next;
    if (raw[bodyEnd - 2] === 0x0d && raw[bodyEnd - 1] === 0x0a) bodyEnd -= 2;
    else if (raw[bodyEnd - 1] === 0x0a) bodyEnd -= 1;
    const body = raw.subarray(bodyStart, bodyEnd);
    const headers = {};
    for (const line of headText.split(/\r\n/)) {
      const i = line.indexOf(':');
      if (i > 0) headers[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
    }
    const cd = headers['content-disposition'] || '';
    const nameMatch = /name="([^"]*)"/i.exec(cd);
    const fileMatch = /filename="([^"]*)"/i.exec(cd);
    const field = nameMatch ? nameMatch[1] : '';
    if (fileMatch) {
      files.push({ field, filename: fileMatch[1], contentType: headers['content-type'] || '', data: body });
    } else {
      fields[field] = body.toString('utf8');
    }
    pos = next;
  }
  return { fields, files };
}
