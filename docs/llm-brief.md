# LLM brief

Browser library for AprilTag detection and metric poses relative to a measured L-angle. Tested on Meta Quest 3. `@pimav/webxr-apriltag` is at `2.0.3`. Not published to npm. Pages: `https://pimav.github.io/WebXR-AprilTag/`. The Quest demo is `https://q3.mess.engineering/` (WebXR-Spatial-Toolbox).

Runtime tracking matches WebXR-AprilTag `9dc536f` (v0.1.4), which was accepted on a Quest 3. The git history and papers come from Quest3-WebXR-AprilTag v1.9.0 (`11064e1`). Do not edit those two comparison trees or WebXR-Spatial-Toolbox `2132fd6` to “fix” this candidate.

## Do

- Keep detection, calibration, anchor lock, `createTagInLTracker`, and `createScanPolicy` in this package. One implementation.
- When a requested focus id is missing from the focus window, `detectFocusRois` searches the rest of the frame in the same job.
- Return `poseL` in metres (tag frame into the L frame), `measuredAtMs`, `xrTimeMs`, and `validity` (`accepted`, `rejected`, `withheld`, `reacquired`).
- Keep `PROFILE_SCHEMA`, `PIPELINE`, `CALIBRATION_SOLVER_VERSION`, and `localStorage` key `webxr-apriltag/v1/`.
- Leave HUD, trails, hand coupling, perimeter drawing, and the forcefield to WebXR-Spatial-Toolbox.
- Keep historical paper measurements attached to the version, hardware, and conditions written in that chapter.

## Do not

- Change scan policy, capture-time alignment, or the pose product while packaging.
- Publish this package to npm, or add a `CNAME`. `v2.0.3` is the current GitHub tag and Release. `q3.mess.engineering` belongs to the toolbox.
- Point the Pages site of this repository at the spatial session. This tree has no `examples/quest.html`.
- Treat `https://lab.ole.icu/` as a public link. It is the desk test origin.
- Add an npm install line as the public start path while `private` is true.

## Paths

- Entry: `src/index.mjs`
- Pose: `src/tag-in-l.mjs`
- Pose replay fixture: `tests/fixtures/quest-v190-pose-reference.mjs` (v1.9.0 commit `11064e1`, no sibling checkout)
- Scan: `src/scan-policy.mjs`
- Worker and WASM: `src/detector-worker.js`, `vendor/apriltag/` (from `import.meta.url`)
- Rigs: `rigs/ms-qr-main-l.json`, `rigs/ms-qr-tablet-l.json`
- Example: `index.html`, `examples/minimal.mjs` (plus `examples/minimal.html` redirect stub)
- Testing harness: `examples/testing.html`, `examples/testing.mjs`
- Contract: `docs/interface.md`
- Papers: `paper/` (Quarto). Rendered HTML lives in `paper/_site/` (`quarto render paper` regenerates it).

## Run

```fish
npm test
npm run serve:candidate
```

Quest, with that server on port 8765: `https://lab.ole.icu/v2/` (testing harness: `https://lab.ole.icu/v2/examples/testing.html`)

Toolbox against this candidate: `https://lab.ole.icu/toolbox/examples/quest.html` (import map `/apriltag/src/index.mjs` is this worktree).
