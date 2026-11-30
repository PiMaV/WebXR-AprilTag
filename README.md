# WebXR-AprilTag

Returns the pose of an AprilTag in the metre frame of a measured L-angle. Tested on Meta Quest 3.

- [Minimal example](examples/minimal.html)
- [Technical papers](paper/_site/overview.html)
- [Spatial Toolbox · Live demo](https://q3.mess.engineering/)

This repository is the tracking library. The live demo draws the HUD, hands, trails, perimeter, and forcefield.

## What does this library return?

`createTagInLTracker().measure` returns one record per detected tag. The fields an application reads are:

| Field | Meaning |
|---|---|
| `tagId` | AprilTag ID |
| `poseL` | Column-major 4×4 matrix, **metres**, mapping the tag frame into the L frame |
| `measuredAtMs` | `sample.submittedAtPerformanceMs` |
| `xrTimeMs` | `assoc.targetXrTimeMs`, the XR time aligned to that capture |
| `validity` | `accepted`, `rejected`, `withheld`, or `reacquired` |

`poseL` is built in the library as `product(lFromCamera, cvToGL(solved.pose))`. A point in the tag frame is mapped into the L frame. Translation is `poseL[12]`, `poseL[13]`, `poseL[14]` in metres. The example multiplies those components by `1000` when it prints millimetres.

## How do I run the example?

Print or open the L at 1:1, then open the minimal page in the Meta Quest Browser and enter AR. Leave the L visible, then move a generic tag (`x00–x49`).

- [Minimal example](examples/minimal.html)
- [Example source](examples/minimal.mjs)
- [1:1 targets](examples/target.html) · [A4 PDF](print/sheet_A4_eb_mess_icu_en_full_pieces_print.pdf) · [Tablet PDF](print/tablet_200x150mm_370_371_372.pdf)

Quest Browser needs HTTPS. This machine already serves `https://lab.ole.icu/` to port `8765`. Do not create a certificate. Node `>= 22`. Only one process may listen on `8765`.

```fish
cd /home/pm/Cursor/VR_XR/WebXR-AprilTag-v2-rc
npm test
npm run serve:candidate
```

On the Quest:

- Library only: [https://lab.ole.icu/v2/examples/minimal.html](https://lab.ole.icu/v2/examples/minimal.html)
- Toolbox using this candidate: [https://lab.ole.icu/toolbox/examples/quest.html](https://lab.ole.icu/toolbox/examples/quest.html)

`npm run serve:lan` serves this folder as the site root. The Quest URL is then [https://lab.ole.icu/examples/minimal.html](https://lab.ole.icu/examples/minimal.html). That process occupies port `8765` and does not also serve the comparison trees.

## Where does my application receive a pose?

The accepted example calls `measure`, then reads `tagId`, `poseL`, `xrTimeMs`, `measuredAtMs`, and `validity`:

```js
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
```

The status line formats that same matrix in the L frame. `m[12]`, `m[13]`, and `m[14]` are metres:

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

`createScanPolicy().settings({ stage })` is what the camera consumes next. The application passes the stage and the loose-tag targets. It does not build focus windows.

## Migrating from v1

v1 was the package `@pimav/quest3-webxr-apriltag` in this repository, through [v1.9.0](CHANGELOG.md). The prepared package is `@pimav/webxr-apriltag` at `2.0.0`. It is not on npm yet. Install from this folder, or load `src/index.mjs` by URL, until a release says otherwise.

Import the public API from the package root:

```js
import { createTagInLTracker, createScanPolicy, createReferenceCamera } from '@pimav/webxr-apriltag';
```

These v1 entry points are not in this package. They live in WebXR-Spatial-Toolbox:

| v1 import | Now |
|---|---|
| `@pimav/quest3-webxr-apriltag/three` | Toolbox rendering helpers |
| `@pimav/quest3-webxr-apriltag/perimeter` | `createPerimeterFence` and the forcefield |
| `@pimav/quest3-webxr-apriltag/scan` | Independent-tool scan in the toolbox |
| Main-entry hand, trail, and pill symbols (`createTagHandCoupler`, `fuseCommittedTrailSegment`, `createTagRestState`, and the rest of that group) | Toolbox session |

`PROFILE_SCHEMA`, `PIPELINE`, `CALIBRATION_SOLVER_VERSION`, and the `localStorage` key `webxr-apriltag/v1/` are unchanged. A profile saved by v1.9.0 on the same origin still loads.

## Further

- [Pose API](docs/interface.md)
- [Calibration and modules](docs/architecture.md)
- [Technical papers (EN)](paper/overview.qmd) · [Kurzreferenz (DE)](paper/uebersicht.qmd)
- [Markers and IDs](docs/markers.md)
- [Where the spatial demo is served](docs/hosting.md)
- [Changelog](CHANGELOG.md)

Apache-2.0. See [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

For agents: [docs/llm-brief.md](docs/llm-brief.md).
