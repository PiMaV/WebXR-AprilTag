# Demo Media Integration Guide

> **Historical / Companion App Note:** Since the `v2.0.0` repository split, the full Quest 3 spatial application (HUD, trails, perimeter) and its showcase media live in **`WebXR-Spatial-Toolbox`** (`https://q3.mess.engineering/`). Do **not** commit raw high-bitrate video captures (such as the `~170 MB` Quest 3 capture) into Git.

---

## Published Quest 3 Demo Video (YouTube)

- **Title:** *Multi-Object 6DoF AprilTag Tracking in WebXR — No Controllers, Just Hands | Quest 3*
- **Canonical URL:** `https://youtu.be/mRsKx-KSyAc` (video ID: `mRsKx-KSyAc`)
- **Thumbnail (`1280 × 720`):** `https://img.youtube.com/vi/mRsKx-KSyAc/maxresdefault.jpg`
- **Privacy-enhanced embed URL:** `https://www.youtube-nocookie.com/embed/mRsKx-KSyAc?autoplay=1&rel=0`

### Two-Repository Embedding Policy

1. **`@pimav/webxr-apriltag` (`WebXR-AprilTag`, this library repo):**
   - [`README.md`](../README.md): Links directly to `https://youtu.be/mRsKx-KSyAc` in the top callout and routing table, and renders a zero-repo-byte clickable YouTube thumbnail card (`https://img.youtube.com/vi/mRsKx-KSyAc/maxresdefault.jpg`) clearly attributed to `WebXR-Spatial-Toolbox` (`q3.mess.engineering`). (GitHub strips `<iframe>` and external `<video>` tags in Markdown.)
   - [`index.html`](../index.html): Includes lightweight external links (`Watch video (YouTube) ↗`) in `.demo-callout` and `.links` without loading an `<iframe>` or third-party scripts on the Minimal Starter AR launch page.
   - [`paper/overview.qmd`](../paper/overview.qmd) & [`paper/uebersicht.qmd`](../paper/uebersicht.qmd): Link to the Quest 3 hardware capture alongside `q3.mess.engineering`.

2. **`WebXR-Spatial-Toolbox` (`https://q3.mess.engineering/`):**
   - **`README.md`:** Displays a large clickable YouTube thumbnail preview linking to `https://youtu.be/mRsKx-KSyAc`.
   - **`index.html`:** Uses a **Click-to-Load (`youtube-nocookie.com`) facade** on non-AR browsers (`body.no-ar`, Desktop/Mobile) so an inline `<iframe>` loads **only** after the user clicks play — keeping `Enter AR` startup in the Meta Quest Browser free of third-party YouTube JavaScript, decoders, and cookies.

---

## Optional Self-Hosted Loop Clips (`< 10 MB`, H.264)

If a short, silent self-hosted hero clip (`~8–10 s`, well under GitHub's file limits) is ever added locally under `media/`:

```bash
ffmpeg -i input.mov \
  -c:v libx264 -profile:v high -level 4.1 -pix_fmt yuv420p \
  -crf 23 -movflags +faststart \
  -an \
  media/hook.mp4
```

Or with audio (`launch.mp4`):

```bash
ffmpeg -i input.mov \
  -c:v libx264 -profile:v high -level 4.1 -pix_fmt yuv420p \
  -crf 21 -movflags +faststart \
  -c:a aac -b:a 128k \
  media/launch.mp4
```

For Desktop browsers, iOS/Android Safari/Chrome, and Meta Quest Browser, `-pix_fmt yuv420p -movflags +faststart` ensures immediate streaming start, and any static dev server serving local `.mp4` assets must support `Content-Type: video/mp4` and HTTP `Range` (`206 Partial Content`) requests.
