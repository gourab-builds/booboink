<div align="center">

# Booboink

**An interactive, real-time motion and spring-physics studio.**

[![Live demo](https://img.shields.io/badge/Live%20demo-Launch-d089ad?style=for-the-badge)](https://booboink-gourab.pages.dev/)
[![Project](https://img.shields.io/badge/Project-WebGL%20Physics-17242d?style=for-the-badge)](https://github.com/gourab-builds/booboink)
[![Source](https://img.shields.io/badge/Source-GitHub-24292e?style=for-the-badge&logo=github)](https://github.com/gourab-builds/booboink)

[**Open live website**](https://booboink-gourab.pages.dev/) · [Download ZIP](https://github.com/gourab-builds/booboink/archive/refs/heads/main.zip) · [Quick start](#run-locally) · [Features](#features)

</div>

![Booboink live WebGL physics workspace](docs/readme-live-preview.png)

*Live website preview.*

**[Open the live website](https://booboink-gourab.pages.dev/)** · [Mac Motion Setup Guide](MAC-MOTION-SETUP.md) · [Local setup guide](LOCAL-GUIDE.md)

A real-time, browser-based motion and spring-physics experiment built around a fictional, stylized adult 3D model wearing a bikini. Explore the same physics using a mouse, touch screen or a supported device's motion sensors. This is a customized, independently maintained edition of [SlimeCodex/Booboink](https://github.com/SlimeCodex/Booboink), not the original author's official hosted service.

## Features

- Responsive WebGL 2 rendering with physically based materials, real-time deformation and collision-driven animation.
- Mouse and multi-touch interaction, tilt and shake input on browsers that expose device motion, and optional native Apple Silicon Mac accelerometer support through an explicitly enabled on-device helper.
- Studio, Thermal, Mesh, X-ray, Liquid Metal, Soap Bubble, Jelly, Stress Map and Touch Heat visualization modes.
- Zoom, full-screen controls, optional synthesized Web Audio and live session counters.
- Lightweight iOS-inspired Liquid Glass controls with tactile press/release animation, a marker-highlight profile badge and reduced-motion support.
- Bundled Three.js, model assets and shader code; no npm dependencies, external asset requests, accounts or analytics scripts.

## How it works

| Layer | Implementation |
| --- | --- |
| Rendering | Three.js 0.170.0, WebGL 2, GLTFLoader and a bundled GLB model |
| Model | Procedurally generated geometry, materials, fabric and skeleton using Blender Python scripts |
| Simulation | Independent damped springs driven by acceleration, drag forces and collisions; bone displacements deform the model |
| Device input | Browser DeviceMotion events, screen-orientation compensation and pointer events; optional local Mac IOKit bridge |
| Native Mac motion | Filtered acceleration at approximately 50 Hz, coherent resting-position calibration, invalid-sample rejection and a stationary dead zone |
| Visual modes | Custom GLSL shaders and material effects, lighting and temperature/stress visualization |
| UI | Native HTML/CSS, vanilla JavaScript, cached optical rim textures and Web Animations API |
| Deployment | Static Cloudflare Pages hosting; no public sensor backend or database |

The repository preserves the original spring solver and model generation. User interaction translates into forces, the solver advances independent displacement and velocity states, the rig applies the resulting transforms, and the renderer draws the result. Counters are local to the current tab and reset on reload. Sound is synthesized in the browser and starts muted.

## Run locally

### Get the project

**Download ZIP:** visit the [repository](https://github.com/gourab-builds/booboink), choose **Code → Download ZIP** (or use the [direct download](https://github.com/gourab-builds/booboink/archive/refs/heads/main.zip)), then extract the archive and open the project folder in VS Code or a terminal.

**Clone using Git:**

```bash
git clone https://github.com/gourab-builds/booboink.git
cd booboink
```

Follow the requirements and startup commands below.


Clone the repository from GitHub, then from the project directory:

```bash
python3 -m http.server 8000 --bind 127.0.0.1 --directory site
```

Open <http://127.0.0.1:8000/>. No package installation, network access or build step is needed once the source has been downloaded.

### Native Mac motion (optional)

On a supported Apple Silicon Mac, double-click **Open Booboink.command**, or run:

```bash
python3 local-tools/serve-mac.py --port 7333
```

Open <http://127.0.0.1:7333/>, enable **Mac motion**, hold the laptop still briefly for calibration, then gently move it. The optional helper requires macOS, Python 3 and Apple's command-line developer tools (clang); it is compiled locally. It reads only accelerometer data while the enabled tab is in the foreground, uses a loopback-only authenticated session, pauses when unfocused and stores no sensor readings. Hardware support varies; browser motion and pointer input remain available.

**Use native Mac motion on the live website:** double-click **Open Live Booboink.command** or start the local server with `python3 local-tools/serve-mac.py --port 7333 --allow-live`. Keep the Terminal window running, open the live website, and click **Mac motion**. In Chrome, approve site-specific loopback/local network access if prompted. In Safari, the button opens a local companion window; click **Return to Booboink** to bring the original live tab forward without navigating or resetting it; if your browser prevents focus, switch back manually. Leave the companion open. The helper listens only on `127.0.0.1`, accepts the single exact published HTTPS origin only in live mode, and sends filtered acceleration directly to the browser, not Cloudflare. Safari uses origin-checked browser messages via the local companion to avoid direct HTTPS-to-HTTP fetch restrictions. If the browser cannot connect, use the local website instead; no security setting bypass is needed. Mobile devices and laptops that expose standard browser motion can use it over HTTPS; touch and pointer input remain available. See the dedicated [Mac Motion Setup Guide](MAC-MOTION-SETUP.md) for Chrome and Safari instructions and troubleshooting, and [LOCAL-GUIDE.md](LOCAL-GUIDE.md) for local phone testing and diagnostics.

## Development and verification

```bash
node --experimental-vm-modules local-tools/test-motion.mjs
node --experimental-vm-modules local-tools/test-motion-switch.mjs
node --experimental-vm-modules local-tools/test-counter.mjs
python3 local-tools/test-bridge.py
node --experimental-vm-modules local-tools/test-live-motion.mjs
node --experimental-vm-modules local-tools/test-safari-companion.mjs
```

Use `?lite` for weaker GPUs, `?debug` for diagnostic information, and `?glass=full` to preview more expensive optical refraction. Publish only the `site/` directory to static hosting: the native helper, local binaries, keys, recordings and local development files must not be deployed.

### Rebuild the model

The prepared model is already in the repository. To generate it from source using Blender 5.1:

```bash
blender -b --factory-startup -P model/build.py -- --no-render
```

This produces `site/booboink.glb` and local output in `out/`. Omit `--no-render` to render stills.

## Project structure

```text
site/                 Static browser app and bundled assets
  js/                 Physics, input, rendering, UI and sound
  vendor/             Three.js and UI Layouts license
model/                Blender procedural model-generation scripts
local-tools/          Local Mac sensor server, native helper and tests
LOCAL-GUIDE.md        Detailed offline/local setup
LICENSE               Original MIT license and copyright
```

## Attribution and license

- Original [Booboink by SlimeCodex](https://github.com/SlimeCodex/Booboink), upstream commit `92b0769376b74b33aca9804788005060a3cc6813`, distributed under the [MIT license](LICENSE). Copyright (c) 2026 SlimeCodex.
- Bundled [Three.js](https://threejs.org/) retains its [MIT license](site/vendor/three/LICENSE).
- Liquid Glass optics adapted from [UI Layouts](https://www.ui-layouts.com/components/liquid-glass), with its [MIT license](site/vendor/ui-layouts/LICENSE).

Local motion integration, interface refinements and independent deployment maintained by [Gourab Dandapat](https://github.com/gourab-builds).
