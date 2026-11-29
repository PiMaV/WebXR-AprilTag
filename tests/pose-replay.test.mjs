import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {associateAnchorCapture} from '../src/anchor-audit.mjs';
import {solveSingleTagPose} from '../src/rig.mjs';
import {cvToGL,product} from '../src/runtime.mjs';
import {evaluateMotionGate,resolveCameraInL,viewerVelocityAt} from '../src/motion-guard.mjs';
import {CARRIED_MOTION_GATE_DEFAULTS} from '../src/motion-guard.mjs';
import {
  QUEST_SCAN_STATIC_LIMITS,
  createTagInLTracker,
  questScanGateOptions,
  resolveUnassignedTagPose,
} from '../src/tag-in-l.mjs';
import {EXPECTED,REFERENCE_FUNCTION_SOURCE,REFERENCE_NEEDLES,SOURCE} from './fixtures/quest-v190-pose-reference.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const I=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
const ctx={sessionId:'replay',spaceEpoch:1};
const profile={id:'profile-replay',timeOffsetMs:0,viewerFromCameraGL:I.slice()};
const K={width:1280,height:1080,fx:900,fy:900,cx:640,cy:540,k1:0};

function extractFunction(source,name){
  const start=source.indexOf(`function ${name}(`);
  assert.ok(start>=0,`missing function ${name}`);
  const paren=source.indexOf(')',start);
  const i=source.indexOf('{',paren);
  let depth=0;
  for(let j=i;j<source.length;j++){
    const c=source[j];
    if(c==='{')depth++;
    else if(c==='}'){
      depth--;
      if(depth===0)return source.slice(start,j+1);
    }
  }
  throw new Error(`unclosed ${name}`);
}

function normalize(src){
  return src.replace(/\s+/g,' ').trim();
}

function historyAround(t){
  const rows=[];
  for(let dt=-200;dt<=200;dt+=20){
    rows.push({
      xrRafTimeMs:t+dt,
      sessionId:ctx.sessionId,
      spaceEpoch:ctx.spaceEpoch,
      emulatedPosition:false,
      anchorTrackingState:'tracking',
      worldFromViewer:I.slice(),
      worldFromAnchor:I.slice(),
    });
  }
  return rows;
}

function sampleAt(perfMs,captureTime){
  return {
    submittedAtPerformanceMs:perfMs,
    context:ctx,
    videoFrameMetadata:{captureTime},
    settings:{experimentalCalibration:{id:profile.id}},
    frameEvidence:{fresh:true},
    serial:1,
    decimate:2,
  };
}

function detection(id,{rmsPx,t}){
  return {
    id,
    pose:{R:[[1,0,0],[0,1,0],[0,0,1]],t},
    rmsPx,
    minEdgePx:40,
    areaPx:1600,
    edgeMm:20,
    cosView:0.9,
    depthM:t[2],
    corners:[[0,0],[10,0],[10,10],[0,10]],
  };
}

function observationOf(raws){
  return {cameraModel:K,tags:[],tools:[],unassignedDetections:raws};
}

function loadOriginal(){
  const original=new Function('solveSingleTagPose',`${REFERENCE_FUNCTION_SOURCE}\nreturn resolveUnassignedTagPose;`)(solveSingleTagPose);
  return original;
}

function referencePose(original,raw,history,sample,assoc,observation){
  const cam=resolveCameraInL(observation,assoc,{allowOpticalBridge:true,perimeterLandmarks:[],anchorCorrection:null});
  const velocity=viewerVelocityAt(history,assoc.targetXrTimeMs,sample.context);
  const staticGate=evaluateMotionGate(velocity,{source:cam.source},QUEST_SCAN_STATIC_LIMITS);
  const carriedGate=evaluateMotionGate(velocity,{source:cam.source},CARRIED_MOTION_GATE_DEFAULTS);
  const opts=questScanGateOptions({
    farMode:false,
    steadyBoost:true,
    relaxFocusGates:false,
    generic:true,
    perimeter:false,
    staticConfidence:staticGate.confidence,
    carriedConfidence:carriedGate.confidence,
  });
  const solved=original(raw,K,opts);
  const librarySolved=resolveUnassignedTagPose(raw,K,opts);
  assert.equal(librarySolved===null,solved===null);
  if(solved)assert.equal(librarySolved.rmsPx,solved.rmsPx);
  return {
    cam,
    poseL:solved?product(cam.lFromCamera,cvToGL(solved.pose)):null,
    rejected:solved===null,
    referenceRmsPx:librarySolved?librarySolved.rmsPx:null,
  };
}

test('resolveUnassignedTagPose matches the Quest v1.9.0 reference function',()=>{
  assert.equal(SOURCE.commit,'11064e1d3bf859849861f177cec0ba5480d2c6cb');
  assert.equal(SOURCE.revision,'v1.9.0');
  const lib=fs.readFileSync(path.join(root,'src/tag-in-l.mjs'),'utf8');
  const fixtureText=fs.readFileSync(new URL('./fixtures/quest-v190-pose-reference.mjs',import.meta.url),'utf8');
  const originalSrc=extractFunction(REFERENCE_FUNCTION_SOURCE,'resolveUnassignedTagPose');
  const copySrc=extractFunction(lib,'resolveUnassignedTagPose');
  assert.equal(normalize(copySrc),normalize(originalSrc));
  for(const needle of REFERENCE_NEEDLES){
    assert.ok(fixtureText.includes(needle),`fixture missing ${needle}`);
    assert.ok(lib.includes(needle),`library missing ${needle}`);
  }
});

test('same profile and anchor history: pose, time, reject, and reacquire match the reference path',()=>{
  const original=loadOriginal();
  const tracker=createTagInLTracker();
  const frames=[
    {capture:10_000,perf:10_050,rms:0.4,t:[0.20,0.00,0.50]},
    {capture:10_400,perf:10_450,rms:9,t:[0.22,0.01,0.48]},
    {capture:13_000,perf:13_050,rms:0.35,t:[0.25,-0.02,0.55]},
  ];
  assert.equal(frames.length,EXPECTED.length);
  for(let i=0;i<frames.length;i++){
    const frame=frames[i];
    const expected=EXPECTED[i];
    assert.equal(frame.capture,expected.capture);
    assert.equal(frame.perf,expected.perf);
    const history=historyAround(frame.capture);
    const sample=sampleAt(frame.perf,frame.capture);
    const now=frame.perf+20;
    const assoc=associateAnchorCapture(history,sample,profile,now);
    assert.ok(assoc,`association failed at ${frame.capture}`);
    const raw=detection(300,{rmsPx:frame.rms,t:frame.t});
    const observation=observationOf([raw]);
    const ref=referencePose(original,raw,history,sample,assoc,observation);
    const measured=tracker.measure({
      observation,sample,assoc,history,
      rigKey:'a4',
      quality:{tier:'crisp',longRangeActive:false},
      hasActiveMovableTag:false,
    });
    const tag=measured.tags.find(t=>t.tagId===300);
    assert.ok(tag);
    assert.equal(tag.measuredAtMs,sample.submittedAtPerformanceMs);
    assert.equal(tag.measuredAtMs,expected.measuredAtMs);
    assert.equal(tag.xrTimeMs,assoc.targetXrTimeMs);
    assert.equal(tag.xrTimeMs,expected.xrTimeMs);
    assert.equal(tag.validity,expected.validity);
    assert.equal(tag.valid,expected.valid);
    assert.equal(tag.reason,expected.reason);
    assert.equal(ref.referenceRmsPx,expected.referenceRmsPx);
    if(expected.validity==='rejected'){
      assert.equal(ref.rejected,true);
      assert.equal(tag.poseL,null);
      assert.equal(expected.poseL,null);
    }else{
      assert.equal(ref.rejected,false);
      assert.deepEqual(tag.poseL,ref.poseL);
      assert.deepEqual(tag.poseL,expected.poseL);
    }
  }
});
