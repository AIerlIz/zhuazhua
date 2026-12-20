#!/usr/bin/env node
// ============================================================
// 爪爪宠物店管理系统 · 发布打包脚本
//
// 用法（在仓库根目录）：
//   node scripts/build-release.mjs [--skip-web] [--skip-pwa] [--skip-tests] [--version=1.0.0]
//
// 做的事：
//   1. 运行服务端测试（node:test）
//   2. 构建管理后台 → public/admin；构建客户 PWA → public/app（可跳过，复用已有构建产物）
//   3. 组装部署包 release/zhuazhua-server-<version>.tar.gz
//      （server/、public/admin、public/app、deploy/、docs/ 部署文档与使用手册、VERSION、README.md、.dockerignore）
//   4. 生成 release/SHA256SUMS.txt（含已构建好的安卓 APK release/zhuazhua-staff-<version>.apk）
// ============================================================
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const skip = new Set(args.filter((a) => a.startsWith('--skip-')).map((a) => a.slice('--skip-'.length)));
const versionArg = args.find((a) => a.startsWith('--version='));
const serverPkg = JSON.parse(fs.readFileSync(path.join(root, 'server', 'package.json'), 'utf8'));
const version = versionArg ? versionArg.slice('--version='.length) : serverPkg.version;

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const node = process.execPath;

function log(msg) {
  console.log(`\x1b[1;36m[打包]\x1b[0m ${msg}`);
}
function fail(msg) {
  console.error(`\x1b[1;31m[错误]\x1b[0m ${msg}`);
  process.exit(1);
}
function run(cmd, cmdArgs, cwd, label) {
  log(label);
  // Windows 上 npm 是 npm.cmd 批处理：经 cmd.exe /c 调用（不用 shell:true，避免多参数转义告警）
  const isWinBatch = process.platform === 'win32' && /\.(cmd|bat)$/i.test(cmd);
  const r = isWinBatch
    ? spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"${cmd}" ${cmdArgs.join(' ')}`], { cwd, stdio: 'inherit', windowsVerbatimArguments: true })
    : spawnSync(cmd, cmdArgs, { cwd, stdio: 'inherit' });
  if (r.status !== 0) fail(`${label} 失败（退出码 ${r.status}）`);
}
function normalizeLf(file) {
  const buf = fs.readFileSync(file);
  if (buf.includes(0)) return; // 二进制不动
  const text = buf.toString('utf8');
  if (text.includes('\r\n')) fs.writeFileSync(file, text.replace(/\r\n/g, '\n'), 'utf8');
}
function walkFiles(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) walkFiles(p, out);
    else out.push(p);
  }
  return out;
}
function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

// ---- 1. 服务端测试 ----
if (!skip.has('tests')) {
  run(node, ['--test', '--test-force-exit', '--test-reporter=dot', 'test/'], path.join(root, 'server'), '运行服务端测试');
} else {
  log('跳过服务端测试');
}

// ---- 2. 前端构建 ----
if (!skip.has('web')) {
  run(npm, ['run', 'build'], path.join(root, 'web'), '构建管理后台（→ public/admin）');
} else if (!fs.existsSync(path.join(root, 'public', 'admin', 'index.html'))) {
  fail('public/admin 不存在，无法跳过构建');
}
if (!skip.has('pwa')) {
  run(npm, ['run', 'build'], path.join(root, 'customer-pwa'), '构建客户 PWA（→ public/app）');
} else if (!fs.existsSync(path.join(root, 'public', 'app', 'index.html'))) {
  fail('public/app 不存在，无法跳过构建');
}

// ---- 3. 组装部署包 ----
const releaseDir = path.join(root, 'release');
const stageRoot = path.join(releaseDir, '.stage');
const pkgName = `zhuazhua-server-${version}`;
const pkgDir = path.join(stageRoot, pkgName);
fs.rmSync(stageRoot, { recursive: true, force: true });
fs.mkdirSync(pkgDir, { recursive: true });

log('组装部署包文件 …');
const copy = (src, dst) => {
  if (!fs.existsSync(src)) return;
  fs.cpSync(src, dst, { recursive: true });
};

// server：仅 package.json 与 src（不含 test）
fs.mkdirSync(path.join(pkgDir, 'server'), { recursive: true });
fs.copyFileSync(path.join(root, 'server', 'package.json'), path.join(pkgDir, 'server', 'package.json'));
copy(path.join(root, 'server', 'src'), path.join(pkgDir, 'server', 'src'));
fs.rmSync(path.join(pkgDir, 'server', 'node_modules'), { recursive: true, force: true });

// 前端构建产物
copy(path.join(root, 'public', 'admin'), path.join(pkgDir, 'public', 'admin'));
copy(path.join(root, 'public', 'app'), path.join(pkgDir, 'public', 'app'));

// 部署脚本与示例
copy(path.join(root, 'deploy'), path.join(pkgDir, 'deploy'));
fs.rmSync(path.join(pkgDir, 'deploy', 'README.package.md'), { force: true });
fs.copyFileSync(path.join(root, 'deploy', 'README.package.md'), path.join(pkgDir, 'README.md'));
fs.copyFileSync(path.join(root, 'deploy', 'dockerignore'), path.join(pkgDir, '.dockerignore'));

// 文档：部署文档 + 使用手册（存在才带）
fs.mkdirSync(path.join(pkgDir, 'docs'), { recursive: true });
for (const name of ['部署文档.md', '使用手册.md']) {
  const src = path.join(root, 'docs', name);
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(pkgDir, 'docs', name));
}

// 版本号
fs.writeFileSync(path.join(pkgDir, 'VERSION'), `${version}\n`, 'utf8');

// 统一换行符为 LF，保证 Linux 上 bash / systemd 可直接使用
for (const sub of ['deploy', 'server', 'docs']) {
  const dir = path.join(pkgDir, sub);
  if (fs.existsSync(dir)) for (const f of walkFiles(dir)) normalizeLf(f);
}
normalizeLf(path.join(pkgDir, 'VERSION'));
normalizeLf(path.join(pkgDir, 'README.md'));

// 可执行权限提示（tar 在 Linux 下会保留权限；Windows 上此步无效果）
try {
  for (const f of fs.readdirSync(path.join(pkgDir, 'deploy'))) {
    if (f.endsWith('.sh')) fs.chmodSync(path.join(pkgDir, 'deploy', f), 0o755);
  }
} catch {
  /* ignore */
}

// ---- 4. 打 tar.gz 并生成校验文件 ----
const tarName = `${pkgName}.tar.gz`;
const tarPath = path.join(releaseDir, tarName);
fs.rmSync(tarPath, { force: true });
log(`生成 ${tarName} …`);
const tar = spawnSync('tar', ['-czf', tarPath, '-C', stageRoot, pkgName], { stdio: 'inherit' });
if (tar.error) fail(`调用 tar 失败：${tar.error.message}（Windows 10+ 自带 tar，Linux/macOS 均有）`);
if (tar.status !== 0) fail(`tar 打包失败（退出码 ${tar.status}）`);
fs.rmSync(stageRoot, { recursive: true, force: true });

const apkPath = path.join(releaseDir, `zhuazhua-staff-${version}.apk`);
if (!fs.existsSync(apkPath)) {
  console.warn(`\x1b[1;33m[注意]\x1b[0m 未找到 ${path.relative(root, apkPath)}（安卓 App 需先按 android/README.md 构建），SHA256SUMS 将不含 APK。`);
}

const currentNames = [tarName, `zhuazhua-staff-${version}.apk`];
const sumsPath = path.join(releaseDir, 'SHA256SUMS.txt');
// 保留历史版本仍存在于 release/ 的校验行，只替换本次生成的条目
const keptLines = fs.existsSync(sumsPath)
  ? fs.readFileSync(sumsPath, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).filter((line) => {
      const name = line.split(/\s+/).pop();
      return !currentNames.includes(name) && fs.existsSync(path.join(releaseDir, name));
    })
  : [];
const sumsLines = [];
for (const name of currentNames) {
  const p = path.join(releaseDir, name);
  if (fs.existsSync(p)) sumsLines.push(`${sha256(p)}  ${name}`);
}
fs.writeFileSync(sumsPath, [...keptLines, ...sumsLines].join('\n') + '\n', 'utf8');

const sizeMb = (f) => `${(fs.statSync(f).size / 1024 / 1024).toFixed(2)} MB`;
console.log('');
console.log('\x1b[1;32m打包完成\x1b[0m');
console.log(`  版本：${version}`);
console.log(`  部署包：${path.relative(root, tarPath)}（${sizeMb(tarPath)}）`);
if (fs.existsSync(apkPath)) console.log(`  安卓 APK：${path.relative(root, apkPath)}（${sizeMb(apkPath)}）`);
console.log(`  校验值：release/SHA256SUMS.txt`);
console.log('');
console.log(sumsLines.join('\n'));
