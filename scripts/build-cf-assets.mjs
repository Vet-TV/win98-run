import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(root, 'dist');

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

// Explicit allowlist: excludes api/, relay/, supabase/, .git/, local-server.mjs, package*.json, and configs.
const publicEntries = [
  'index.html',
  'dos-player.html',
  'v86-player.html',
  'styles.css',
  'desktop.js',
  'cloud.js',
  'cloud-config.js',
  'assets',
  'marketing',
];

for (const entry of publicEntries) {
  const src = resolve(root, entry);
  if (existsSync(src)) {
    cpSync(src, resolve(dist, entry), { recursive: true });
  }
}

console.log(`win98-run static assets staged to ${dist}`);
