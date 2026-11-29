import type { Matrix4Array } from './common.js';

export const LIVE_DROPOUT_MS: number;
export const LIVE_DROPOUT_RECORDING_MS: number;
export function isGenericTagId(id: number): boolean;

export const QUEST_SCAN_STATIC_LIMITS: {
  xrSteadyAngDegPerSec: number;
  xrMaxAngDegPerSec: number;
  xrSteadyLinMPerSec: number;
  xrMaxLinMPerSec: number;
  opticalSteadyAngDegPerSec: number;
  opticalMaxAngDegPerSec: number;
  opticalSteadyLinMPerSec: number;
  opticalMaxLinMPerSec: number;
};

export interface QuestScanGateOptions {
  minEdgePx: number;
  minAreaPx: number;
  maxRmsPx: number;
  minCosView: number;
  maxDepthM: number;
  scaleRmsFactor: number;
  softFallbackMaxRms?: number;
}

export function questScanGateOptions(opts?: {
  farMode?: boolean;
  steadyBoost?: boolean;
  relaxFocusGates?: boolean;
  generic?: boolean;
  perimeter?: boolean;
  staticConfidence?: number;
  carriedConfidence?: number;
}): QuestScanGateOptions;

export function resolveUnassignedTagPose(
  raw: Record<string, unknown>,
  K: unknown,
  opts?: Partial<QuestScanGateOptions>,
): Record<string, unknown> | null;

export function unassignedRejectReason(
  raw: Record<string, unknown>,
  K: unknown,
  opts?: Partial<QuestScanGateOptions>,
): 'edge' | 'area' | 'rms' | 'view' | 'depth' | 'unsolved' | null;

export type TagValidity = 'accepted' | 'rejected' | 'withheld' | 'reacquired';

export type TagRejectReason =
  | 'rms'
  | 'edge'
  | 'area'
  | 'view'
  | 'depth'
  | 'unsolved'
  | 'duplicate'
  | 'motion-frozen'
  | 'no-camera-model'
  | 'rejected'
  | null;

/** One tag. `poseL` is column-major metres, mapping the tag frame into the L frame. */
export interface TagInLMeasurement {
  tagId: number;
  role: 'generic' | 'perimeter' | 'dedicated';
  measuredAtMs: number | null;
  xrTimeMs: number | null;
  poseL: Matrix4Array | null;
  valid: boolean;
  validity: TagValidity;
  reason: TagRejectReason;
  edgeMm: number | null;
  rmsPx: number | null;
  apparentEdgePx: number | null;
  softFallback: boolean;
  corners: unknown;
}

export interface TagInLResult {
  measuredAtMs: number | null;
  xrTimeMs: number | null;
  cameraInL: unknown;
  lFromCamera: Matrix4Array | null;
  staticGate: unknown;
  carriedGate: unknown;
  frozenBoth: boolean;
  motion: unknown;
  focusIds: number[];
  tags: TagInLMeasurement[];
}

export interface TagInLMeasureInput {
  observation?: unknown;
  sample?: { submittedAtPerformanceMs?: number | null; settings?: { focusTagIds?: number[] } };
  assoc?: { targetXrTimeMs?: number | null } | null;
  history?: unknown;
  rigKey?: 'a4' | 'tablet' | string;
  perimeterLandmarks?: unknown[];
  isPerimeterTag?: (id: number) => boolean;
  quality?: { tier?: string; longRangeActive?: boolean } | null;
  focusTagIds?: number[];
  hasActiveMovableTag?: boolean;
  hintFor?: (tagId: number) => unknown;
}

export interface TagInLTracker {
  measure(input?: TagInLMeasureInput): TagInLResult;
  step(dtSec: number): void;
  reset(): void;
  correctionState(): unknown;
}

export function createTagInLTracker(): TagInLTracker;
