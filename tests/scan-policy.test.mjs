import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createScanPolicy} from '../src/scan-policy.mjs';
import {REFERENCE_RATE_SOURCES, SOURCE} from './fixtures/quest-v190-pose-reference.mjs';

const I=[1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
const K={width:1280, height:1080, fx:900, fy:900, cx:640, cy:540, k1:0};
const profile={id:'scan', viewerFromCameraGL:I.slice(), timeOffsetMs:0};
const quality={longRangeActive:false, tier:'fluid', scanDecimate:2, scanMaxHz:12, detectMode:'two-stage'};

function poseAt(x, y, z){
  const m=I.slice();
  m[12]=x; m[13]=y; m[14]=z;
  return m;
}

function historyAt(t){
  return [{
    xrRafTimeMs:t,
    emulatedPosition:false,
    worldFromAnchor:I.slice(),
    worldFromViewer:I.slice(),
    sessionId:'s',
    spaceEpoch:1,
  }];
}

function referenceRates(plan, {fast, activeMoving, quality:q}){
  const focusRois=plan.focusRois ?? plan.rois;
  const decimate=focusRois ? 2 : (plan.isBackgroundSweep ? plan.sweepDecimate : (plan.skipReason === 'crowd-wide' ? 2 : (activeMoving ? 3 : (fast ? q.scanDecimate : 1))));
  const maxHz=focusRois ? 60 : (plan.isBackgroundSweep ? 60 : (activeMoving ? 30 : (fast ? Math.max(12, q.scanMaxHz) : 5)));
  return {decimate, maxHz};
}

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('scan rates match the Quest reference formula', () => {
  assert.equal(SOURCE.commit, '11064e1d3bf859849861f177cec0ba5480d2c6cb');
  const fixture=fs.readFileSync(new URL('./fixtures/quest-v190-pose-reference.mjs', import.meta.url), 'utf8');
  for (const line of REFERENCE_RATE_SOURCES) assert.ok(fixture.includes(line), line);
  const lib=fs.readFileSync(path.join(root, 'src/scan-policy.mjs'), 'utf8');
  assert.ok(lib.includes('const maxHz=focusRois ? 60 : (plan.isBackgroundSweep ? 60 : (activeMoving ? 30 : (fast ? Math.max(12, quality.scanMaxHz) : 5)));'));
});

test('scan cycle: search, find, move, occlude, refind', () => {
  const scan=createScanPolicy();
  const base={
    stage:'scan', profile, history:historyAt(1000), nowMs:5_000, xrTimeMs:1000,
    quality, fastScan:true, cameraModel:K, headAngDegPerSec:0,
  };
  const searching=scan.settings(base);
  assert.equal(searching.mode, 'wide');
  assert.equal(searching.focusRois, undefined);
  assert.equal(searching.maxHz, 12);
  assert.equal(searching.decimate, 2);
  assert.deepEqual(referenceRates(searching, {fast:true, activeMoving:false, quality}), {decimate:searching.decimate, maxHz:searching.maxHz});

  scan.noteMeasurement({
    tagId:300, poseL:poseAt(0, 0, -0.8), apparentEdgePx:48, speedMps:0.05, moving:true, visible:true,
  }, 5_000);
  const found=scan.settings({...base, nowMs:5_020});
  assert.equal(found.mode, 'single-focus');
  assert.equal(found.maxHz, 60);
  assert.equal(found.decimate, 2);
  assert.equal(found.focusRois.length, 1);
  assert.deepEqual(found.focusTagIds, [300]);

  scan.noteMeasurement({
    tagId:300, poseL:poseAt(0.04, 0.02, -0.75), apparentEdgePx:46, speedMps:0.8, moving:true, visible:true,
  }, 5_080);
  const moving=scan.settings({...base, nowMs:5_080, xrTimeMs:1080, history:historyAt(1080)});
  assert.equal(moving.mode, 'single-focus');
  assert.equal(moving.maxHz, 60);
  assert.equal(moving.decimate, 2);
  assert.ok(moving.focusRois[0][2] > moving.focusRois[0][0]);

  const miss=foundSample();
  for(let i=0; i<3; i++){
    scan.noteObservation({
      observation:{unassignedDetections:[]},
      sample:miss,
      nowMs:5_100 + i * 30,
      scanning:true,
    });
  }
  const hidden=scan.settings({...base, nowMs:5_200, xrTimeMs:1200, history:historyAt(1200)});
  assert.equal(hidden.focusRois, undefined);
  assert.equal(hidden.maxHz, 60);
  assert.equal(hidden.decimate, 3);
  assert.equal(hidden.skipReason, 'partial-miss-recovery');

  scan.noteObservation({
    observation:{unassignedDetections:[{id:300}]},
    sample:{...miss, focusHit:true},
    nowMs:5_260,
    scanning:true,
  });
  scan.noteMeasurement({
    tagId:300, poseL:poseAt(0.01, 0, -0.7), apparentEdgePx:50, speedMps:0.2, moving:true, visible:true,
  }, 5_260);
  const again=scan.settings({...base, nowMs:5_260, xrTimeMs:1260, history:historyAt(1260)});
  assert.equal(again.mode, 'single-focus');
  assert.equal(again.isBackgroundSweep, false);
  assert.equal(again.maxHz, 60);
  assert.equal(again.decimate, 2);
  assert.equal(again.focusRois.length, 1);
});

function foundSample(){
  return {
    focusRoiCount:1,
    focusHit:true,
    detectMs:8,
    settings:{focusMode:'single-focus', focusTagIds:[300], focusIsBackgroundSweep:false},
  };
}

test("captureProfile 'max' removes the submit ceiling and both profiles keep all 7 co-located in-cone tags in a Cluster-ROI", () => {
  const offsets=[
    [-0.08, -0.04], [0, -0.04], [0.08, -0.04],
    [-0.12, 0.04], [-0.04, 0.04], [0.04, 0.04], [0.12, 0.04],
  ];
  const run=(extra)=>{
    const scan=createScanPolicy();
    const base={
      stage:'scan', profile, history:historyAt(1000), nowMs:5_000, xrTimeMs:1000,
      quality, fastScan:true, cameraModel:K, headAngDegPerSec:0, recordAll:true, ...extra,
    };
    offsets.forEach(([x, y], i)=>scan.noteMeasurement({
      tagId:300+i, poseL:poseAt(x, y, -0.9), apparentEdgePx:18, speedMps:0.05, moving:true, visible:true,
    }, 5_000));
    scan.settings(base);
    return scan.settings({...base, nowMs:5_020});
  };
  const balanced=run({});
  const max=run({captureProfile:'max'});
  assert.equal(max.maxHz, 0);
  assert.notEqual(balanced.maxHz, 0);
  assert.equal((balanced.focusTagIds||[]).length, 7);
  assert.equal((max.focusTagIds||[]).length, 7);
  assert.equal(max.focusRois.length, 1);
  assert.equal(max.focusMinTagEdgePx, 18);
});
