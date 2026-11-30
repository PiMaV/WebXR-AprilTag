import type {
  AnchorAssociation,
  CameraIntrinsics,
  Matrix4Array,
  ObservedTag,
  PlanarPoseCV,
  ReferenceObservation,
  Vec2,
  Vec3,
  XrContext,
  XrHistoryEntry,
} from './common.js';

/** Corners of one landmark in the L frame. `resolveCameraInL` reads `id` and `points`. */
export interface OpticalPerimeterLandmark {
  id: number;
  points: [Vec2, Vec2, Vec2, Vec2];
}

export const MOTION_GATE_DEFAULTS: Readonly<Record<string, number>>;
export const OPTICAL_BRIDGE_DEFAULTS: Readonly<{
  allowOpticalBridge: boolean;
  minTags: number;
  maxOpticalRmsPx: number;
  maxPerimeterRmsPx: number;
  minPerimeterSpanMinorM: number;
  maxTagOutlierPx: number;
  maxDivergenceM: number;
  maxDivergenceDeg: number;
}>;
export const ANCHOR_CORRECTION_DEFAULTS: Readonly<{
  maxPosM: number;
  maxAngDeg: number;
  tauSec: number;
  maxSpeedMps: number;
  maxAngSpeedDegPerSec: number;
  deadbandPosM: number;
  deadbandAngDeg: number;
  minConfidence: number;
  measAlpha: number;
}>;
export const CARRIED_MOTION_GATE_DEFAULTS: Readonly<Record<string, number>>;
export interface DampedAnchorCorrectionState {
  matrix: Matrix4Array;
  targetMatrix: Matrix4Array;
  posMm: number;
  angDeg: number;
  updates: number;
  active: boolean;
}
export interface DampedAnchorCorrection {
  observeOptical(opts?: {
    lFromCameraXrRaw?: Matrix4Array;
    lFromCameraOpt?: Matrix4Array;
    confidence?: number;
  }): DampedAnchorCorrectionState;
  step(dtSec: number): DampedAnchorCorrectionState;
  reset(): void;
  state(): DampedAnchorCorrectionState;
}
export function viewerVelocityAt(
  history: XrHistoryEntry[],
  targetTimeMs: number,
  context: XrContext | null | undefined,
  opts?: { windowMs?: number; searchPadMs?: number },
): { angDegPerSec: number; linMPerSec: number; dtMs: number } | null;
export function landmarkSpan2D(tags: ObservedTag[]): { majorM: number; minorM: number; count: number };
export function solveLandmarkConsensus(
  tags: ObservedTag[],
  K: CameraIntrinsics,
  opts?: {
    fixedIds?: number[];
    maxTagRmsPx?: number;
    minTags?: number;
    minMinorSpanM?: number;
  },
): {
  pose: PlanarPoseCV;
  inliers: ObservedTag[];
  outliers: Array<{ id: number; rmsPx: number }>;
  rmsPx: number;
  minorSpanM: number;
  majorSpanM: number;
} | null;
export function resolveCameraInL(
  observation: ReferenceObservation | null | undefined,
  assoc: AnchorAssociation | null | undefined,
  options?: {
    allowOpticalBridge?: boolean;
    minTags?: number;
    maxOpticalRmsPx?: number;
    maxPerimeterRmsPx?: number;
    minPerimeterSpanMinorM?: number;
    maxTagOutlierPx?: number;
    maxDivergenceM?: number;
    maxDivergenceDeg?: number;
    perimeterLandmarks?: OpticalPerimeterLandmark[];
    anchorCorrection?: Matrix4Array | null;
  },
): {
  lFromCamera: Matrix4Array;
  source: 'optical-l' | 'optical-perimeter' | 'xr-history';
  opticalTagCount: number;
  fixedTagCount?: number;
  perimeterTagCount?: number;
  opticalRmsPx: number | null;
  xrDeltaMm: number | null;
  xrDeltaDeg: number | null;
  inlierIds?: number[];
  outliers?: Array<{ id: number; rmsPx: number }>;
  baselineMinorM?: number;
  baselineMajorM?: number;
} | null;
export function createDampedAnchorCorrection(
  options?: Partial<Record<string, number>>,
): DampedAnchorCorrection;
export function evaluateMotionGate(
  velocity: { angDegPerSec: number; linMPerSec: number } | null | undefined,
  opts?: { source?: 'optical-l' | 'optical-perimeter' | 'xr-history' },
  limits?: Record<string, number>,
): {
  confidence: number;
  frozen: boolean;
  angDegPerSec: number;
  linMPerSec: number;
  source: string;
  maxTagRmsPx: number;
};
export function evaluateCarriedJumpGuard(opts?: {
  prevMatrix?: Matrix4Array | null;
  nextMatrix?: Matrix4Array | null;
  dtSinceLastMs?: number;
  confidence?: number;
  pendingJump?: { atMs: number; matrix: Matrix4Array } | null;
  atMs?: number;
}): {
  accept: boolean;
  nextPendingJump: { atMs: number; matrix: Matrix4Array } | null;
  reason: string | null;
};
