# Hosting

Prepared locally as WebXR-AprilTag 2.0.0. Nothing in this document has been deployed.

## What is public today

`https://q3.mess.engineering/` is GitHub Pages for [PiMaV/Quest3-WebXR-AprilTag](https://github.com/PiMaV/Quest3-WebXR-AprilTag). The repository root contains `CNAME` with `q3.mess.engineering`. The live tree is `main` at v1.9.0 (`11064e1`).

These URLs are that deployment:

- `https://q3.mess.engineering/`
- `https://q3.mess.engineering/examples/quest.html`
- `https://q3.mess.engineering/examples/target.html`
- `https://q3.mess.engineering/paper/_site/overview.html`

There is no verified public URL for WebXR-Spatial-Toolbox. `https://lab.ole.icu/` is the desk test origin. It is not the public site.

## How the current demo stays up

`examples/quest.html` is the v1.9.0 spatial session. This branch does not contain that file. Publishing `release/v2` onto GitHub Pages would remove `https://q3.mess.engineering/examples/quest.html`.

Until the toolbox has its own public URL, keep Pages on the v1.9.0 tree (`main`, tag `v1.9.0`). Do not merge this branch to `main` and do not change the Pages source as part of the local preparation.

The planned GitHub rename is `Quest3-WebXR-AprilTag` → `WebXR-AprilTag`. It has not been done. A rename keeps the Pages site and the `CNAME` with the repository. It does not by itself preserve `examples/quest.html` if `main` no longer has that file.

## Local Quest origin

The desk Caddy terminates TLS for `https://lab.ole.icu/` and forwards to port `8765` on this computer. `npm run serve:candidate` mounts:

| URL prefix | Directory | Role |
|---|---|---|
| `/ref` | `Quest3-WebXR-AprilTag` | v1.9.0 application, unchanged |
| `/core-v014` | `WebXR-AprilTag` | Quest-tested library v0.1.4, unchanged |
| `/v2` | this worktree | v2 candidate, site root is only this tree |
| `/apriltag` | this worktree | same candidate, because the toolbox import map requests `/apriltag/src/index.mjs` |
| `/toolbox` | `WebXR-Spatial-Toolbox` | spatial session at `2132fd6` |

`/apriltag` and `/v2` are the same directory. The toolbox page does not contain a second copy of the tracker.
