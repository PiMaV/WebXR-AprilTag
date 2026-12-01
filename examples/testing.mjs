import * as THREE from '../vendor/three/three.module.js';
import {
  APP_VERSION_LABEL,
  associateAnchorCapture,
  createCalibrationAssistant,
  createFocusScheduler,
  createLAnchorController,
  createObservationBuffer,
  createReferenceCamera,
  createScanPolicy,
  createTagInLTracker,
  createTagMotionPredictor,
  cvToGL,
  deviceIdentity,
  nextExitHold,
  poseAt,
  product,
  xrExitPressed,
} from '../src/index.mjs';

const $ = (id) => document.getElementById(id);
const setStatus = (msg) => {
  $('status').textContent = `${APP_VERSION_LABEL} · ${msg}`;
};

const WINDOW_MS = 2000;
const SPARK_INTERVAL_MS = 100;
const SPARK_CAPACITY = 100; // 10 s @ 10 Hz
const HUD_REDRAW_MS = 100;
const DISPLAY_LAG_MS = 28;
const DISPLAY_PREDICT = Object.freeze({ minLeadSec: -0.05 });

const TAG_PALETTE = [
  '#38bdf8', '#4ade80', '#f472b6', '#fbbf24',
  '#a78bfa', '#fb923c', '#2dd4bf', '#f87171',
  '#c084fc', '#a3e635',
];
const colorForTag = (id) => TAG_PALETTE[Math.abs(id) % TAG_PALETTE.length];

function percentile(values, p) {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const idx = Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1))));
  return s[idx];
}

// 1. Load physical L-angle rigs.
const [rigA4, rigTablet] = await Promise.all([
  fetch(new URL('../rigs/ms-qr-main-l.json', import.meta.url)).then((r) => r.json()),
  fetch(new URL('../rigs/ms-qr-tablet-l.json', import.meta.url)).then((r) => r.json()),
]);
let rig = $('rigSelect').value === 'tablet' ? rigTablet : rigA4;
const rigTagIds = () => rig.tools[0].tags.map((t) => t.id);

// 2. Three.js WebXR scene.
const renderer = new THREE.WebGLRenderer({ canvas: $('canvas'), alpha: true, antialias: true, powerPreference: 'high-performance' });
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local');
renderer.setSize(innerWidth, innerHeight);
addEventListener('resize', () => renderer.setSize(innerWidth, innerHeight));

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 40);
const root = new THREE.Group();
root.matrixAutoUpdate = false;
root.visible = false;
scene.add(root);
root.add(new THREE.AxesHelper(0.15));

const looseGroup = new THREE.Group();
root.add(looseGroup);
const looseMeshes = new Map();

function ensureOutline(tagId, edgeMm = 20) {
  let group = looseMeshes.get(tagId);
  if (group) return group;
  const size = edgeMm / 1000;
  const stroke = Math.max(0.0022, size * 0.14);
  group = new THREE.Group();
  group.matrixAutoUpdate = false;
  const material = new THREE.MeshBasicMaterial({ color: colorForTag(tagId), side: THREE.DoubleSide });
  const bars = [
    [size + stroke, stroke, 0, -size / 2],
    [size + stroke, stroke, 0, size / 2],
    [stroke, size + stroke, -size / 2, 0],
    [stroke, size + stroke, size / 2, 0],
  ];
  for (const [w, h, x, y] of bars) {
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    bar.position.set(x, y, 0);
    group.add(bar);
  }
  looseGroup.add(group);
  looseMeshes.set(tagId, group);
  return group;
}

// 3. Head-locked 3D Oscilloscope HUD (status card pre-lock, oscilloscope post-lock).
const hudRig = new THREE.Group();
hudRig.visible = false;
scene.add(hudRig);
const _viewerMat4 = new THREE.Matrix4();

const hudCanvas = document.createElement('canvas');
hudCanvas.width = 1120;
hudCanvas.height = 560;
const hudCtx = hudCanvas.getContext('2d');
const hudTex = new THREE.CanvasTexture(hudCanvas);
hudTex.generateMipmaps = false;
hudTex.minFilter = THREE.LinearFilter;
hudTex.magFilter = THREE.LinearFilter;
hudTex.colorSpace = THREE.SRGBColorSpace;

const hudCard = new THREE.Mesh(
  new THREE.PlaneGeometry(0.56, 0.28),
  new THREE.MeshBasicMaterial({ map: hudTex, transparent: true, depthTest: false, depthWrite: false }),
);
hudCard.position.set(0, -0.15, -1.0);
hudCard.lookAt(0, 0, 0);
hudCard.renderOrder = 999;
hudRig.add(hudCard);

function roundPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

// 4. Tracking + A/B Telemetry state.
const tagPredictor = createTagMotionPredictor();
const scanNew = createScanPolicy();
const legacyScheduler = createFocusScheduler({
  maxForegroundTags: 5,
  maxTotalAreaFrac: 0.52,
  clusterMergeGapPx: 16,
  clusterOverheadRatio: null,
});
const obsBuffer = createObservationBuffer({ maxAgeMs: 650, maxItems: 16 });
const tagInL = createTagInLTracker();

const urlMode = new URLSearchParams(location.search).get('mode');
if (urlMode === 'legacy' || urlMode === 'new') $('modeSelect').value = urlMode;
let abMode = $('modeSelect').value === 'legacy' ? 'legacy' : 'new';

let session = null;
let space = null;
let sessionId = null;
let sessionCount = 0;
let epoch = 0;
let profile = null;
let assistant = null;
let history = [];
let forceRecalibrate = false;
let exitHold = { sinceMs: null, progress: 0, fire: false };
let cameraPermState = 'unknown';
let seenRefTags = 0;
let lastObsAt = 0;
let lastCameraModel = null;
let lastHudDrawAt = 0;
let statusCardKey = '';

// Per-mode live telemetry windows (reset cleanly on A/B switch)
let modeStartedAt = 0;
let lastSparkAt = 0;
let lastTelemetry = { mode: 'wide', roiCount: 0, focusHit: false, detectMs: 0, decimate: 2 };
const frameWindow = []; // { t, detectMs, roiCount, focusHit, mode }
const tagTracks = new Map(); // tagId -> { stamps: number[], lastSeenAt, edgePx, posL, speedMps, lastGapMs }
const sparkHistory = []; // { t, abMode, minHz, medHz, detectMs, switched }
const abSnapshots = { new: null, legacy: null };
const exportLog = [];

function computeModeSnapshot(now) {
  const elapsedSec = Math.max(0.5, Math.min(WINDOW_MS / 1000, (now - modeStartedAt) / 1000));
  while (frameWindow.length && now - frameWindow[0].t > WINDOW_MS) frameWindow.shift();
  const camHz = frameWindow.length / elapsedSec;
  const detectVals = frameWindow.map((f) => f.detectMs).filter(Number.isFinite);
  const roiVals = frameWindow.map((f) => f.roiCount).filter(Number.isFinite);
  const detectP50 = percentile(detectVals, 0.5);
  const detectP95 = percentile(detectVals, 0.95);
  const roiMed = percentile(roiVals, 0.5);
  const focusHits = frameWindow.filter((f) => f.focusHit).length;
  const focusHitPct = frameWindow.length ? (focusHits / frameWindow.length) * 100 : 0;

  const perTag = [];
  for (const [tagId, tr] of tagTracks) {
    while (tr.stamps.length && now - tr.stamps[0] > WINDOW_MS) tr.stamps.shift();
    if (now - tr.lastSeenAt > 1500 && tr.stamps.length === 0) continue;
    const hz = tr.stamps.length / elapsedSec;
    perTag.push({
      tagId,
      hz,
      edgePx: tr.edgePx,
      gapMs: tr.lastGapMs,
      ageMs: now - tr.lastSeenAt,
    });
  }
  perTag.sort((a, b) => a.tagId - b.tagId);
  const hzVals = perTag.map((t) => t.hz);
  const minHz = hzVals.length ? Math.min(...hzVals) : 0;
  const maxHz = hzVals.length ? Math.max(...hzVals) : 0;
  const medHz = percentile(hzVals, 0.5);
  const parityPct = maxHz > 0 ? (minHz / maxHz) * 100 : 100;

  return {
    abMode,
    durationSec: (now - modeStartedAt) / 1000,
    tagCount: perTag.length,
    camHz,
    detectP50,
    detectP95,
    roiMed,
    focusHitPct,
    minHz,
    medHz,
    maxHz,
    parityPct,
    perTag,
  };
}

function resetModeWindow(now, recordPrevious = true) {
  if (recordPrevious && modeStartedAt > 0 && now - modeStartedAt >= 2000) {
    const snap = computeModeSnapshot(now);
    if (snap.tagCount > 0 || frameWindow.length > 5) {
      abSnapshots[abMode] = snap;
      exportLog.push({ timestamp: new Date().toISOString(), ...snap });
      $('exportJson').disabled = false;
      renderPageSummary();
    }
  }
  modeStartedAt = now;
  frameWindow.length = 0;
  for (const tr of tagTracks.values()) tr.stamps.length = 0;
  legacyScheduler.reset();
}

function toggleAbMode(now) {
  resetModeWindow(now, true);
  abMode = abMode === 'new' ? 'legacy' : 'new';
  $('modeSelect').value = abMode;
  sparkHistory.push({ t: now, abMode, minHz: 0, medHz: 0, detectMs: 0, switched: true });
  if (sparkHistory.length > SPARK_CAPACITY) sparkHistory.shift();
  setStatus(`Switched A/B mode → ${abMode.toUpperCase()}`);
}

function renderPageSummary() {
  const lines = [];
  for (const key of ['legacy', 'new']) {
    const s = abSnapshots[key];
    if (!s) continue;
    lines.push(
      `${key.toUpperCase().padEnd(6)} (${s.durationSec.toFixed(1)}s, ${s.tagCount} tags): ` +
      `med ${s.medHz.toFixed(1)} Hz · min ${s.minHz.toFixed(1)} Hz · parity ${s.parityPct.toFixed(0)}% · ` +
      `detect p50 ${s.detectP50.toFixed(1)} ms (p95 ${s.detectP95.toFixed(1)} ms) · ROIs ${s.roiMed.toFixed(0)}`,
    );
  }
  if (abSnapshots.legacy && abSnapshots.new && abSnapshots.legacy.medHz > 0) {
    const gain = ((abSnapshots.new.medHz - abSnapshots.legacy.medHz) / abSnapshots.legacy.medHz) * 100;
    const minGain = abSnapshots.legacy.minHz > 0
      ? ((abSnapshots.new.minHz - abSnapshots.legacy.minHz) / abSnapshots.legacy.minHz) * 100
      : 0;
    lines.push(`DELTA  med ${gain >= 0 ? '+' : ''}${gain.toFixed(0)}% · min ${minGain >= 0 ? '+' : ''}${minGain.toFixed(0)}%`);
  }
  const el = $('summary');
  el.hidden = lines.length === 0;
  el.textContent = lines.join('\n');
}

function clearLooseTags() {
  for (const g of looseMeshes.values()) looseGroup.remove(g);
  looseMeshes.clear();
  tagTracks.clear();
  frameWindow.length = 0;
  sparkHistory.length = 0;
  tagPredictor.reset();
  scanNew.reset();
  legacyScheduler.reset();
}

function drawPredictedTags(xrTimeMs, now) {
  for (const [tagId, group] of looseMeshes) {
    const tr = tagTracks.get(tagId);
    if (!tr || now - tr.lastSeenAt > 950) {
      group.visible = false;
      continue;
    }
    const pose = Number.isFinite(xrTimeMs)
      ? tagPredictor.predict(tagId, xrTimeMs - DISPLAY_LAG_MS, DISPLAY_PREDICT)
      : null;
    if (!pose) {
      group.visible = false;
      continue;
    }
    group.visible = true;
    group.matrix.fromArray(pose);
    group.matrixWorldNeedsUpdate = true;
  }
}

// 5. Build settings for NEW vs LEGACY A/B mode.
function buildScanSettings(stage, now) {
  const quality = { longRangeActive: false, tier: 'fluid', scanDecimate: 2, scanMaxHz: 12, detectMode: 'two-stage' };
  const xrTimeMs = history.at(-1)?.xrRafTimeMs ?? null;
  if (stage !== 'scan' || abMode === 'new') {
    return scanNew.settings({
      stage,
      profile,
      rigTagIds: rigTagIds(),
      history,
      nowMs: now,
      xrTimeMs,
      cameraModel: lastCameraModel,
      fastScan: stage === 'scan',
      captureProfile: 'max',
      quality,
    });
  }

  // LEGACY A/B emulation: old maxForegroundTags=5, no cluster merging, 4-ROI truncation, no minTagEdgePx protection.
  const latest = history.at(-1);
  if (!profile?.viewerFromCameraGL || !lastCameraModel || !latest?.worldFromAnchor || !latest?.worldFromViewer) {
    return {
      decimate: 2, maxHz: 0, detectMode: 'two-stage', trackRefIds: null, solveUnassigned: Boolean(profile),
      focusMode: 'wide', focusTagIds: [], focusIsBackgroundSweep: false, focusSkipReason: 'no-xr-pose',
    };
  }
  const tRoi = Number.isFinite(xrTimeMs) ? xrTimeMs + (profile.timeOffsetMs ?? -45) : null;
  let viewerAtRoi = latest.worldFromViewer;
  if (tRoi != null) {
    try { viewerAtRoi = poseAt(history, tRoi) || viewerAtRoi; } catch { /* use latest */ }
  }
  const candidates = [];
  for (const [tagId, tr] of tagTracks) {
    if (!tr.posL || now - tr.lastSeenAt > 1800) continue;
    const edgePx = Number.isFinite(tr.edgePx) ? tr.edgePx : 24;
    candidates.push({
      tagId,
      pos: tr.posL,
      halfPx: Math.min(220, Math.max(90, Math.round(edgePx * 3.5))),
      moving: true,
      recording: false,
      locked: false,
      speedMps: tr.speedMps ?? 0,
      lastOpticalAtMs: tr.lastSeenAt,
      apparentEdgePx: edgePx,
      maxDistM: 1.85,
    });
  }
  const plan = legacyScheduler.plan({
    candidates,
    worldFromAnchor: latest.worldFromAnchor,
    worldFromViewer: viewerAtRoi,
    viewerFromCameraGL: profile.viewerFromCameraGL,
    K: lastCameraModel,
    width: lastCameraModel.width,
    height: lastCameraModel.height,
    nowMs: now,
    recentDetectMs: lastTelemetry.detectMs || 15,
    maxForegroundTags: 5,
  });
  const focusRois = plan.rois ? plan.rois.slice(0, 4) : undefined;
  const decimate = focusRois ? 2 : (plan.isBackgroundSweep ? plan.sweepDecimate : (plan.skipReason === 'crowd-wide' ? 2 : 3));
  return {
    decimate,
    maxHz: 0,
    detectMode: 'two-stage',
    trackRefIds: null,
    solveUnassigned: true,
    focusRois,
    ...(focusRois ? { focusSpeedFirst: plan.speedFirst, focusFallbackDecimate: 3 } : null),
    focusMode: plan.mode,
    focusTagIds: plan.tagIds || [],
    focusIsBackgroundSweep: Boolean(plan.isBackgroundSweep),
    focusSkipReason: plan.skipReason || null,
  };
}

// 6. Camera & Anchor controllers.
const context = () => ({ sessionId, spaceEpoch: epoch });

const capture = createReferenceCamera({
  video: $('video'),
  geometry: rig,
  getContext: context,
  getSettings: () => {
    const asPhase = assistant?.phase?.() ?? 'idle';
    const anPhase = anchor.phase();
    const stage = asPhase !== 'ready' ? 'calibrating' : ((anPhase === 'collecting' || anPhase === 'ready') ? 'locking' : 'scan');
    const decided = buildScanSettings(stage, performance.now());
    return {
      horizontalFovDeg: 65,
      printScale: 1,
      maxLongEdge: 1280,
      experimentalCalibration: profile,
      ...decided,
    };
  },
  onError: (err) => setStatus(`Camera error: ${err.message}`),
  onObservation: (observation, sample) => {
    if (!session) return;
    const now = performance.now();
    const ids = rigTagIds();
    seenRefTags = (observation.tags ?? []).filter((t) => ids.includes(t.id)).length;
    lastObsAt = now;
    if (observation.cameraModel) lastCameraModel = observation.cameraModel;
    const phaseNow = assistant?.phase?.() ?? 'idle';
    const anchorNow = anchor.phase();
    const scanning = phaseNow === 'ready' && anchorNow !== 'collecting' && anchorNow !== 'ready';

    if (scanning) {
      if (modeStartedAt === 0) modeStartedAt = now;
      const seenIds = (observation.tags ?? []).map((t) => t.id);
      const focusMode = sample?.settings?.focusMode ?? 'wide';
      const roiCount = sample?.roiCount ?? sample?.focusRoiCount ?? 0;
      const focusHit = Boolean(sample?.focusHit);
      const detectMs = Number.isFinite(sample?.detectMs) ? sample.detectMs : 0;
      lastTelemetry = {
        mode: focusMode,
        roiCount,
        focusHit,
        detectMs,
        decimate: sample?.decimate ?? 2,
      };
      frameWindow.push({ t: now, detectMs, roiCount, focusHit, mode: focusMode });
      if (abMode === 'legacy') {
        legacyScheduler.reportObservation({
          seenIds,
          focusTagIds: sample?.settings?.focusTagIds ?? [],
          isFocusFrame: Boolean(sample?.focusRoiCount > 0),
          isBackgroundSweep: Boolean(sample?.settings?.focusIsBackgroundSweep),
          focusHit,
          nowMs: now,
        });
      }
    }

    scanNew.noteObservation({ observation, sample, nowMs: now, scanning });
    assistant?.observe(observation, sample, history, now);
    if (profile) obsBuffer.push({ observation, sample });
  },
});

const anchor = createLAnchorController({
  quality: { softReject: true, maxRmsPx: 1.15 },
  onCreated: (s) => {
    obsBuffer.clear();
    modeStartedAt = performance.now();
    const spread = s.seed?.positionSpreadMm?.toFixed(1) ?? '?';
    setStatus(`Anchored (±${spread} mm) · ${abMode.toUpperCase()} active · Trigger = A/B switch`);
  },
  onEvent: (type, detail) => {
    if (type === 'anchor-tracking-lost') setStatus('Anchor tracking lost · Trigger to re-anchor');
    else if (type === 'anchor-create-failed') setStatus(`Anchor failed: ${detail.error}`);
    else if (type === 'anchor-unavailable') setStatus('WebXR Anchors unsupported in this browser.');
  },
});
anchor.setTagIds(rigTagIds());

// 7. HUD drawing: simple status card pre-lock, oscilloscope post-lock.
function drawStatusCard(title, hint, progress, accent, pulseStep = -1) {
  const p = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : null;
  const key = `${title}|${hint}|${p === null ? '' : Math.round(p * 1000)}|${accent}|${pulseStep}`;
  if (key === statusCardKey) return;
  statusCardKey = key;
  const W = hudCanvas.width;
  const H = hudCanvas.height;
  hudCtx.clearRect(0, 0, W, H);
  roundPath(hudCtx, 80, 170, W - 160, 220, 24);
  hudCtx.fillStyle = 'rgba(11, 15, 20, 0.88)';
  hudCtx.fill();
  hudCtx.strokeStyle = accent;
  hudCtx.lineWidth = 3;
  hudCtx.stroke();

  hudCtx.fillStyle = '#f8fafc';
  hudCtx.font = 'bold 34px system-ui, -apple-system, sans-serif';
  hudCtx.textBaseline = 'top';
  hudCtx.fillText(title, 114, 204, W - 228);

  hudCtx.fillStyle = '#cbd5e1';
  hudCtx.font = '25px system-ui, -apple-system, sans-serif';
  hudCtx.fillText(hint, 114, 256, W - 228);

  roundPath(hudCtx, 114, 336, W - 228, 12, 6);
  hudCtx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  hudCtx.fill();
  if (p !== null && p > 0) {
    roundPath(hudCtx, 114, 336, Math.max(12, (W - 228) * p), 12, 6);
    hudCtx.fillStyle = accent;
    hudCtx.fill();
  } else if (pulseStep >= 0) {
    const barW = Math.round((W - 228) * 0.28);
    const barX = 114 + Math.round((W - 228 - barW) * ((((pulseStep % 4) + 4) % 4) / 3));
    roundPath(hudCtx, barX, 336, barW, 12, 6);
    hudCtx.fillStyle = accent;
    hudCtx.fill();
  }
  hudTex.needsUpdate = true;
}

function drawSparkline(ctx, x, y, w, h, { title, series, maxVal, refVal, refLabel }) {
  roundPath(ctx, x, y, w, h, 10);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 17px ui-monospace, Menlo, monospace';
  ctx.textBaseline = 'top';
  ctx.fillText(title, x + 12, y + 8);

  const gx = x + 12;
  const gy = y + 32;
  const gw = w - 24;
  const gh = h - 42;

  // Reference line
  if (Number.isFinite(refVal) && refVal > 0 && refVal <= maxVal) {
    const ry = gy + gh - (refVal / maxVal) * gh;
    ctx.save();
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(gx, ry);
    ctx.lineTo(gx + gw, ry);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = 'rgba(148, 163, 184, 0.75)';
    ctx.font = '14px ui-monospace, Menlo, monospace';
    ctx.fillText(refLabel, gx + gw - 74, ry - 17);
  }

  if (sparkHistory.length < 2) return;
  const stepX = gw / Math.max(1, SPARK_CAPACITY - 1);
  const startIdx = Math.max(0, SPARK_CAPACITY - sparkHistory.length);

  // Vertical markers where A/B switched
  for (let i = 0; i < sparkHistory.length; i++) {
    if (!sparkHistory[i].switched) continue;
    const sx = gx + (startIdx + i) * stepX;
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx, gy);
    ctx.lineTo(sx, gy + gh);
    ctx.stroke();
  }

  for (const s of series) {
    ctx.save();
    ctx.strokeStyle = s.color;
    ctx.lineWidth = s.width ?? 2.5;
    if (s.dash) ctx.setLineDash(s.dash);
    ctx.beginPath();
    let started = false;
    for (let i = 0; i < sparkHistory.length; i++) {
      const pt = sparkHistory[i];
      if (pt.switched) { started = false; continue; }
      const v = Math.max(0, Math.min(maxVal, s.get(pt)));
      const px = gx + (startIdx + i) * stepX;
      const py = gy + gh - (v / maxVal) * gh;
      if (!started) { ctx.moveTo(px, py); started = true; }
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();
  }
}

function drawOscilloscope(now) {
  statusCardKey = '';
  const snap = computeModeSnapshot(now);
  const ctx = hudCtx;
  const W = hudCanvas.width;
  const H = hudCanvas.height;
  ctx.clearRect(0, 0, W, H);

  const isNew = abMode === 'new';
  const accent = isNew ? '#4ade80' : '#f59e0b';

  // Panel background
  roundPath(ctx, 4, 4, W - 8, H - 8, 22);
  ctx.fillStyle = 'rgba(11, 15, 20, 0.90)';
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Header badge
  roundPath(ctx, 20, 18, 330, 40, 10);
  ctx.fillStyle = isNew ? 'rgba(34, 197, 94, 0.22)' : 'rgba(245, 158, 11, 0.24)';
  ctx.fill();
  ctx.fillStyle = accent;
  ctx.font = 'bold 23px ui-monospace, Menlo, monospace';
  ctx.textBaseline = 'top';
  ctx.fillText(isNew ? '● NEW · CLUSTER-ROI' : '● LEGACY · 4-ROI CAP', 32, 26);

  // Header metrics
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '21px ui-monospace, Menlo, monospace';
  ctx.fillText(
    `${lastTelemetry.mode} · ROI ${lastTelemetry.roiCount} · det ${snap.detectP50.toFixed(0)}ms (p95 ${snap.detectP95.toFixed(0)}) · cam ${snap.camHz.toFixed(0)}Hz`,
    366, 27, W - 386,
  );

  // Sub-header: Parity + A/B hint
  const parityColor = snap.parityPct >= 80 ? '#4ade80' : (snap.parityPct >= 50 ? '#fbbf24' : '#f87171');
  ctx.fillStyle = parityColor;
  ctx.font = 'bold 22px ui-monospace, Menlo, monospace';
  ctx.fillText(
    `TAGS: ${snap.tagCount} · MED ${snap.medHz.toFixed(1)} Hz · MIN ${snap.minHz.toFixed(1)} Hz · PARITY ${snap.parityPct.toFixed(0)}%`,
    22, 68,
  );
  ctx.fillStyle = '#94a3b8';
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillText('Trigger / Pinch = A/B Switch', W - 262, 71);

  // Two live sparklines (10 s)
  drawSparkline(ctx, 20, 104, 530, 132, {
    title: 'TAG Hz (10s) · green=MIN · cyan=MED',
    maxVal: 35,
    refVal: 30,
    refLabel: '30 Hz',
    series: [
      { color: '#38bdf8', width: 2, dash: [5, 4], get: (p) => p.medHz },
      { color: '#4ade80', width: 3, get: (p) => p.minHz },
    ],
  });
  drawSparkline(ctx, 570, 104, 530, 132, {
    title: 'DETECT ms (10s) · lower is faster',
    maxVal: 150,
    refVal: 33.3,
    refLabel: '33 ms',
    series: [
      { color: '#f472b6', width: 2.8, get: (p) => p.detectMs },
    ],
  });

  // Per-tag bar table (2 columns x up to 5 rows = 10 tags)
  const list = snap.perTag.slice(0, 10);
  const colW = 530;
  const rowH = 44;
  const tableY = 250;
  if (list.length === 0) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '22px ui-monospace, Menlo, monospace';
    ctx.fillText('Waiting for generic tags (x00–x49) in view…', 24, tableY + 24);
  } else {
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      const col = i >= 5 ? 1 : 0;
      const row = i % 5;
      const rx = 20 + col * 550;
      const ry = tableY + row * rowH;
      const tagColor = colorForTag(t.tagId);

      // Color dot + ID
      ctx.fillStyle = tagColor;
      ctx.fillRect(rx, ry + 10, 10, 22);
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 20px ui-monospace, Menlo, monospace';
      ctx.fillText(`#${t.tagId}`, rx + 18, ry + 10);

      // Hz bar (0..30 Hz)
      const barX = rx + 96;
      const barW = 190;
      roundPath(ctx, barX, ry + 12, barW, 18, 5);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
      ctx.fill();
      const fillW = Math.min(barW, Math.max(4, (t.hz / 30) * barW));
      roundPath(ctx, barX, ry + 12, fillW, 18, 5);
      ctx.fillStyle = tagColor;
      ctx.fill();

      // Numeric Hz + edgePx + gap
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '19px ui-monospace, Menlo, monospace';
      const edgeText = Number.isFinite(t.edgePx) ? `${Math.round(t.edgePx)}px` : '--';
      const gapText = Number.isFinite(t.gapMs) ? `${Math.round(t.gapMs)}ms` : '--';
      ctx.fillText(`${t.hz.toFixed(1).padStart(4)}Hz · ${edgeText.padStart(4)} · ${gapText}`, barX + barW + 12, ry + 10, colW - (barX - rx + barW + 14));
    }
  }

  // Bottom A/B comparison bar
  roundPath(ctx, 20, H - 64, W - 40, 44, 10);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.fill();
  ctx.font = 'bold 19px ui-monospace, Menlo, monospace';
  const prevLeg = abMode === 'legacy' ? snap : abSnapshots.legacy;
  const prevNew = abMode === 'new' ? snap : abSnapshots.new;
  if (prevLeg && prevNew) {
    const delta = prevLeg.medHz > 0 ? ((prevNew.medHz - prevLeg.medHz) / prevLeg.medHz) * 100 : 0;
    ctx.fillStyle = delta >= 0 ? '#4ade80' : '#f87171';
    ctx.fillText(
      `A/B  LEGACY: med ${prevLeg.medHz.toFixed(1)}Hz min ${prevLeg.minHz.toFixed(1)}Hz (${prevLeg.detectP50.toFixed(0)}ms)  →  NEW: med ${prevNew.medHz.toFixed(1)}Hz min ${prevNew.minHz.toFixed(1)}Hz (${prevNew.detectP50.toFixed(0)}ms)  [${delta >= 0 ? '+' : ''}${delta.toFixed(0)}%]`,
      34, H - 51, W - 68,
    );
  } else {
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(
      `A/B  Run >=2s then press Trigger / Pinch to capture ${abMode === 'new' ? 'LEGACY' : 'NEW'} baseline for side-by-side comparison`,
      34, H - 51, W - 68,
    );
  }

  hudTex.needsUpdate = true;
}

function updateHud(pose, viewerTracked, asPhase, anPhase, hasWorld, now) {
  if (!pose) {
    hudRig.visible = false;
    return;
  }
  _viewerMat4.fromArray(pose.transform.matrix);
  hudRig.position.setFromMatrixPosition(_viewerMat4);
  hudRig.quaternion.setFromRotationMatrix(_viewerMat4);

  const tagsNow = (now - lastObsAt < 1000) ? seenRefTags : 0;
  const idsText = rigTagIds().join(' / ');
  const pulseStep = Math.floor(now / 300) % 4;

  if (exitHold.progress > 0) {
    drawStatusCard('EXITING AR…', 'Keep holding to exit', exitHold.progress, '#f59e0b');
  } else if (!viewerTracked) {
    drawStatusCard('TRACKING PAUSED', 'Waiting for Quest 6DOF tracking…', null, '#f59e0b');
  } else if (asPhase !== 'ready') {
    const s = assistant?.summary?.() ?? { count: 0, required: 1, message: '' };
    if (asPhase === 'idle') {
      drawStatusCard('STARTING…', 'Preparing camera & calibration', null, '#38bdf8', pulseStep);
    } else if (asPhase === 'scanning') {
      const hint = tagsNow < 2 ? `Aim at L-angle (${idsText}) — keep all 3 tags in view` : (s.message || 'Move head around L-angle');
      drawStatusCard(`CALIBRATING · ${s.count}/${s.required} · ${tagsNow}/3 tags`, hint, s.count / Math.max(1, s.required), '#38bdf8');
    } else if (asPhase === 'solving' || asPhase === 'saving') {
      drawStatusCard(asPhase === 'solving' ? 'SOLVING CALIBRATION…' : 'SAVING PROFILE…', s.message || 'Hold on…', null, '#38bdf8', pulseStep);
    } else if (asPhase === 'checking' || asPhase === 'verifying') {
      const label = asPhase === 'checking' ? 'VERIFYING PROFILE' : 'VERIFYING FIT';
      const hint = tagsNow < 3 ? `Aim at L-angle (${idsText}) — all 3 tags required` : (s.message || 'Shift head slightly (> 4 cm)');
      drawStatusCard(`${label} · ${s.count}/${s.required} · ${tagsNow}/3 tags`, hint, s.count / Math.max(1, s.required), '#38bdf8');
    } else {
      drawStatusCard('CALIBRATION / VERIFY FAILED', 'Pinch / Trigger to retry', 0, '#f87171');
    }
  } else if (!hasWorld) {
    const q = anchor.summary().quality;
    if (anPhase === 'collecting' || anPhase === 'ready') {
      const hint = tagsNow < 3 ? `Aim at L-angle (${idsText}) — all 3 tags required` : (q.reason || 'Hold steady on L-angle…');
      drawStatusCard(`LOCKING ANCHOR · ${q.count}/${q.required} · ${tagsNow}/3 tags`, hint, q.count / Math.max(1, q.required), '#38bdf8');
    } else if (anPhase === 'creating') {
      drawStatusCard('CREATING ANCHOR…', 'Locking native WebXR XRAnchor', null, '#38bdf8', pulseStep);
    } else {
      drawStatusCard(`ANCHOR ${anPhase.toUpperCase()}`, 'Pinch / Trigger to re-anchor on L-angle', 0, '#f59e0b');
    }
  } else {
    if (now - lastSparkAt >= SPARK_INTERVAL_MS) {
      lastSparkAt = now;
      const snap = computeModeSnapshot(now);
      sparkHistory.push({ t: now, abMode, minHz: snap.minHz, medHz: snap.medHz, detectMs: lastTelemetry.detectMs, switched: false });
      if (sparkHistory.length > SPARK_CAPACITY) sparkHistory.shift();
    }
    if (now - lastHudDrawAt >= HUD_REDRAW_MS) {
      lastHudDrawAt = now;
      drawOscilloscope(now);
    }
  }
  hudRig.visible = true;
}

// 8. UI Controls & WebXR startup.
$('rigSelect').onchange = () => {
  if (session) return;
  rig = $('rigSelect').value === 'tablet' ? rigTablet : rigA4;
  anchor.setTagIds(rigTagIds());
  capture.setGeometry(rig);
  setStatus(`Selected ${rig.id}. Tap Enter AR Test.`);
};

$('modeSelect').onchange = () => {
  const next = $('modeSelect').value === 'legacy' ? 'legacy' : 'new';
  if (next === abMode) return;
  if (session) resetModeWindow(performance.now(), true);
  abMode = next;
  setStatus(`Mode set to ${abMode.toUpperCase()}.`);
};

$('exportJson').onclick = () => {
  const payload = {
    version: APP_VERSION_LABEL,
    exportedAt: new Date().toISOString(),
    rig: rig.id,
    snapshots: abSnapshots,
    history: exportLog,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `webxr-apriltag-ab-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
};

$('recalibrate').onclick = async () => {
  if (!session) {
    forceRecalibrate = true;
    setStatus('Next AR session will run a fresh calibration.');
    return;
  }
  profile = null;
  history = [];
  seenRefTags = 0;
  lastObsAt = 0;
  obsBuffer.clear();
  tagInL.reset();
  clearLooseTags();
  if (!capture.isRunning()) await capture.start();
  anchor.reanchor(performance.now());
  await assistant?.begin({ force: true });
};

$('end').onclick = () => session?.end();

async function ensureAssistant() {
  if (capture.isRunning() && assistant) return true;
  profile = null;
  if (!(await capture.start())) return false;
  const { sourceSize } = capture.state();
  const scale = Math.min(1, 1280 / Math.max(...sourceSize));
  assistant?.dispose();
  assistant = createCalibrationAssistant({
    rig,
    device: await deviceIdentity(capture.state(), rig),
    imageSize: [Math.round(sourceSize[0] * scale), Math.round(sourceSize[1] * scale)],
    onChange: (s) => setStatus(`${s.phase} · ${s.count}/${s.required} · ${s.message}`),
    onProfile: (p) => { profile = p; },
  });
  return true;
}

function cleanupSession(ended) {
  if (session !== ended) return;
  resetModeWindow(performance.now(), true);
  space?.removeEventListener?.('reset', onSpaceReset);
  assistant?.dispose();
  assistant = null;
  capture.stop();
  anchor.end(performance.now());
  obsBuffer.clear();
  clearLooseTags();
  session = null;
  space = null;
  profile = null;
  history = [];
  seenRefTags = 0;
  lastObsAt = 0;
  modeStartedAt = 0;
  statusCardKey = '';
  hudRig.visible = false;
  root.visible = false;
  $('enter').hidden = false;
  $('enter').disabled = !arSupported;
  $('end').hidden = true;
  $('rigSelect').disabled = false;
  setStatus('Session ended. Review A/B summary below or export JSON.');
}

function onSpaceReset() {
  epoch++;
  history = [];
  obsBuffer.clear();
  if (space) anchor.resetReference(space, context(), performance.now());
}

$('enter').onclick = async () => {
  if (session || !arSupported) return;
  $('enter').disabled = true;
  $('rigSelect').disabled = true;
  let acquired = null;
  try {
    const xrOpts = { optionalFeatures: ['anchors', 'local-floor'] };
    if (cameraPermState === 'granted') {
      acquired = await navigator.xr.requestSession('immersive-ar', xrOpts);
      if (!(await ensureAssistant())) {
        await acquired.end().catch(() => {});
        $('enter').disabled = !arSupported;
        $('rigSelect').disabled = false;
        return;
      }
    } else {
      if (!(await ensureAssistant())) {
        $('enter').disabled = !arSupported;
        $('rigSelect').disabled = false;
        return;
      }
      cameraPermState = 'granted';
      try {
        acquired = await navigator.xr.requestSession('immersive-ar', xrOpts);
      } catch (xrErr) {
        if (xrErr?.name === 'SecurityError' || xrErr?.name === 'NotAllowedError') {
          setStatus('Camera ready — tap Enter AR Test.');
          $('enter').disabled = !arSupported;
          $('rigSelect').disabled = false;
          return;
        }
        throw xrErr;
      }
    }
    session = acquired;
    sessionId = `test-${++sessionCount}`;
    epoch = 0;
    history = [];
    seenRefTags = 0;
    lastObsAt = 0;
    modeStartedAt = 0;
    obsBuffer.clear();
    clearLooseTags();
    exitHold = { sinceMs: null, progress: 0, fire: false };

    acquired.addEventListener('end', () => cleanupSession(acquired), { once: true });
    acquired.addEventListener('select', () => {
      const asPhase = assistant?.phase?.() ?? 'idle';
      const anPhase = anchor.phase();
      if (asPhase === 'check-failed') { assistant.retryCheck(); return; }
      if (asPhase === 'failed') { assistant.retry(); return; }
      if (asPhase === 'ready' && (anPhase === 'lost' || anPhase === 'failed')) {
        if (!capture.isRunning()) capture.start().catch(() => {});
        anchor.reanchor(performance.now());
        return;
      }
      if (asPhase === 'ready' && (anPhase === 'tracking' || anPhase === 'created')) {
        toggleAbMode(performance.now());
      }
    });

    await renderer.xr.setSession(acquired);
    if (session !== acquired) return;
    space = renderer.xr.getReferenceSpace();
    space.addEventListener('reset', onSpaceReset);
    anchor.begin(acquired, space, context(), performance.now());
    const useForce = forceRecalibrate;
    forceRecalibrate = false;
    await assistant.begin({ force: useForce });

    $('enter').hidden = true;
    $('end').hidden = false;
  } catch (err) {
    if (acquired && !session) await acquired.end().catch(() => {});
    setStatus(`Start failed: ${err.message}`);
    $('enter').disabled = !arSupported;
    $('rigSelect').disabled = false;
  }
};

// 9. WebXR per-frame loop.
renderer.setAnimationLoop((time, frame) => {
  if (!frame || !session || !space) return;
  const now = performance.now();
  const pose = frame.getViewerPose(space);
  const viewerTracked = Boolean(pose && !pose.emulatedPosition);
  const world = anchor.update(frame, now, { viewerTracked });
  const anPhase = anchor.phase();
  const asPhase = assistant?.phase?.() ?? 'idle';

  history.push({
    ...context(),
    xrRafTimeMs: time,
    emulatedPosition: Boolean(pose?.emulatedPosition),
    worldFromViewer: viewerTracked ? Array.from(pose.transform.matrix) : null,
    worldFromAnchor: world,
    anchorTrackingState: anPhase,
  });
  if (history.length > (asPhase !== 'ready' ? 12000 : 300)) history.splice(0, 200);

  if (profile) {
    const drained = obsBuffer.drain(history, profile, now);
    if (anPhase === 'collecting' || anPhase === 'ready') {
      for (const item of drained) {
        const tool = item.observation.tools[0];
        anchor.observe({
          sample: item.sample,
          tool,
          candidate: item.candidate,
          worldFromL: tool ? product(item.candidate.worldFromViewer, profile.viewerFromCameraGL, cvToGL(tool.cameraFromTool)) : null,
        }, now);
      }
    } else if ((anPhase === 'tracking' || anPhase === 'created') && drained.length) {
      const recent = drained.length > 2 ? drained.slice(-2) : drained;
      for (const item of recent) {
        const assoc = associateAnchorCapture(history, item.sample, profile, now);
        if (!assoc) continue;
        const measured = tagInL.measure({
          observation: item.observation,
          sample: item.sample,
          assoc,
          history,
          rigKey: $('rigSelect').value === 'tablet' ? 'tablet' : 'a4',
          quality: { tier: 'auto', longRangeActive: false },
        });
        for (const tag of measured.tags) {
          if (tag.role !== 'generic' || !tag.valid || !tag.poseL) continue;
          ensureOutline(tag.tagId, tag.edgeMm ?? 20);
          tagPredictor.observe(tag.tagId, tag.poseL, tag.xrTimeMs);
          const speedMps = tagPredictor.speedOf(tag.tagId)?.speedMps ?? 0;
          const predicted = Number.isFinite(tag.xrTimeMs)
            ? tagPredictor.predict(tag.tagId, tag.xrTimeMs + 40, { minLeadSec: 0 })
            : null;
          scanNew.noteMeasurement({
            tagId: tag.tagId,
            poseL: tag.poseL,
            predictedPoseL: predicted,
            apparentEdgePx: tag.apparentEdgePx,
            speedMps,
            moving: true,
            visible: true,
          }, tag.measuredAtMs);

          let tr = tagTracks.get(tag.tagId);
          if (!tr) {
            tr = { stamps: [], lastSeenAt: 0, edgePx: null, posL: null, speedMps: 0, lastGapMs: null };
            tagTracks.set(tag.tagId, tr);
          }
          if (tr.lastSeenAt > 0) tr.lastGapMs = tag.measuredAtMs - tr.lastSeenAt;
          tr.lastSeenAt = tag.measuredAtMs;
          tr.stamps.push(tag.measuredAtMs);
          while (tr.stamps.length && tag.measuredAtMs - tr.stamps[0] > WINDOW_MS) tr.stamps.shift();
          if (Number.isFinite(tag.apparentEdgePx)) tr.edgePx = tag.apparentEdgePx;
          tr.posL = [tag.poseL[12], tag.poseL[13], tag.poseL[14]];
          tr.speedMps = speedMps;
        }
      }
    }
    if (anPhase === 'tracking' || anPhase === 'created') {
      drawPredictedTags(time, now);
    }
  }

  root.visible = Boolean(world);
  if (world) {
    root.matrix.fromArray(world);
    root.matrixWorldNeedsUpdate = true;
  }

  exitHold = nextExitHold(exitHold, xrExitPressed(session.inputSources).held, now);
  if (exitHold.fire) session.end();
  updateHud(pose, viewerTracked, asPhase, anPhase, Boolean(world), now);
  renderer.render(scene, camera);
});

const arSupported = Boolean(navigator.xr) && await navigator.xr.isSessionSupported('immersive-ar').catch(() => false);
try {
  const perm = await navigator.permissions?.query?.({ name: 'camera' });
  if (perm) cameraPermState = perm.state;
} catch { /* ignore unsupported Permissions query */ }
$('enter').disabled = !arSupported;
setStatus(arSupported ? 'Ready. Tap Enter AR Test.' : 'WebXR immersive-ar unavailable in this browser. Open in Meta Quest Browser.');

addEventListener('pagehide', () => {
  assistant?.dispose();
  anchor.end(performance.now());
  capture.dispose();
  session?.end?.().catch(() => {});
});
