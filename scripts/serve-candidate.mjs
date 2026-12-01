#!/usr/bin/env node
// Quest origin for the local v2 candidate, without hiding optional sibling comparison trees.
//   /v2          this worktree
//   /apriltag    this same worktree, because the toolbox import map requests /apriltag/src/index.mjs
//   /toolbox     WebXR-Spatial-Toolbox (if present as a separate sibling directory)
//   /ref         Quest3-WebXR-AprilTag (if present as a separate sibling directory)
//   /core-v014   WebXR-AprilTag-v014 or WebXR-AprilTag (if present as a separate sibling directory)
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

function resolveSibling(candidates, selfReal) {
  for (const dir of candidates) {
    if (!fs.existsSync(dir)) continue;
    try {
      const real = fs.realpathSync(dir);
      if (real !== selfReal) return real;
    } catch { /* ignore unreadable path */ }
  }
  return null;
}

function mountList() {
  const selfReal = fs.realpathSync(candidateRoot);
  const mounts = [
    {prefix: '/apriltag', root: selfReal},
    {prefix: '/v2', root: selfReal},
  ];
  const siblings = [
    ['/toolbox', [path.join(parent, 'WebXR-Spatial-Toolbox')]],
    ['/ref', [path.join(parent, 'Quest3-WebXR-AprilTag')]],
    ['/core-v014', [path.join(parent, 'WebXR-AprilTag-v014'), path.join(parent, 'WebXR-AprilTag')]],
  ];
  for (const [prefix, candidates] of siblings) {
    const resolved = resolveSibling(candidates, selfReal);
    if (resolved) mounts.push({prefix, root: resolved});
  }
  return mounts;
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
  const byPrefix = new Map(mounts.map((m) => [m.prefix, m.root]));
  const rows = [
    ['/v2/', `v2 minimal starter (${readVersion(path.join(candidateRoot, 'src/version.mjs'))})`],
    ['/v2/examples/testing.html', 'v2 tracking test & A/B oscilloscope'],
    ['/v2/examples/boot-check.html', 'v2 boot check, this worktree as /v2'],
  ];
  if (byPrefix.has('/toolbox')) {
    rows.push(['/toolbox/examples/quest.html', `Toolbox (${readVersion(path.join(byPrefix.get('/toolbox'), 'src/version.mjs'))}), library from /apriltag`]);
    rows.push(['/toolbox/examples/boot-check.html', 'Toolbox boot check']);
  }
  if (byPrefix.has('/core-v014')) {
    rows.push(['/core-v014/examples/minimal.html', `Comparison core (${readVersion(path.join(byPrefix.get('/core-v014'), 'src/version.mjs'))})`]);
  }
  if (byPrefix.has('/ref')) {
    rows.push(['/ref/examples/quest.html', `v1.9.0 reference app (${readVersion(path.join(byPrefix.get('/ref'), 'src/version.mjs'))})`]);
  }
  const items = rows.map(([href, label]) => `<a href="${href}">${label}</a>`).join('');
  const proof = mounts.map((m) => `${m.prefix} → ${m.root}`).join('\n');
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
  const apriltag = mounts.find((m) => m.prefix === '/apriltag')?.root;
  const v2 = mounts.find((m) => m.prefix === '/v2')?.root;
  if (!apriltag || apriltag !== v2) {
    console.error('Refusing to start: /apriltag must match /v2.');
    process.exit(1);
  }
  const server = http.createServer(createCandidateHandler(mounts));
  server.listen(port, host, () => {
    console.log(`v2 candidate lab at http://${host}:${port}/`);
    for (const mount of mounts) console.log(`${mount.prefix} → ${mount.root}`);
    console.log('Quest minimal:  https://lab.ole.icu/v2/');
    console.log('Quest testing:  https://lab.ole.icu/v2/examples/testing.html');
    if (mounts.some((m) => m.prefix === '/toolbox')) {
      console.log('Quest toolbox:  https://lab.ole.icu/toolbox/examples/quest.html');
    }
    if (mounts.some((m) => m.prefix === '/core-v014')) {
      console.log('Comparison core: https://lab.ole.icu/core-v014/examples/minimal.html');
    }
    if (mounts.some((m) => m.prefix === '/ref')) {
      console.log('v1.9.0 app:     https://lab.ole.icu/ref/examples/quest.html');
    }
  });
}
