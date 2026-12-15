import { cpSync, existsSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const uiDirectory = resolve(process.cwd(), 'ui');
const uiPackage = resolve(uiDirectory, 'package.json');
const uiDist = resolve(uiDirectory, 'dist');
const target = resolve(process.cwd(), 'dist', 'ui');

if (!existsSync(uiPackage)) {
  console.log('No ui/package.json found, skipping UI build.');
  process.exit(0);
}

const result = spawnSync('npm', ['--prefix', 'ui', 'run', 'build'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

if (!existsSync(uiDist)) {
  console.error('UI build did not produce ui/dist.');
  process.exit(1);
}

rmSync(target, { recursive: true, force: true });
cpSync(uiDist, target, { recursive: true });
console.log(`UI copied to ${target}`);
