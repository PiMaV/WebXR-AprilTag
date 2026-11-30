# Hosting

WebXR-AprilTag 2.0.0 is on `main` of [PiMaV/WebXR-AprilTag](https://github.com/PiMaV/WebXR-AprilTag). It is not tagged and not published to npm.

## This library

GitHub Pages publishes this repository from `main` at [https://pimav.github.io/WebXR-AprilTag/](https://pimav.github.io/WebXR-AprilTag/). This repository has no `CNAME`.

- [Minimal example](https://pimav.github.io/WebXR-AprilTag/examples/minimal.html)
- [Technical papers](https://pimav.github.io/WebXR-AprilTag/paper/_site/overview.html)

## Spatial demo

[https://q3.mess.engineering/](https://q3.mess.engineering/) is GitHub Pages for [PiMaV/WebXR-Spatial-Toolbox](https://github.com/PiMaV/WebXR-Spatial-Toolbox). The Quest session is [https://q3.mess.engineering/examples/quest.html](https://q3.mess.engineering/examples/quest.html). Do not add a `CNAME` for that host here.

`https://lab.ole.icu/` is the desk test origin. It is not the public site.

## Local Quest origin

The desk Caddy terminates TLS for `https://lab.ole.icu/` and forwards to port `8765` on this computer. `npm run serve:candidate` mounts:

| URL prefix | Directory | Role |
|---|---|---|
| `/ref` | `Quest3-WebXR-AprilTag` | v1.9.0 application, unchanged |
| `/core-v014` | `WebXR-AprilTag` | Quest-tested library v0.1.4, unchanged |
| `/v2` | this worktree | v2 candidate, site root is only this tree |
| `/apriltag` | this worktree | same candidate, because the toolbox import map requests `/apriltag/src/index.mjs` |
| `/toolbox` | `WebXR-Spatial-Toolbox` | spatial session |

`/apriltag` and `/v2` are the same directory. The published toolbox site vendors its own snapshot and is served at `https://q3.mess.engineering/`.
