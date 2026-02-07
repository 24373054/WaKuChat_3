#!/usr/bin/env node
/**
 * WakuChat 一键启动脚本
 * 
 * 使用方法:
 *   node scripts/start.js [cli|web]
 * 
 * 示例:
 *   node scripts/start.js cli   # 启动 CLI 模式
 *   node scripts/start.js web   # 启动 Web 模式
 */

import { spawn, execSync } from 'child_process';
import { existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const rootDir = join(__dirname, '..');

const mode = process.argv[2] || 'cli';

console.log('🚀 WakuChat 启动脚本\n');

// 检查是否已编译
const distDir = join(rootDir, 'dist');
if (!existsSync(distDir)) {
  console.log('📦 首次运行，正在编译项目...');
  try {
    execSync('npm run build', { cwd: rootDir, stdio: 'inherit' });
    console.log('✓ 编译完成\n');
  } catch (error) {
    console.error('✗ 编译失败:', error.message);
    process.exit(1);
  }
}

// 启动说明
console.log('=' .repeat(50));
console.log('📋 启动说明:');
console.log('=' .repeat(50));
console.log(`
1. 确保已启动本地 Waku 网络:
   npx @waku/run start

2. 当前模式: ${mode.toUpperCase()}
`);

if (mode === 'cli') {
  console.log(`
CLI 使用说明:
- 创建聊天后会生成邀请数据
- 复制邀请数据给其他用户加入
- 命令: /back 返回, /revoke <id> 撤回, /delete <id> 删除
`);
  
  // 启动 CLI
  const cli = spawn('node', ['dist/cli/index.js'], {
    cwd: rootDir,
    stdio: 'inherit'
  });
  
  cli.on('error', (err) => {
    console.error('启动失败:', err.message);
  });
  
} else if (mode === 'web') {
  console.log(`
Web 使用说明:
- 打开浏览器访问 http://localhost:5173
- 可以打开多个标签页模拟多用户
- 创建聊天后复制邀请数据分享给其他用户
`);
  
  // 启动 Vite 开发服务器
  const vite = spawn('npx', ['vite'], {
    cwd: rootDir,
    stdio: 'inherit',
    shell: true
  });
  
  vite.on('error', (err) => {
    console.error('启动失败:', err.message);
  });
  
} else {
  console.log('未知模式。使用: node scripts/start.js [cli|web]');
  process.exit(1);
}
