# Interface

WebXR-AprilTag is the only implementation of detection, L registration, and the metric tag pose. WebXR-Spatial-Toolbox renders and drives the Quest session. It does not solve the pose again.

Package: `@pimav/webxr-apriltag` 2.0.1. The tracking implementation is the Quest-tested core `9dc536f`. Behavior baseline: Quest3-WebXR-AprilTag v1.9.0 (`11064e1`). `poseL` is column-major, in metres, and maps the tag frame into the L frame (`product(lFromCamera, cvToGL(solved.pose))`).

## Chain

A moving tag in the reference `examples/quest.mjs` takes this path:

1. Camera frame to the detector worker (`src/camera.mjs`, `src/detector-worker.js`).
2. `createObservationBuffer.drain` waits until the XR pose horizon exists.
3. `associateAnchorCapture` binds the capture to the anchor history. The measurement time is `sample.submittedAtPerformanceMs`. The aligned XR time is `assoc.targetXrTimeMs`.
4. `resolveCameraInL` produces `lFromCamera`, including the optical bridge and the damped anchor correction when the rig is the A4 L.
5. `resolveUnassignedTagPose` applies the scan gates that used to live in `observeExtraTags` (`questScanGateOptions`, `QUEST_SCAN_STATIC_LIMITS`).
6. The metric pose is `product(lFromCamera, cvToGL(solved.pose))`.

`createTagInLTracker().measure(...)` owns steps 4–6 and the validity flag. Display prediction, `displayMatrix`, hand-coupling rendering, trails, HUD, and the forcefield stay in the toolbox.

```mermaid
flowchart LR
  frame[CameraFrame]
  worker[DetectorWorker]
  assoc[associateAnchorCapture]
  measure[createTagInLTracker.measure]
  app[ToolboxRenderLoop]
  frame --> worker --> assoc --> measure
  measure -->|"poseL, measuredAtMs, validity"| app
```

## Result record

For each detection, `measure` returns:

| Field | Meaning |
|---|---|
| `tagId` | AprilTag ID |
| `poseL` | 16-element column-major matrix in the L frame, or `null` when not valid |
| `measuredAtMs` | `sample.submittedAtPerformanceMs` |
| `xrTimeMs` | `assoc.targetXrTimeMs` |
| `valid` | Gates accepted this sample |
| `validity` | `accepted`, `rejected`, `withheld`, or `reacquired` |
| `reason` | `rms`, `edge`, `area`, `view`, `depth`, `unsolved`, `duplicate`, `motion-frozen`, `no-camera-model`, or `null` |

`reacquired` means the ID was rejected or unseen for longer than the Quest dropout (`950 ms`, `1200 ms` while recording) and then accepted again. `withheld` means the head-motion gate froze the update, which is the reference behavior while the head turns fast.

Perimeter landmarks are an input (`perimeterLandmarks`), not hidden tracker state. The minimal example passes none.

## Calibration state

`createCalibrationAssistant` remains the calibration state machine. `assistant.state()` reports phase, counts, and messages. The toolbox displays that state and calls `begin` / recalibrate. `PROFILE_SCHEMA`, `PIPELINE`, `CALIBRATION_SOLVER_VERSION`, and the `localStorage` key `webxr-apriltag/v1/…` are unchanged, so a profile saved by the reference app on `https://lab.ole.icu` still loads.

The three paths `/ref`, `/apriltag`, and `/toolbox` share that storage because they share the origin. A reset on one path changes the profile the others read.

## Browser dependency

The toolbox page loads the library with an import map:

```html
<script type="importmap">
{
  "imports": { "@pimav/webxr-apriltag": "/apriltag/src/index.mjs" }
}
</script>
```

Worker and WASM URLs are resolved from the library module URL, so they stay under `/apriltag/` when the page is `/toolbox/`. Rig JSON is loaded the same way.

## Scan policy

`createScanPolicy` decides the next camera frame. The application does not compute ROIs.

```mermaid
flowchart LR
  obs[noteObservation]
  meas[noteMeasurement_or_replaceTargets]
  settings[settings]
  camera[createReferenceCamera]
  obs --> settings
  meas --> settings
  settings -->|"mode, ROI, maxHz, decimate"| camera
  camera --> obs
```

`settings({ stage })` covers calibrating, locking, scan, and idle. In scan it uses `createFocusScheduler`: wide search, single-tag focus with a 60 Hz submit ceiling (camera itself delivers ≤ ~30 FPS) and decimate 2, background sweep, and partial-miss recovery. `noteObservation` updates loss and re-identification. If a requested focus id is missing from the window, that detector job still searches the whole frame; another tag inside the window does not count as the missing id. A third app only needs this object plus `createTagInLTracker`.

The minimal example records valid observations in the last second and the gap to the previous one on the status card. `maxHz` is only an upper submit limit, not a camera rate. The card is the rate that arrived; camera state exposes `measuredCameraHz`, `measuredSubmitHz`, `measuredDetectHz`, `requestedFrameRate` and `actualTrackFrameRate`.


## `createScanPolicy().settings({captureProfile})`

`captureProfile: 'balanced'` (default) keeps the submit ceiling (`maxHz` 60/30/12/5); `'max'` returns `maxHz: 0` (unlimited submit). Both profiles treat all tags inside the central gaze cone equally without a fixed 4/5-tag cap, merge co-located tags into shared Cluster-ROIs, pass `focusMinTagEdgePx` so small tags (`< 24 px`) keep `decimate = 1`, and fall back to `wide` only when total scanned ROI area exceeds `58%` of the frame. Actual rate stays bounded by the camera (about 30 Hz on Quest); see `measuredCameraHz` / `measuredDetectHz`.
