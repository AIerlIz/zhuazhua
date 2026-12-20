import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createContext, createApp } from './app.js';
import { startJobs } from './jobs.js';
import { seedDefaults } from './services/setup.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, '..');
const projectRoot = path.resolve(serverRoot, '..');

const HOST = process.env.HOST || '0.0.0.0';
const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = process.env.DATA_DIR || path.join(projectRoot, 'data');
const PUBLIC_DIR = process.env.PUBLIC_DIR || path.join(projectRoot, 'public');
const INIT_TOKEN = process.env.INIT_TOKEN || '';
const TRUST_PROXY = process.env.TRUST_PROXY === '1' || process.env.TRUST_PROXY === 'true';
const BASE_PATH = process.env.BASE_PATH || '';
const DISABLE_JOBS = process.env.DISABLE_JOBS === '1';

const ctx = createContext({ dataDir: DATA_DIR, publicDir: PUBLIC_DIR, initToken: INIT_TOKEN, trustProxy: TRUST_PROXY, basePath: BASE_PATH, disableJobs: DISABLE_JOBS });

if (ctx.isSetupComplete()) {
  try {
    seedDefaults(ctx);
  } catch (err) {
    console.error('预置数据检查失败:', err);
  }
} else {
  console.log('============================================================');
  console.log(' 系统尚未初始化：请在浏览器打开后台并完成首次设置向导。');
  if (!INIT_TOKEN) {
    console.log(' 警告：未设置 INIT_TOKEN 环境变量，首次设置向导暂不可用。');
    console.log('       请设置 INIT_TOKEN=<随机字符串> 后重启服务。');
  } else {
    console.log(' 首次设置需要输入 INIT_TOKEN（即服务器环境变量中的值）。');
  }
  console.log('============================================================');
}

const { server } = createApp(ctx);
const stopJobs = startJobs(ctx);

server.listen(PORT, HOST, () => {
  console.log(`[${ctx.now()}] 爪爪宠物店管理系统已启动：http://${HOST}:${PORT}`);
  console.log(`  数据目录：${ctx.dataDir}`);
  console.log(`  静态目录：${ctx.publicDir}`);
  console.log(`  信任代理：${TRUST_PROXY ? '是' : '否'}  初始化令牌：${INIT_TOKEN ? '已设置' : '未设置'}`);
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[${ctx.now()}] 收到 ${signal}，正在关闭…`);
  stopJobs();
  server.close(() => {
    try {
      ctx.db.close();
    } catch {
      /* ignore */
    }
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
