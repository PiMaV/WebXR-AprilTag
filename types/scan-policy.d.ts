export interface ScanPolicyTarget {
  tagId: number;
  poseL?: number[] | null;
  displayPoseL?: number[] | null;
  predictedPoseL?: number[] | null;
  visible?: boolean;
  moving?: boolean;
  settling?: boolean;
  locked?: boolean;
  handCoupled?: boolean;
  recording?: boolean;
  nearHand?: boolean;
  apparentEdgePx?: number;
  speedMps?: number;
  stillDurationMs?: number;
  releaseBoost?: boolean;
  measuredAtMs?: number;
}

export interface ScanPolicySettings {
  stage?: 'calibrating' | 'locking' | 'scan' | 'idle' | string;
  profile?: { viewerFromCameraGL?: number[]; timeOffsetMs?: number } | null;
  rigTagIds?: number[] | null;
  history?: unknown[] | null;
  nowMs?: number;
  xrTimeMs?: number | null;
  quality?: {
    longRangeActive?: boolean;
    tier?: string;
    scanDecimate?: number;
    scanMaxHz?: number;
    detectMode?: string;
  } | null;
  fastScan?: boolean;
  recordAll?: boolean;
  captureProfile?: 'balanced' | 'max' | string;
  headAngDegPerSec?: number;
  extraPriorPoints?: unknown[] | null;
  cameraModel?: { width: number; height: number; cx: number; cy: number; fx?: number; fy?: number; k1?: number } | null;
}

export interface ScanPolicyDecision {
  decimate: number;
  maxHz: number;
  detectMode: string;
  trackRefIds: number[] | null;
  solveUnassigned: boolean;
  priorRois?: number[][];
  focusRois?: number[][];
  focusSpeedFirst?: boolean;
  focusMinTagEdgePx?: number;
  focusFallbackDecimate?: number;
  focusMode: string;
  focusIsBackgroundSweep: boolean;
  focusSearchingTagIds: number[];
  focusTagIds: number[];
  focusActiveTagIds: number[];
  focusSkipReason: string | null;
  mode: string;
  skipReason: string | null;
  isBackgroundSweep: boolean;
  sweepDecimate: number;
}

export interface ScanPolicy {
  reset(): void;
  noteMeasurement(tag: ScanPolicyTarget, nowMs?: number): void;
  noteObservation(input?: {
    observation?: { unassignedDetections?: Array<{ id?: number }> };
    sample?: {
      settings?: { focusTagIds?: number[]; focusMode?: string; focusIsBackgroundSweep?: boolean };
      focusRoiCount?: number;
      focusHit?: boolean;
      detectMs?: number;
    };
    nowMs?: number;
    headAngDegPerSec?: number;
    scanning?: boolean;
  }): Set<number>;
  hint(tagId: number, fields: Partial<ScanPolicyTarget>): void;
  replaceTargets(targets: ScanPolicyTarget[] | null | undefined): void;
  hasActive(nowMs: number): boolean;
  focusIds(): Set<number>;
  decision(): Record<string, unknown>;
  settings(input?: ScanPolicySettings): ScanPolicyDecision;
}

export function createScanPolicy(): ScanPolicy;
