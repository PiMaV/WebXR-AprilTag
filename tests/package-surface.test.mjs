import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

test('prepared package identity', () => {
  assert.equal(pkg.name, '@pimav/webxr-apriltag');
  assert.equal(pkg.version, '2.0.0');
  assert.equal(pkg.private, true);
  assert.equal(pkg.types, './types/index.d.ts');
  assert.equal(pkg.exports['.'].import, './src/index.mjs');
  assert.equal(pkg.exports['./detector-worker.js'], './src/detector-worker.js');
  assert.equal('createPerimeterFence' in (pkg.exports), false);
  assert.equal(pkg.exports['./perimeter'], undefined);
  assert.equal(pkg.exports['./three'], undefined);
  assert.equal(pkg.exports['./scan'], undefined);
});

test('runtime entry matches the public pose API and omits toolbox modules', async () => {
  const lib = await import(new URL('../src/index.mjs', import.meta.url));
  assert.equal(lib.LIBRARY_VERSION, '2.0.0');
  assert.equal(lib.LIBRARY_BUILD, 'release');
  assert.equal(lib.APP_VERSION_LABEL, 'v2.0.0');
  assert.equal(typeof lib.createTagInLTracker, 'function');
  assert.equal(typeof lib.createScanPolicy, 'function');
  for (const name of [
    'createPerimeterFence',
    'createToolScan',
    'createPathTubeMesh',
    'createTagHandCoupler',
    'fuseCommittedTrailSegment',
    'createTagRestState',
  ]) {
    assert.equal(Object.hasOwn(lib, name), false, name);
  }
});

test('public types name the tracker and not the toolbox', () => {
  const dts = fs.readFileSync(path.join(root, 'types/index.d.ts'), 'utf8');
  assert.match(dts, /createTagInLTracker/);
  assert.match(dts, /createScanPolicy/);
  assert.doesNotMatch(dts, /createPerimeterFence/);
  assert.doesNotMatch(dts, /createToolScan/);
  assert.doesNotMatch(dts, /from '\.\/tool-scan\.js'/);
  assert.doesNotMatch(dts, /from '\.\/perimeter-fence\.js'/);
  assert.doesNotMatch(dts, /from '\.\/extras\.js'/);
  assert.equal(fs.existsSync(path.join(root, 'types/extras.d.ts')), false);
  assert.equal(fs.existsSync(path.join(root, 'types/perimeter-fence.d.ts')), false);
});

test('packed runtime assets and the saved profile key stay in place', () => {
  for (const rel of [
    'src/index.mjs',
    'src/detector-worker.js',
    'src/tag-in-l.mjs',
    'src/scan-policy.mjs',
    'vendor/apriltag/apriltag_wasm.js',
    'vendor/apriltag/apriltag_wasm.wasm',
    'rigs/ms-qr-main-l.json',
    'rigs/ms-qr-tablet-l.json',
    'examples/minimal.html',
    'examples/minimal.mjs',
    'examples/target.html',
    'print/sheet_A4_eb_mess_icu_en_full_pieces_print.pdf',
  ]) {
    assert.ok(fs.existsSync(path.join(root, rel)), rel);
    const covered = pkg.files.some((entry) => rel === entry || rel.startsWith(`${entry}/`));
    assert.equal(covered, true, `${rel} is outside package.json files`);
  }
  const profile = fs.readFileSync(path.join(root, 'src/profile.mjs'), 'utf8');
  assert.match(profile, /webxr-apriltag\/v1\//);
  assert.match(profile, /PROFILE_SCHEMA/);
  assert.match(profile, /CALIBRATION_SOLVER_VERSION/);
  assert.match(profile, /PIPELINE/);
});
