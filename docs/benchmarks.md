# Hardware Benchmarks & Scope

## Measured on Meta Quest 3

Recorded on real Meta Quest 3 hardware (`OculusBrowser 157.0.0.22.15`, `Chrome 157`, `1280×1080`, `resizeMode: "none"`, `centered-square` zero-distortion model):

| Metric | Measured Result |
|---|---|
| Native `XRAnchor` loop & readback | `89–90 FPS`; `0.8–0.9 ms` median main-thread readback (`max 2.4 ms`, `worker-bitmap`) |
| Anchor creation & tracking stability | `~15 ms` creation; `18,777` / `11,462` / `6,109` consecutive tracked frames (`0` lost) |
| Intrinsics fit (`fx = fy`) | `866–892 px` (`trainingRmsPx: 0.37–0.48 px`, `heldOutRmsPx: 0.27–0.37 px`) |
| Capture-to-XR time offset | `-50.2` to `-53.4 ms` (`3/3` seeds converged, spread `< 1 µs`) |
| Holdout / verification consistency | `3.8–5.3 mm` / `0.63°` holdout; `0.7–5.5 mm` / `0.06–0.3°` fresh verification |
| Cross-session repeatability (`1 m` span) | `2–4 mm` on 12 mm (`200`-series) & 20 mm (`300`-series) tags; read-only audit `6–8 mm` median |
| Free-space cold-start detection range (`20 mm` tag) | `~1.20 m` (steady gaze, no prior tag visible) |
| Core & automated tests | `0` external runtime dependencies in pure ES core modules (`src/`); vendored AprilTag WASM & Three.js only; `101` passing unit tests in standalone library suite |

> **Honesty & Metrology Note:** Reprojection and self-consistency metrics are not an independent physical metrology certification (`independentlyValidated: false`). Anchors are session-scoped (`persistent: false`); calibrated camera profiles persist in `localStorage` across sessions.

---

## Calibration & Tracking Quality Gates

Recent calibration and Focus-ROI additions enforce strict physical sanity bounds before accepting or caching a calibration profile:

- **Joint `fx` + hand-eye BA (`refineJointCalibration`):** Jointly optimizes focal length (and optional radial `k1`), `viewerFromCameraGL`, `worldFromRig`, and `timeOffsetMs` in pixel reprojection space, preventing planar-only `f ↔ t_z` scale/depth degeneracy on shallow head tilts.
- **3D translation diversity:** Calibration capture requires `>= 10 cm` of 3D head translation span in addition to multi-axis rotation (`diversity`).
- **Validation & verification bounds:** Holdout `positionP95Mm < 8.5 mm`, `angleP95Deg < 1.5°`, `jointHeldOutRmsPx < 10.0 px`, `|camT| < 0.16 m`, `|camT_z| < 0.09 m`; post-fit verification `< 8.5 mm / 1.4°`; cached session verification `< 10.0 mm / 1.5°`.
- **Cluster-ROI Gaze-Cone Focus (`v2.0.2`):** Evaluates a `26°` enter / `32°` exit cone around the symmetric viewer head axis (`worldFromViewer`), gives all in-cone tags equal parity, merges co-located boxes into shared Cluster-ROIs up to `58%` of frame area (`maxTotalAreaFrac = 0.58`), preserves `decimate = 1` for `< 24 px` small tags, and supports `captureProfile: 'balanced' | 'max'` on the `30 fps` camera stream (`measuredCameraHz`, `measuredSubmitHz`, `measuredDetectHz`). Verified on Quest 3 with `7` co-located `20 mm` tags: improved from `~8 Hz` (4-ROI / 5-tag cap) to `24–25 Hz` at `30 Hz` camera rate (reproducible via [`examples/testing.html`](../examples/testing.html)). [Tracking reference](../paper/_site/04-multi-tag-focus.html)

---

## Scope & Limits

- **Target Hardware:** Tested on **Meta Quest 3** (`OculusBrowser 157 / Chrome 157`). Android smartphone AR (`camera-access`) is deferred to keep the core focused on Quest 3.
- **Single-Anchor Lever Arm & Optical Perimeter Bridge:** Small Quest SLAM corrections show up as gentle drift beyond `~1 m` from the physical L-origin; when converged `z = 0` `perimeterLandmarks` are passed to `createTagInLTracker`, `resolveCameraInL` (`optical-perimeter` + `solveLandmarkConsensus`) and `createDampedAnchorCorrection` in [`src/motion-guard.mjs`](../src/motion-guard.mjs) widen the optical baseline without snapping the scene.
- **Read-Only Optical Audit:** [`src/anchor-audit.mjs`](../src/anchor-audit.mjs) compares live optical poses against the native `XRAnchor` strictly read-only (`usedToCorrectAnchor: false`) and never steers the anchor.
