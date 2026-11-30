// Reference extract for the pose replay.
// Source: Quest3-WebXR-AprilTag examples/quest.mjs
// Commit: 11064e1d3bf859849861f177cec0ba5480d2c6cb (v1.9.0)
// The function text is resolveUnassignedTagPose from that file.
// The needles are the scan-gate expressions that file contained and that this library still carries.
// EXPECTED is the pose, measurement time, aligned XR time, and validity of the three replay frames.

export const SOURCE = Object.freeze({
  repository: 'Quest3-WebXR-AprilTag',
  path: 'examples/quest.mjs',
  commit: '11064e1d3bf859849861f177cec0ba5480d2c6cb',
  revision: 'v1.9.0',
});

export const REFERENCE_NEEDLES = Object.freeze([
  'xrSteadyAngDegPerSec:15',
  'minEdgePx:farMode?9:(steadyBoost?10:11)',
  'softFallbackMaxRms:relaxFocusGates?2.4:0.55',
  'minCosView:relaxFocusGates?0.22:0.30',
]);

/** Rate expressions from the same quest.mjs. Variable names are the reference's, not the library's. */
export const REFERENCE_RATE_SOURCES = Object.freeze([
  "const effMaxHz=focusRois?60:(focusPlan.isBackgroundSweep?60:(activeMoving?30:(fast?Math.max(12,q.scanMaxHz):5)));",
  "const effDecimate=focusRois?2:(focusPlan.isBackgroundSweep?focusPlan.sweepDecimate:(focusPlan.skipReason==='crowd-wide'?2:(activeMoving?3:(fast?q.scanDecimate:1))));",
]);

export const REFERENCE_FUNCTION_SOURCE = `function resolveUnassignedTagPose(raw,K,{minEdgePx=10,minAreaPx=100,maxRmsPx=1.5,minCosView=0,maxDepthM=Infinity,scaleRmsFactor=0,softFallbackMaxRms=0.55}={}){
  const capRms=scaleRmsFactor>0?Math.min(maxRmsPx,Math.max(0.50,minEdgePx*scaleRmsFactor)):maxRmsPx;
  const effMaxRms=raw.softFallback?Math.min(capRms,softFallbackMaxRms):capRms;
  if(raw.pose&&Number.isFinite(raw.rmsPx)&&Number.isFinite(raw.minEdgePx)&&Number.isFinite(raw.edgeMm)){
    const effRmsLimit=scaleRmsFactor>0
      ?Math.min(maxRmsPx,Math.max(0.50,raw.minEdgePx*scaleRmsFactor),raw.softFallback?softFallbackMaxRms:Infinity)
      :effMaxRms;
    const cosView=Number.isFinite(raw.cosView)?raw.cosView:1;
    const depthM=Number.isFinite(raw.depthM)?raw.depthM:(raw.pose.t?.[2]??0);
    if(
      raw.minEdgePx<minEdgePx||
      (Number.isFinite(raw.areaPx)&&raw.areaPx<minAreaPx)||
      raw.rmsPx>effRmsLimit||
      cosView<minCosView||
      depthM>maxDepthM
    ){
      return null;
    }
    return {edgeMm:raw.edgeMm,pose:raw.pose,corners:raw.corners,minEdgePx:raw.minEdgePx,rmsPx:raw.rmsPx,cosView,depthM,softFallback:Boolean(raw.softFallback)};
  }
  if(raw.workerSolved)return null;
  const solved=solveSingleTagPose(raw,K,{minEdgePx,minAreaPx,maxRmsPx,minCosView,maxDepthM});
  if(!solved)return null;
  const solvedRmsLimit=scaleRmsFactor>0
    ?Math.min(maxRmsPx,Math.max(0.50,solved.minEdgePx*scaleRmsFactor),raw.softFallback?softFallbackMaxRms:Infinity)
    :effMaxRms;
  if(solved.rmsPx>solvedRmsLimit)return null;
  return {...solved,softFallback:Boolean(raw.softFallback)};
}`;

export const EXPECTED = Object.freeze([
  {
    capture: 10000,
    perf: 10050,
    validity: 'accepted',
    reason: null,
    valid: true,
    measuredAtMs: 10050,
    xrTimeMs: 10000,
    referenceRmsPx: 0.4,
    poseL: Object.freeze([1, 0, 0, 0, 0, -1, 0, 0, 0, 0, -1, 0, 0.2, 0, -0.5, 1]),
  },
  {
    capture: 10400,
    perf: 10450,
    validity: 'rejected',
    reason: 'rms',
    valid: false,
    measuredAtMs: 10450,
    xrTimeMs: 10400,
    referenceRmsPx: null,
    poseL: null,
  },
  {
    capture: 13000,
    perf: 13050,
    validity: 'reacquired',
    reason: null,
    valid: true,
    measuredAtMs: 13050,
    xrTimeMs: 13000,
    referenceRmsPx: 0.35,
    poseL: Object.freeze([1, 0, 0, 0, 0, -1, 0, 0, 0, 0, -1, 0, 0.25, 0.02, -0.55, 1]),
  },
]);
