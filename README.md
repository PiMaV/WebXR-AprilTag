# WebXR-AprilTag

Zero-dependency JavaScript ES module library for metric 6DoF AprilTag (`tag36h11`) tracking relative to a measured physical L-angle in WebXR (`immersive-ar`), calibrated and tested on **Meta Quest 3**.

> [!IMPORTANT]
> **This repository is the developer tracking library and hardware testing sandbox — not the end-user Quest 3 app.**
>
> If you want to try the full interactive AR experience on your Meta Quest 3 (spatial ruler, 3D motion trails, hand coupling, and table perimeter fence), open **`q3.mess.engineering`** directly in the Meta Quest Browser:
>
> ### 👉 [Launch Live Spatial Demo on Quest 3 — q3.mess.engineering](https://q3.mess.engineering/) · [🎬 Watch it in action (YouTube)](https://youtu.be/mRsKx-KSyAc)

## Where should I go?

| Audience | What it is | Link |
|---|---|---|
| **Quest 3 Users (Live App)** | Full interactive AR Spatial Toolbox (no code or setup) | **[q3.mess.engineering](https://q3.mess.engineering/)** · [🎬 Video](https://youtu.be/mRsKx-KSyAc) |
| **Developers (Minimal Starter)** | Minimal WebXR + AprilTag integration (~635 lines: L-anchor + 1 moving tag) | **[Open Minimal Starter](https://pimav.github.io/WebXR-AprilTag/)** · [`examples/minimal.mjs`](examples/minimal.mjs) |
| **Developers (Testing Sandbox)** | Tool 0 hardware benchmark & live Cluster-ROI A/B oscilloscope in XR | **[Open Testing Sandbox](https://pimav.github.io/WebXR-AprilTag/examples/testing.html)** · [`examples/testing.mjs`](examples/testing.mjs) |

Technical deep dive: **[Technical Papers (EN)](https://pimav.github.io/WebXR-AprilTag/paper/_site/overview.html)** · **[Kurzpaper (DE)](https://pimav.github.io/WebXR-AprilTag/paper/_site/uebersicht.html)**

<p>
  <a href="https://youtu.be/mRsKx-KSyAc">
    <img src="https://img.youtube.com/vi/mRsKx-KSyAc/maxresdefault.jpg" alt="Multi-Object 6DoF AprilTag Tracking in WebXR — No Controllers, Just Hands | Quest 3 (YouTube)" width="560">
  </a>
  <br>
  <sub>🎬 <strong><a href="https://youtu.be/mRsKx-KSyAc">Watch on YouTube:</a></strong> Multi-object 6DoF AprilTag tracking with hand interaction on Meta Quest 3 — recorded in <a href="https://github.com/PiMaV/WebXR-Spatial-Toolbox">WebXR-Spatial-Toolbox</a> (<a href="https://q3.mess.engineering/">q3.mess.engineering</a>), powered by <code>@pimav/webxr-apriltag</code>.</sub>
</p>

---

## Required calibration target & coordinate frame

Choose one measured L-angle. Its three tags establish the stationary metric coordinate frame (`L`) for calibrating the camera, locking a native `XRAnchor`, and measuring moving tags.

| Target | Print at 100% | Display at actual size |
|---|---|---|
| A4 · IDs 350–352 (`230 × 170 mm` L-span) | [Download A4 PDF](https://pimav.github.io/WebXR-AprilTag/print/sheet_A4_eb_mess_icu_en_full_pieces_print.pdf) | [Open screen target](https://pimav.github.io/WebXR-AprilTag/examples/target.html) |
| Tablet · IDs 370–372 (`150 × 110 mm` L-span + `300/301` demo pair) | [Download 200 × 150 mm PDF](https://pimav.github.io/WebXR-AprilTag/print/tablet_200x150mm_370_371_372.pdf) | [Open tablet target](https://pimav.github.io/WebXR-AprilTag/examples/target.html?mode=tablet) |

For a screen target, match the dashed overlay box to a physical ISO/IEC 7810 ID-1 bank card (`85.6 × 54.0 mm`). Keep the L stationary during calibration and anchor locking, then move a separate tag in view.

- **L coordinate frame:** Origin `(0, 0, 0)` is near the corner tag (`350` on A4, `370` on Tablet; exact tag corner coordinates live in [`rigs/ms-qr-main-l.json`](rigs/ms-qr-main-l.json) and [`rigs/ms-qr-tablet-l.json`](rigs/ms-qr-tablet-l.json)). `+X` runs along the horizontal arm (`351` / `371`), `+Y` runs along the vertical arm (`352` / `372`) on the table plane, and `+Z` points upward normal to the sheet.
- **M.E.S.S. `tag36h11` IDs & sizes:** IDs `x00–x49` in `100–499` are generic movable tags with built-in physical edge lengths (`100s = 6 mm`, `200s = 12 mm`, `300s = 20 mm`, `400–449 = 80 mm`, `450–499 = 112 mm`). Arbitrary tag IDs and custom printed sizes can be configured via `unassignedTagEdgeMm` in `getSettings()` or `solveSingleTagPose` (see [`docs/markers.md`](docs/markers.md) and [`docs/architecture.md`](docs/architecture.md)).

---

## Installation & browser setup

`@pimav/webxr-apriltag` (`v2.0.3`) is a zero-dependency ES module package (`private: true`, not published to npm yet). Vendor or clone this repository and map `@pimav/webxr-apriltag` to `./src/index.mjs`:

```html
<script type="importmap">
{
  "imports": {
    "@pimav/webxr-apriltag": "./src/index.mjs"
  }
}
</script>
<script type="module">
  import {
    createReferenceCamera,
    createCalibrationAssistant,
    createLAnchorController,
    createTagInLTracker,
    createScanPolicy,
  } from '@pimav/webxr-apriltag';
</script>
```

Worker scripts ([`src/detector-worker.js`](src/detector-worker.js), [`src/calibration-worker.mjs`](src/calibration-worker.mjs)), AprilTag WASM ([`vendor/apriltag/`](vendor/apriltag/)), and rig JSONs ([`rigs/`](rigs/)) resolve automatically relative to `src/index.mjs`. For bundlers (Vite/Webpack/Rollup), pass `wasmBaseUrl` and `workerFactory` to `createReferenceCamera` (see [`docs/architecture.md`](docs/architecture.md#bundler-setups-vite--webpack--rollup)).

On Meta Quest 3, serve over **HTTPS** (or `http://localhost` over USB via `adb reverse`) and request `navigator.xr.requestSession('immersive-ar', { optionalFeatures: ['anchors', 'local-floor'] })`.

---

## How the pipeline fits together

1. **`createReferenceCamera`** — Captures `1280×1080` passthrough frames (`frameRate: { ideal: 30 }`) inside `requestVideoFrameCallback` and runs `tag36h11` WASM detection off-thread (`VideoFrame` / `ImageBitmap`).
2. **`createCalibrationAssistant`** — Calibrates camera intrinsics (`K`, optional radial distortion `k1`), rigid `viewerFromCameraGL`, and `timeOffsetMs` from a head orbit around the stationary L-angle, verifies on fresh views, and caches the profile in `localStorage`.
3. **`createLAnchorController`** — Collects 5 consistent 3-tag views spanning `>= 1 s` and locks a native 90 FPS WebXR `XRAnchor`. If your app only needs the static room frame, stop the camera on anchor lock; otherwise keep scanning loose tags.
4. **`createObservationBuffer` + `associateAnchorCapture` + `createTagInLTracker().measure(...)`** — Buffers fast optical detections until their delayed XR pose horizon arrives (`captureTime + timeOffsetMs`), bridges same-frame optical L/perimeter poses when visible, and returns metric `poseL` in the L frame.
5. **`createScanPolicy().settings(...)` + `createTagMotionPredictor()`** — Schedules symmetric viewer-axis gaze-cone Cluster-ROIs (`captureProfile: 'balanced' | 'max'`) with `< 24 px` small-tag `decimate = 1` protection, and extrapolates 6DoF lead/display-lag poses between camera frames.

---

## What does this library return?

`createTagInLTracker().measure` returns one record per detected tag in `measured.tags`. The fields an application reads are:

| Field | Meaning |
|---|---|
| `tagId` | AprilTag ID |
| `role` | `generic`, `perimeter`, or `dedicated` |
| `poseL` | Column-major 4×4 matrix (`number[]`), **metres**, mapping the tag frame into the L frame (`null` when not valid) |
| `measuredAtMs` | `sample.submittedAtPerformanceMs` |
| `xrTimeMs` | `assoc.targetXrTimeMs`, the XR time aligned to that capture |
| `valid` | Boolean acceptance flag (`true` when `validity` is `accepted` or `reacquired`) |
| `validity` | `accepted`, `rejected`, `withheld`, or `reacquired` |
| `reason` | Rejection/withhold reason (`rms`, `edge`, `area`, `view`, `depth`, `unsolved`, `duplicate`, `motion-frozen`, `no-camera-model`, or `null`) |

`poseL` is built in the library as `product(lFromCamera, cvToGL(solved.pose))`. Translation is `poseL[12]`, `poseL[13]`, `poseL[14]` in metres; multiply by `1000` for millimetres.

## Minimal frame-loop example

After calibration and anchor locking (full setup in [`examples/minimal.mjs`](examples/minimal.mjs)), drain buffered frames in `renderer.setAnimationLoop`, associate each capture with XR anchor history, call `measure`, and feed valid measurements back into the predictor and scan policy:

```js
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
    scan.noteMeasurement({
      tagId: tag.tagId,
      poseL: tag.poseL,
      predictedPoseL: predicted,
      apparentEdgePx: tag.apparentEdgePx,
      speedMps,
      moving: true,
      visible: true,
    }, tag.measuredAtMs);
  }
}
```

Formatting `poseL` in millimetres and Euler angles in the L frame (`m[12]`, `m[13]`, `m[14]` are metres):

```js
function formatPose(tag) {
  if (!tag) return 'Waiting for a generic tag (x00–x49)';
  if (!tag.valid || !tag.poseL) return `${tag.validity}${tag.reason ? ` · ${tag.reason}` : ''}`;
  const m = tag.poseL;
  const yaw = Math.atan2(m[1], m[0]) * 180 / Math.PI;
  const pitch = Math.atan2(-m[2], Math.hypot(m[0], m[1])) * 180 / Math.PI;
  const roll = Math.atan2(m[6], m[10]) * 180 / Math.PI;
  return `X ${mmFmt.format(m[12] * 1000)} mm · Y ${mmFmt.format(m[13] * 1000)} mm · Z ${mmFmt.format(m[14] * 1000)} mm · yaw ${mmFmt.format(yaw)}° · pitch ${mmFmt.format(pitch)}° · roll ${mmFmt.format(roll)}°`;
}
```

`createScanPolicy().settings({ stage })` computes what `createReferenceCamera` scans on the next frame (wide search, Cluster-ROIs, decimation, and background sweeps). The application passes the stage and tag measurements — it never builds focus windows manually.

---

## Local development & hardware testing

Requires **Node.js 22+** (zero npm dependencies):

```bash
npm test            # Run all 101 unit & WASM smoke tests
npm run serve       # Localhost server at http://127.0.0.1:8443 (Quest via USB: adb reverse tcp:8443 tcp:8443)
npm run serve:lan   # LAN server on 0.0.0.0:8765 (place behind HTTPS for Quest Browser)
```

- `/` — Minimal WebXR + AprilTag starter ([`index.html`](index.html), [`examples/minimal.mjs`](examples/minimal.mjs))
- `/examples/testing.html` — Tool 0 Tracking Test & live Cluster-ROI A/B Oscilloscope ([`examples/testing.html`](examples/testing.html), [`examples/testing.mjs`](examples/testing.mjs))
- `/examples/target.html` — 1:1 Screen / Tablet target viewer ([`examples/target.html`](examples/target.html))
- `/examples/boot-check.html` — Worker, WASM, and rig loading smoke check ([`examples/boot-check.html`](examples/boot-check.html))

---

## Migrating from v1

v1 was published in this repository as `@pimav/quest3-webxr-apriltag` through [v1.9.0](CHANGELOG.md). This package is `@pimav/webxr-apriltag` at `2.0.3`. It is not published to npm yet — install from this folder or load [`src/index.mjs`](src/index.mjs) by URL.

Import the public API from the package root:

```js
import { createTagInLTracker, createScanPolicy, createReferenceCamera } from '@pimav/webxr-apriltag';
```

These v1 entry points were split into [WebXR-Spatial-Toolbox](https://github.com/PiMaV/WebXR-Spatial-Toolbox) (`q3.mess.engineering`):

| v1 import | Now |
|---|---|
| `@pimav/quest3-webxr-apriltag/three` | Toolbox rendering helpers |
| `@pimav/quest3-webxr-apriltag/perimeter` | `createPerimeterFence` and the forcefield |
| `@pimav/quest3-webxr-apriltag/scan` | Independent-tool scan in the toolbox |
| Main-entry hand, trail, and pill symbols (`createTagHandCoupler`, `fuseCommittedTrailSegment`, `createTagRestState`, and related symbols) | Toolbox session |

`PROFILE_SCHEMA`, `PIPELINE`, `CALIBRATION_SOLVER_VERSION`, and the `localStorage` key `webxr-apriltag/v1/` are unchanged. A calibration profile saved by v1.9.0 on the same origin still loads.

---

## Further documentation & license

- [Pose & scan contract (`docs/interface.md`)](docs/interface.md)
- [Calibration, architecture & modules (`docs/architecture.md`)](docs/architecture.md)
- [Hardware benchmarks & scope (`docs/benchmarks.md`)](docs/benchmarks.md)
- [Technical papers (EN)](https://pimav.github.io/WebXR-AprilTag/paper/_site/overview.html) · [Kurzpaper (DE)](https://pimav.github.io/WebXR-AprilTag/paper/_site/uebersicht.html) · [Mermaid diagrams](docs/diagrams.md)
- [Markers, 1:1 setup & IDs (`docs/markers.md`)](docs/markers.md)
- [Hosting & Quest test setup (`docs/hosting.md`)](docs/hosting.md)
- [Changelog (`CHANGELOG.md`)](CHANGELOG.md)

Apache-2.0. See [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

For agents: [docs/llm-brief.md](docs/llm-brief.md).
