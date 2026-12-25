# Mac Motion Setup Guide

This guide explains how to use the built-in accelerometer on supported Apple Silicon Macs with Booboink. The browser itself does not always provide laptop motion readings, so the optional companion bridges filtered acceleration to the app. The public site never receives, records or stores your sensor measurements on its server.

- **Live website:** https://booboink-gourab.pages.dev/
- **Source repository:** https://github.com/gourab-builds/booboink

## 1. Requirements

- A supported Apple Silicon Mac (hardware compatibility depends on the model and macOS version).
- Python 3 and Apple's command-line developer tools, which provide clang. If they are missing, install Apple's official tools using `xcode-select --install` in Terminal and follow the system's installation instructions.
- A current version of Chrome or Safari. The regular local version also works when a browser restricts live-site connections.
- No npm installation, account, server subscription, password or administrator privileges are required for the companion itself.

The native helper uses an IOKit accelerometer interface. Intel Macs and unsupported hardware can still use the mouse or touch.

## 2. Get the source and start the helper

If you already have the project on your Mac, open its folder in Finder. Otherwise clone the public repository:

```bash
git clone https://github.com/gourab-builds/booboink.git
cd booboink
```

### Quick launch

- Double-click **Open Live Booboink.command** in the project folder.
- The launcher compiles the helper if necessary, starts the local loopback service and opens the published website.
- Keep its Terminal window running while you use motion. If the ordinary local launcher is already running, stop it first with **Control+C**.

Alternatively, from the project folder in Terminal:

```bash
python3 -u local-tools/serve-mac.py --port 7333 --allow-live
```

Then open the [live website](https://booboink-gourab.pages.dev/). The helper listens at `127.0.0.1:7333` only; it is not exposed to devices on your Wi-Fi network or to the internet.

## 3. Chrome

1. Open the live website in Chrome.
2. Click **Mac motion** at the bottom-left.
3. If Chrome asks whether this site can access local/loopback devices, allow the connection only if you intend to use your own helper. Do not disable browser security settings.
4. Hold your Mac still briefly during **Hold still…** calibration.
5. When the button reads **Mac motion on**, gently tilt or move the laptop to see the response.

Chrome's [Local Network Access documentation](https://developer.chrome.com/docs/modern-web-guidance/guides/security/local-network-access) explains why a public webpage may require explicit permission to communicate with a local companion. If you denied it, review this website's own site permissions (not global browser settings), and retry if you choose to grant access. Chrome can also use the [companion-window mode](https://booboink-gourab.pages.dev/?companion=1) described in the Safari section, without direct public-to-loopback fetches.

## 4. Safari

1. Start **Open Live Booboink.command** and open the published website in Safari.
2. Click **Mac motion**. Safari's compatibility path opens a small local companion window or tab.
3. If Safari blocks the popup, permit popups for this specific website if you want to proceed, then click again. Avoid changing unrelated browser or security settings.
4. Wait for **Connected — return to Booboink** in the companion, then click **Return to Booboink**. It opens a fresh, already-linked live view with the existing local companion and retires motion in the original tab. You may close the old tab, or instead manually switch back to it without pressing Return. Leave the companion open.
5. Hold still for calibration. Wait for **Mac motion on**, then gently move your Mac.

The companion is served from a local URL and communicates only with the exact published Booboink origin through browser messages. This avoids trying to bypass Safari's HTTPS-to-local-HTTP connection restrictions. Browser versions and policies can vary; if a companion window will not stay connected, use the local version below.

## 5. Local/offline fallback (Chrome or Safari)

Double-click **Open Booboink.command** instead. No live website or public-to-local network permission is needed. Or run:

```bash
python3 -u local-tools/serve-mac.py --port 7333
```

Open <http://127.0.0.1:7333/>, click **Mac motion** and hold still for calibration. The site, model, renderer and motion helper run on your Mac. The ordinary local launcher does not allow the published site's origin to connect.

## 6. Troubleshooting

| Symptom | What to do |
| --- | --- |
| Mac motion button absent | Refresh the current live page on a supported desktop Mac; check that the latest source is installed and using the correct URL. |
| Connecting… or retry | Confirm the live launcher is running. Chrome may require site-specific local network access; Safari uses the local companion window. Retry after checking the displayed guidance. |
| Port 7333 already in use | Stop the existing Booboink launcher before starting the other mode. |
| Mac motion busy | Another tab has the native sensor. Turn motion off there before retrying. |
| Hold still… | Place the Mac on a stable surface until calibration completes. |
| No response | Check that motion is on; gently tilt the device. Supported sensors are hardware-dependent. Use pointer interaction if the helper reports that hardware is unavailable. |
| Works locally but not online | The browser may restrict public-to-local connections. The local version is the reliable fallback, and no certificates or security bypasses are required. |

## 7. Privacy and shutdown

Motion uses filtered acceleration in the active browser session. Invalid samples and small stationary vibrations are rejected, and resting-position calibration suppresses unwanted motion. The helper does not need the camera, microphone or location. There is no sensor database, internet listening port, background recording, or remote telemetry. Switching away pauses motion; returning to the enabled tab resumes it. To stop, click the switch, close the companion or stop the helper with **Control+C**. If you intentionally grant browser permission, you can revoke that site's permission at any time.

**Developer tests:** the repository contains deterministic motion, session-switch, cross-origin, companion and counter regression tests. The physical sensor depends on the specific Mac; tests do not claim universal hardware compatibility.
