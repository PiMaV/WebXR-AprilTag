import type { Matrix4Array, Vec3 } from './common.js';

export const FOCUS_SCHEDULER_DEFAULTS: Readonly<Record<string, number | null>>;
export interface FocusSchedulerCandidate {
  tagId: number;
  pos: Vec3;
  halfPx?: number;
  minDistM?: number;
  maxDistM?: number;
  recording?: boolean;
  handCoupled?: boolean;
  moving?: boolean;
  settling?: boolean;
  nearHand?: boolean;
  locked?: boolean;
  stillDurationMs?: number;
  lastOpticalAtMs?: number;
  speedMps?: number;
  apparentEdgePx?: number;
}
export interface FocusSchedulerPlan {
  mode: 'single-focus' | 'multi-focus' | 'wide';
  rois: [number, number, number, number][] | undefined;
  tagIds: number[];
  activeTagIds: number[];
  searchingTagIds: number[];
  speedFirst: boolean;
  isBackgroundSweep: boolean;
  sweepDecimate: 1 | 1.5 | 2 | 3 | 4;
  minTagEdgePx: number | null;
  skipReason: string | null;
}
export function projectTagGazeMetrics(
  posL: Vec3,
  camGLFromL: Matrix4Array,
  K: { fx: number; fy: number; cx: number; cy: number; k1?: number },
  width: number,
  height: number,
): { inFrustum: boolean; angleDeg: number; distM: number; u: number; v: number; zCV: number };
export function createFocusScheduler(options?: Record<string, number | null>): {
  plan(input?: {
    candidates?: FocusSchedulerCandidate[];
    worldFromAnchor?: Matrix4Array | null;
    worldFromViewer?: Matrix4Array | null;
    viewerFromCameraGL?: Matrix4Array | null;
    K?: { fx: number; fy: number; cx: number; cy: number; k1?: number } | null;
    width?: number;
    height?: number;
    nowMs?: number;
    farMode?: boolean;
    recentDetectMs?: number;
    maxForegroundTags?: number | null;
  }): FocusSchedulerPlan;
  reportObservation(input?: {
    seenIds?: Iterable<number>;
    focusTagIds?: number[];
    isFocusFrame?: boolean;
    isBackgroundSweep?: boolean;
    focusHit?: boolean;
    nowMs?: number;
  }): void;
  reset(): void;
  state(): {
    mode: 'single-focus' | 'multi-focus' | 'wide';
    primaryTagId: number | null;
    slotIds: number[];
    lastSweepAtMs: number;
    partialMissStreak: number;
  };
};
