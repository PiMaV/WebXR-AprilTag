#!/usr/bin/env node
// Quest origin for the local v2 candidate, without hiding the comparison trees.
//   /ref         Quest3-WebXR-AprilTag at v1.9.0
//   /core-v014   WebXR-AprilTag at v0.1.4 (the Quest-tested core folder)
//   /v2          this worktree
//   /apriltag    this same worktree, because the toolbox import map requests /apriltag/src/index.mjs
//   /toolbox     WebXR-Spatial-Toolbox at v0.1.4
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const candidateRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const parent = path.resolve(candidateRoot, '..');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.pdf': 'application/pdf',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

function mountList() {
  return [
    {prefix: '/ref', root: path.join(parent, 'Quest3-WebXR-AprilTag')},
    {prefix: '/core-v014', root: path.join(parent, 'WebXR-AprilTag')},
    {prefix: '/apriltag', root: candidateRoot},
    {prefix: '/v2', root: candidateRoot},
    {prefix: '/toolbox', root: path.join(parent, 'WebXR-Spatial-Toolbox')},
  ];
}

function readVersion(file) {
  try {
    const text = fs.readFileSync(file, 'utf8');
    const named = text.match(/LIBRARY_VERSION\s*=\s*'([^']+)'/) || text.match(/APP_VERSION\s*=\s*'([^']+)'/);
    return named ? named[1] : '?';
  } catch {
    return '?';
  }
}

function homeHtml(mounts) {
  const rows = [
    ['/v2/examples/minimal.html', `v2 minimal example (${readVersion(path.join(candidateRoot, 'src/version.mjs'))})`],
    ['/v2/examples/boot-check.html', 'v2 boot check, this worktree as /v2'],
    ['/toolbox/examples/quest.html', `Toolbox (${readVersion(path.join(parent, 'WebXR-Spatial-Toolbox/src/version.mjs'))}), library from /apriltag`],
    ['/toolbox/examples/boot-check.html', 'Toolbox boot check'],
    ['/core-v014/examples/minimal.html', `Comparison core (${readVersion(path.join(parent, 'WebXR-AprilTag/src/version.mjs'))})`],
    ['/ref/examples/quest.html', `v1.9.0 reference app (${readVersion(path.join(parent, 'Quest3-WebXR-AprilTag/src/version.mjs'))})`],
  ];
  const items = rows.map(([href, label]) => `<a href="${href}">${label}</a>`).join('');
  const proof = mounts.map((m) => `${m.prefix} → ${fs.realpathSync(m.root)}`).join('\n');
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>v2 candidate</title><style>body{margin:0;background:#05070a;color:#f3f7fa;font:16px/1.4 system-ui,sans-serif}a{display:block;padding:22px 28px;border-bottom:1px solid rgba(255,255,255,.16);color:inherit;font-size:1.6rem;font-weight:650;text-decoration:none}pre{margin:0;padding:18px 28px;color:#aab6c3;white-space:pre-wrap}</style>${items}<pre>${proof}</pre>`;
}

export function createCandidateHandler(mounts) {
  const home = Buffer.from(homeHtml(mounts));
  return (req, res) => {
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(405);
      res.end('Method Not Allowed');
      return;
    }
    let pathname = '/';
    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    } catch {
      res.writeHead(400);
      res.end('Bad Request');
      return;
    }
    if (pathname === '/' || pathname === '/index.html') {
      res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8', 'Content-Length': home.length, 'Cache-Control': 'no-store'});
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      res.end(home);
      return;
    }
    const mount = mounts.find((m) => pathname === m.prefix || pathname.startsWith(`${m.prefix}/`));
    if (!mount) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
    if (pathname === mount.prefix) {
      res.writeHead(302, {Location: `${mount.prefix}/`, 'Cache-Control': 'no-store'});
      res.end();
      return;
    }
    let rel = pathname.slice(mount.prefix.length) || '/';
    if (rel === '/') rel = '/index.html';
    const resolved = path.resolve(mount.root, `.${rel}`);
    if (resolved !== mount.root && !resolved.startsWith(`${mount.root}${path.sep}`)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    fs.stat(resolved, (err, stat) => {
      if (err || !stat.isFile()) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }
      const ext = path.extname(resolved).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Content-Length': stat.size,
        'Cache-Control': 'no-store',
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(resolved).pipe(res);
    });
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const portIdx = process.argv.indexOf('--port');
  const port = portIdx >= 0 ? Number(process.argv[portIdx + 1]) : 8765;
  const hostIdx = process.argv.indexOf('--host');
  const host = hostIdx >= 0 ? process.argv[hostIdx + 1] : '0.0.0.0';
  const mounts = mountList();
  for (const mount of mounts) {
    if (!fs.existsSync(mount.root)) {
      console.error(`Missing mount ${mount.prefix}: ${mount.root}`);
      process.exit(1);
    }
    mount.root = fs.realpathSync(mount.root);
  }
  const apriltag = mounts.find((m) => m.prefix === '/apriltag').root;
  const v2 = mounts.find((m) => m.prefix === '/v2').root;
  const previous = mounts.find((m) => m.prefix === '/core-v014').root;
  if (apriltag !== v2 || apriltag === previous) {
    console.error('Refusing to start: /apriltag must be this worktree and must not be the v0.1.4 core.');
    process.exit(1);
  }
  const server = http.createServer(createCandidateHandler(mounts));
  server.listen(port, host, () => {
    console.log(`v2 candidate lab at http://${host}:${port}/`);
    for (const mount of mounts) console.log(`${mount.prefix} → ${mount.root}`);
    console.log('Quest minimal:  https://lab.ole.icu/v2/examples/minimal.html');
    console.log('Quest toolbox:  https://lab.ole.icu/toolbox/examples/quest.html');
    console.log('Comparison core: https://lab.ole.icu/core-v014/examples/minimal.html');
    console.log('v1.9.0 app:     https://lab.ole.icu/ref/examples/quest.html');
  });
}
