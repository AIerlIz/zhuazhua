import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');
const SCHEMA_VERSION = 4;

// 旧库升级：按需为已有表补充新增列（新库由 schema.sql 直接建出）
const COLUMN_MIGRATIONS = [
  // v2：服务规格区分猫狗与体重、宠物默认美容师、客户合并档案
  ['service_variants', 'species', "TEXT NOT NULL DEFAULT 'any'"],
  ['service_variants', 'weight_min_kg', 'REAL'],
  ['service_variants', 'weight_max_kg', 'REAL'],
  ['pets', 'default_groomer_id', 'INTEGER'],
  ['customers', 'status', "TEXT NOT NULL DEFAULT 'active'"],
  ['customers', 'merged_into_id', 'INTEGER'],
  ['customers', 'merged_at', 'TEXT'],
  // v3：备份包含照片/视频媒体包；预约完成时间（洗护记录媒体 3 天清理计时）
  ['appointments', 'completed_at', 'TEXT'],
  ['backup_logs', 'media_file_name', 'TEXT'],
  ['backup_logs', 'media_size_bytes', 'INTEGER NOT NULL DEFAULT 0'],
  ['backup_logs', 'r2_media_key', 'TEXT'],
  ['backup_logs', 'r2_media_status', 'TEXT'],
  ['backup_logs', 'r2_media_error', 'TEXT'],
  // v4：预约取送（需求 14）、订单关联线上商品订单（需求 16）
  ['appointments', 'errand_staff_id', 'INTEGER'],
  ['appointments', 'pickup_required', 'INTEGER NOT NULL DEFAULT 0'],
  ['appointments', 'pickup_at', 'TEXT'],
  ['appointments', 'pickup_address_id', 'INTEGER'],
  ['appointments', 'pickup_address_text', 'TEXT'],
  ['appointments', 'pickup_status', "TEXT NOT NULL DEFAULT 'none'"],
  ['appointments', 'pickup_done_at', 'TEXT'],
  ['appointments', 'pickup_fee_cents', 'INTEGER NOT NULL DEFAULT 0'],
  ['appointments', 'dropoff_required', 'INTEGER NOT NULL DEFAULT 0'],
  ['appointments', 'dropoff_at', 'TEXT'],
  ['appointments', 'dropoff_address_id', 'INTEGER'],
  ['appointments', 'dropoff_address_text', 'TEXT'],
  ['appointments', 'dropoff_status', "TEXT NOT NULL DEFAULT 'none'"],
  ['appointments', 'dropoff_done_at', 'TEXT'],
  ['appointments', 'dropoff_fee_cents', 'INTEGER NOT NULL DEFAULT 0'],
  ['orders', 'goods_order_id', 'INTEGER'],
];

export function openDatabase(dbPath) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  applySchema(db);
  return db;
}

function tableSql(db, name) {
  const row = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name=?").get(name);
  return row && row.sql ? String(row.sql) : '';
}

// v4 需要重建 CHECK 约束的旧表：重命名旧表 → 由 schema 建新表 → 复制公共列 → 删除旧表
function rebuildLegacyTables(db, schema) {
  const targets = [];
  const bSql = tableSql(db, 'boardings');
  if (bSql && (!bSql.includes("'in_service'") || !bSql.includes('boarding_type'))) targets.push('boardings');
  const oiSql = tableSql(db, 'order_items');
  if (oiSql && !oiSql.includes("'fee'")) targets.push('order_items');
  if (targets.length === 0) return;

  const oldCols = {};
  for (const t of targets) {
    oldCols[t] = db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
  }
  db.exec('PRAGMA foreign_keys = OFF');
  db.exec('PRAGMA legacy_alter_table = ON');
  try {
    db.exec('BEGIN');
    for (const t of targets) db.exec(`ALTER TABLE ${t} RENAME TO ${t}_v3`);
    db.exec(schema);
    for (const t of targets) {
      const newCols = db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
      const common = oldCols[t].filter((c) => newCols.includes(c));
      db.exec(`INSERT INTO ${t} (${common.join(',')}) SELECT ${common.join(',')} FROM ${t}_v3`);
      db.exec(`DROP TABLE ${t}_v3`);
    }
    // 旧表删除后其索引一并移除，重新执行 schema 补建被跳过的索引
    db.exec(schema);
    db.exec('COMMIT');
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      /* ignore */
    }
    throw err;
  } finally {
    db.exec('PRAGMA legacy_alter_table = OFF');
    db.exec('PRAGMA foreign_keys = ON');
  }
}

export function applySchema(db) {
  const schema = fs.readFileSync(SCHEMA_PATH, 'utf8');
  rebuildLegacyTables(db, schema);
  db.exec(schema);
  for (const [table, column, def] of COLUMN_MIGRATIONS) {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all();
    if (!cols.some((c) => c.name === column)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${def}`);
    }
  }
  const version = db.prepare('PRAGMA user_version').get();
  const current = version && version.user_version !== undefined ? Number(version.user_version) : 0;
  if (current < SCHEMA_VERSION) {
    db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  }
}

// ---- 查询辅助（全部基于 ctx.db，便于恢复后替换连接） ----
export function all(ctx, sql, ...params) {
  return ctx.db.prepare(sql).all(...params);
}

export function get(ctx, sql, ...params) {
  return ctx.db.prepare(sql).get(...params);
}

export function run(ctx, sql, ...params) {
  return ctx.db.prepare(sql).run(...params);
}

export function insert(ctx, sql, ...params) {
  const r = ctx.db.prepare(sql).run(...params);
  return Number(r.lastInsertRowid);
}

// 事务：同步执行，支持嵌套（最外层负责 BEGIN/COMMIT）
export function tx(ctx, fn) {
  if (ctx._inTx) return fn();
  ctx.db.exec('BEGIN IMMEDIATE');
  ctx._inTx = true;
  try {
    const result = fn();
    ctx.db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      ctx.db.exec('ROLLBACK');
    } catch {
      /* ignore rollback failure */
    }
    throw err;
  } finally {
    ctx._inTx = false;
  }
}
