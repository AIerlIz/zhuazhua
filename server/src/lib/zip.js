import fs from 'node:fs';
import path from 'node:path';

// 纯 Node 实现的 ZIP（仅存储不压缩；照片/视频本身已压缩，适合直接打包备份）
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(buf, prev = 0) {
  let c = (prev ^ 0xffffffff) >>> 0;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function crc32File(fd, size) {
  const buf = Buffer.allocUnsafe(64 * 1024);
  let crc = 0;
  let pos = 0;
  while (pos < size) {
    const n = fs.readSync(fd, buf, 0, Math.min(buf.length, size - pos), pos);
    if (n <= 0) break;
    crc = crc32(buf.subarray(0, n), crc);
    pos += n;
  }
  return crc;
}

function dosDateTime(d) {
  const year = Math.max(1980, d.getFullYear());
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  const date = ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { time, date };
}

function listFiles(dir, base = '') {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const rel = base ? `${base}/${ent.name}` : ent.name;
    const abs = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...listFiles(abs, rel));
    else if (ent.isFile()) out.push({ rel, abs });
  }
  return out;
}

function writeAll(fd, buf) {
  let off = 0;
  while (off < buf.length) off += fs.writeSync(fd, buf, off, buf.length - off);
}

export function createZipFromDir(sourceDir, zipPath) {
  fs.mkdirSync(path.dirname(zipPath), { recursive: true });
  const files = listFiles(sourceDir);
  const fd = fs.openSync(zipPath, 'w');
  const central = [];
  let offset = 0;
  try {
    for (const f of files) {
      const stat = fs.statSync(f.abs);
      if (stat.size > 0xfffffffe) throw new Error(`单文件过大，无法打包：${f.rel}`);
      const nameBuf = Buffer.from(f.rel, 'utf8');
      const ffd = fs.openSync(f.abs, 'r');
      let crc;
      try {
        crc = crc32File(ffd, stat.size);
        const { time, date } = dosDateTime(stat.mtime || new Date());
        const lh = Buffer.alloc(30);
        lh.writeUInt32LE(0x04034b50, 0);
        lh.writeUInt16LE(20, 4);
        lh.writeUInt16LE(0x0800, 6);
        lh.writeUInt16LE(0, 8);
        lh.writeUInt16LE(time, 10);
        lh.writeUInt16LE(date, 12);
        lh.writeUInt32LE(crc >>> 0, 14);
        lh.writeUInt32LE(stat.size, 18);
        lh.writeUInt32LE(stat.size, 22);
        lh.writeUInt16LE(nameBuf.length, 26);
        lh.writeUInt16LE(0, 28);
        const localOffset = offset;
        writeAll(fd, lh);
        writeAll(fd, nameBuf);
        offset += lh.length + nameBuf.length;
        const buf = Buffer.allocUnsafe(64 * 1024);
        let pos = 0;
        while (pos < stat.size) {
          const n = fs.readSync(ffd, buf, 0, Math.min(buf.length, stat.size - pos), pos);
          if (n <= 0) break;
          writeAll(fd, buf.subarray(0, n));
          pos += n;
          offset += n;
        }
        const cd = Buffer.alloc(46);
        cd.writeUInt32LE(0x02014b50, 0);
        cd.writeUInt16LE(20, 4);
        cd.writeUInt16LE(20, 6);
        cd.writeUInt16LE(0x0800, 8);
        cd.writeUInt16LE(0, 10);
        cd.writeUInt16LE(time, 12);
        cd.writeUInt16LE(date, 14);
        cd.writeUInt32LE(crc >>> 0, 16);
        cd.writeUInt32LE(stat.size, 20);
        cd.writeUInt32LE(stat.size, 24);
        cd.writeUInt16LE(nameBuf.length, 28);
        cd.writeUInt16LE(0, 30);
        cd.writeUInt16LE(0, 32);
        cd.writeUInt16LE(0, 34);
        cd.writeUInt16LE(0, 36);
        cd.writeUInt32LE(0, 38);
        cd.writeUInt32LE(localOffset, 42);
        central.push(Buffer.concat([cd, nameBuf]));
      } finally {
        fs.closeSync(ffd);
      }
    }
    const cdBuf = Buffer.concat(central);
    const cdOffset = offset;
    if (cdBuf.length > 0 || files.length > 0) writeAll(fd, cdBuf);
    offset += cdBuf.length;
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(files.length, 8);
    eocd.writeUInt16LE(files.length, 10);
    eocd.writeUInt32LE(cdBuf.length, 12);
    eocd.writeUInt32LE(cdOffset, 16);
    eocd.writeUInt16LE(0, 20);
    writeAll(fd, eocd);
    offset += 22;
  } finally {
    fs.closeSync(fd);
  }
  return { file_count: files.length, size_bytes: offset };
}

export function extractZipToDir(zipPath, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  const zipStat = fs.statSync(zipPath);
  const zfd = fs.openSync(zipPath, 'r');
  let entries = 0;
  try {
    const tailLen = Math.min(zipStat.size, 65557);
    const tail = Buffer.alloc(tailLen);
    fs.readSync(zfd, tail, 0, tailLen, zipStat.size - tailLen);
    let eocdPos = -1;
    for (let i = tail.length - 22; i >= 0; i--) {
      if (tail.readUInt32LE(i) === 0x06054b50) {
        eocdPos = i;
        break;
      }
    }
    if (eocdPos < 0) throw new Error('备份媒体包格式不正确');
    const total = tail.readUInt16LE(eocdPos + 10);
    const cdSize = tail.readUInt32LE(eocdPos + 12);
    const cdOffset = tail.readUInt32LE(eocdPos + 16);
    const cdBuf = Buffer.alloc(cdSize);
    fs.readSync(zfd, cdBuf, 0, cdSize, cdOffset);
    let p = 0;
    const destRoot = path.resolve(destDir);
    for (let i = 0; i < total; i++) {
      if (p + 46 > cdBuf.length || cdBuf.readUInt32LE(p) !== 0x02014b50) throw new Error('备份媒体包目录损坏');
      const method = cdBuf.readUInt16LE(p + 10);
      const csize = cdBuf.readUInt32LE(p + 20);
      const nameLen = cdBuf.readUInt16LE(p + 28);
      const extraLen = cdBuf.readUInt16LE(p + 30);
      const commentLen = cdBuf.readUInt16LE(p + 32);
      const localOffset = cdBuf.readUInt32LE(p + 42);
      const name = cdBuf.subarray(p + 46, p + 46 + nameLen).toString('utf8');
      p += 46 + nameLen + extraLen + commentLen;
      if (name.endsWith('/')) continue;
      if (method !== 0) throw new Error('备份媒体包使用了不支持的压缩方式');
      const target = path.resolve(destRoot, name);
      if (target !== destRoot && !target.startsWith(destRoot + path.sep)) throw new Error('备份媒体包路径不合法');
      fs.mkdirSync(path.dirname(target), { recursive: true });
      const lh = Buffer.alloc(30);
      fs.readSync(zfd, lh, 0, 30, localOffset);
      if (lh.readUInt32LE(0) !== 0x04034b50) throw new Error('备份媒体包文件头损坏');
      const lNameLen = lh.readUInt16LE(26);
      const lExtraLen = lh.readUInt16LE(28);
      const dataStart = localOffset + 30 + lNameLen + lExtraLen;
      const out = fs.openSync(target, 'w');
      try {
        const buf = Buffer.allocUnsafe(64 * 1024);
        let copied = 0;
        while (copied < csize) {
          const n = fs.readSync(zfd, buf, 0, Math.min(buf.length, csize - copied), dataStart + copied);
          if (n <= 0) throw new Error('备份媒体包数据不完整');
          fs.writeSync(out, buf, 0, n);
          copied += n;
        }
      } finally {
        fs.closeSync(out);
      }
      entries += 1;
    }
  } finally {
    fs.closeSync(zfd);
  }
  return { entries };
}
