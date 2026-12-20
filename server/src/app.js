import path from 'node:path';
import { openDatabase, get } from './db/db.js';
import { nowStr, todayStr } from './lib/time.js';
import { Router, createHttpServer } from './lib/http.js';
import { registerRoutes } from './routes/index.js';

export function createContext({ dataDir, publicDir, initToken = '', trustProxy = false, basePath = '', nowFn = null, disableJobs = false }) {
  const resolvedData = path.resolve(dataDir);
  const dbPath = path.join(resolvedData, 'zhuazhua.db');
  const db = openDatabase(dbPath);
  const ctx = {
    db,
    dbPath,
    dataDir: resolvedData,
    publicDir: path.resolve(publicDir),
    initToken: initToken || '',
    trustProxy: Boolean(trustProxy),
    basePath: basePath ? String(basePath).replace(/\/+$/, '') : '',
    _inTx: false,
    disableJobs: Boolean(disableJobs),
    nowFn,
  };
  ctx.now = () => nowStr(ctx.nowFn ? ctx.nowFn() : new Date());
  ctx.today = () => (ctx.nowFn ? todayStr(ctx.nowFn()) : ctx.now().slice(0, 10));
  ctx.isSetupComplete = () => {
    if (ctx._setupComplete) return true;
    const ok = get(ctx, "SELECT COUNT(*) AS c FROM users WHERE role = 'owner' AND active = 1").c > 0;
    if (ok) ctx._setupComplete = true;
    return ok;
  };
  ctx.setSetupComplete = (v) => {
    ctx._setupComplete = Boolean(v);
  };
  ctx.reopenDb = () => {
    try {
      ctx.db.close();
    } catch {
      /* ignore */
    }
    ctx._inTx = false;
    ctx._setupComplete = false;
    ctx.db = openDatabase(ctx.dbPath);
  };
  return ctx;
}

export function createApp(ctx) {
  const router = new Router();
  registerRoutes(router);
  const server = createHttpServer(ctx, router);
  return { ctx, router, server };
}
