# Local Booboink

This is the full official MIT-licensed repository from SlimeCodex, downloaded at upstream commit `92b0769376b74b33aca9804788005060a3cc6813`. The original license, Blender model-generation scripts, prepared GLB, Three.js and every site asset are included. The original physics and rendering modules and 3D model are unchanged. The input module adds optional native Mac calibration, invalid-sample filtering and stationary noise suppression; the browser-native motion equations and spring simulation are unchanged. Local interface changes: the coffee button is removed, and the GitHub button points to Gourab's public profile. The original MIT credit remains in Privacy and LICENSE.txt.

## Mac
Double-click **Open Booboink.command** from this folder. Your default browser opens the loopback URL http://127.0.0.1:7333/. Keep the launcher Terminal window open. On Apple Silicon Macs, click the **Mac motion** switch in the bottom-left corner to activate the built-in accelerometer. Keep the laptop still for the brief initial calibration, then gently tilt or move it while the page remains focused; click again to stop. The sensor pauses when leaving the tab or window and resumes automatically when returning to the same enabled tab. Closing or reloading the page disables the switch; it must be enabled again. No sudo, network exposure, persistent permission, background recording, or transmission outside the computer is required. Closing it stops the server; double-click again after restarting the Mac. No npm installation or internet connection is needed. Use `?debug` to inspect valid device motion events and FPS, or `?lite` on weaker graphics hardware.

## Public website with native Mac motion
Double-click **Open Live Booboink.command** instead of the normal local launcher. If the ordinary local launcher is currently running, stop it first (Control+C in its Terminal). Live mode uses the same loopback port 7333 and allows only the exact HTTPS origin `https://booboink-gourab.pages.dev` to connect, with session tokens bound to their originating site. It does not open that port to the internet. Click **Mac motion** on the published website and, if offered, grant the browser's local network connection permission. The helper and foreground-only stream must remain running; close the helper to revoke availability. Safari uses the local companion window and origin-checked messaging rather than a direct HTTPS-to-HTTP fetch. Click **Return to Booboink** to bring the existing live view forward without opening a new tab or resetting it. If browser focus is restricted, switch back manually. See [MAC-MOTION-SETUP.md](MAC-MOTION-SETUP.md) for step-by-step instructions. The local URL remains the reliable fallback. Do not bypass browser security warnings.

## Phone
On a trusted Wi-Fi network, double-click **Open Phone Test.command** and use the HTTPS address printed in Terminal. This optional launcher binds to the Mac's private LAN address only and creates a self-signed certificate with that IP in its subject alternative name. The original upstream TLS server and static handler are reused. A separate trusted HTTPS certificate and key may be supplied with `python3 local-tools/serve-phone.py --cert PATH --key PATH`. No certificate is installed or trusted automatically. The phone must trust the certificate or use a valid trusted HTTPS setup before browser motion events can work. Do not disable browser security or ignore certificate warnings. If a trusted connection is not available, use the desktop copy; touch/drag is also supported by the original application. Stop the phone server with Control+C when finished.

Tap the app once to request motion permission if your browser supports it. On the debug screen, watch the **good** events per second and the acceleration values while you gently tilt or move your device. If the values stay at zero, that browser is not providing actual sensor readings. A physical accelerometer alone does not guarantee web access. The original source's motion handling, orientation transform, gravity filtering and spring simulation remain intact; the Mac bridge supplies the same type of motion event. The optional Mac helper uses only the accelerometer through IOKit, with a local-only filtered stream, no gyro and no stored samples. No camera, microphone, background tracking or external sensor transmission is added. The native interface is hardware- and macOS-dependent; ordinary browser motion works wherever supported, and pointer input always remains available.

## Testing
```sh
node --experimental-vm-modules local-tools/test-motion.mjs
node --experimental-vm-modules local-tools/test-motion-switch.mjs
node --experimental-vm-modules local-tools/test-counter.mjs
python3 local-tools/test-bridge.py
node --experimental-vm-modules local-tools/test-live-motion.mjs
node --experimental-vm-modules local-tools/test-safari-companion.mjs
```
Counters remain strictly per-tab in both hosted and local copies and reset on reload: the upstream public shared-counter backend is not included. All other original features are included.

## UI finish
Liquid Glass control optics adapted from [UI Layouts](https://www.ui-layouts.com/components/liquid-glass) under MIT. License in `site/vendor/ui-layouts/LICENSE`. The CSS/vanilla-JS adaptation uses small resize-cached optical maps, the lightweight static optical rim by default, optional live backdrop refraction using `?glass=full` (and native blur in Safari), and a spring-like press/release response; no React or additional WebGL renderer.

### Native motion stability
The bridge discards zero-vector/invalid hardware reports, calibrates to the resting position, applies a small stationary dead zone, and rejects stale or competing tabs. Only one local tab can own the sensor at a time; turn off motion in the other tab before enabling it elsewhere. Refresh old tabs after an update.
