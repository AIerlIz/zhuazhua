// 金额与折扣计算：金额一律整数“分”；折扣力度用 bp（基点，10000 = 原价，9500 = 95 折）。

export function applyBp(cents, bp) {
  return Math.round((cents * bp) / 10000);
}

// 输入“元”（数字或字符串）→ 分
export function yuanToCents(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return NaN;
  return Math.round(n * 100);
}

export function centsToYuan(cents) {
  return (cents / 100).toFixed(2);
}

// 按权重分摊整数金额（最大余数法），返回与 weights 等长的数组，总和严格等于 total。
export function allocate(total, weights) {
  const n = weights.length;
  if (total <= 0 || n === 0) return new Array(n).fill(0);
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0) return new Array(n).fill(0);
  const raw = weights.map((w) => (total * w) / sum);
  const floors = raw.map((v) => Math.floor(v));
  let rem = total - floors.reduce((a, b) => a + b, 0);
  const order = raw
    .map((v, i) => ({ i, frac: v - Math.floor(v) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  const out = floors.slice();
  for (let pass = 0; pass < 2 && rem > 0; pass++) {
    for (const { i } of order) {
      if (rem <= 0) break;
      if (weights[i] > out[i]) {
        out[i] += 1;
        rem -= 1;
      }
    }
  }
  return out;
}

// 折扣输入（如 9.5 折）→ bp；9.5 -> 9500
export function zheToBp(zhe) {
  const n = Number(zhe);
  if (!Number.isFinite(n)) return NaN;
  return Math.round(n * 1000);
}

export function bpToZhe(bp) {
  return Math.round((bp / 1000) * 100) / 100;
}

export function formatBpLabel(bp) {
  if (bp >= 10000) return '原价';
  const zhe = bpToZhe(bp);
  return `${Number.isInteger(zhe) ? zhe : zhe.toFixed(1).replace(/\.0$/, '')} 折`;
}
