// What moves the springs: the motion sensor (shake and tilt) and fingers dragging.
import * as THREE from "three";
import { drive, nudge, springs } from "./physics.js";
import { camera, metresPerPixel } from "./stage.js";

const SHAKE_GAIN = 1.5, TILT_GAIN = 0.35, GRAVITY_BLEND = 0.04, GRAVITY = 9.81;
const DRAG_GAIN = 6.0, GRAB_RADIUS = 0.085, DRAG_MEMORY_MS = 1000;
// Android reports the reaction to gravity (+9.81 on the axis pointing up); iOS reports the opposite sign.
const IOS = /iPad|iPhone|iPod/.test(navigator.userAgent);

// Read by the debug readout.
export const sensor = { raw: 0, good: 0, permission: "not needed", felt: new THREE.Vector3(), calibrated: false };
let nativeMotion = false;

const felt = sensor.felt, gravity = new THREE.Vector3(), point = new THREE.Vector3();
const nativeRest = new THREE.Vector3(), nativeSum = new THREE.Vector3(), nativeSample = new THREE.Vector3();
const nativeDelta = new THREE.Vector3();
let nativeCount=0;
const NATIVE_CALIBRATION_SAMPLES=12, NATIVE_STABLE_WINDOW=.60, NATIVE_DEADZONE=.44;

// A native local session stops cleanly without leaving a stale acceleration.
export function resetMotionInput() {
  gravity.set(0, 0, 0);
  felt.set(0, 0, 0);
  drive.set(0, 0, 0);
  nativeRest.set(0,0,0); nativeSum.set(0,0,0); nativeCount=0;
  sensor.calibrated=false;
}

// ?pull=x,y,z holds a constant acceleration, to check a pose where there is no sensor.
const pull = new URLSearchParams(location.search).get("pull");
if (pull) drive.fromArray(pull.split(",").map(Number));

// One input path for real browser events and the local Mac bridge. A native
// sample is already converted to upright screen coordinates; don't apply iOS's sign flip.
export function setNativeMotion(enabled) {
  nativeMotion = enabled;
  resetMotionInput();
}
export function applyMotionReading(g, native = false) {
  if (nativeMotion !== native) return;
  sensor.raw++;
  if (!g || ![g.x, g.y, g.z].every(Number.isFinite)) return;
  if(native){
    nativeSample.set(g.x,g.y,g.z);
    const magnitude=nativeSample.length();
    // All-zero samples are an idle/invalid Mac interface, not a physical shake.
    if(magnitude<GRAVITY*.30 || magnitude>GRAVITY*5)return;
    sensor.good++;
    felt.copy(nativeSample);
    if(!sensor.calibrated){
      // Only calibrate against several coherent measurements near one g.
      if(magnitude<GRAVITY*.60 || magnitude>GRAVITY*1.40){
        nativeCount=0;nativeSum.set(0,0,0);return;
      }
      if(nativeCount && nativeSample.distanceTo(nativeDelta.copy(nativeSum).divideScalar(nativeCount))>NATIVE_STABLE_WINDOW){
        nativeCount=0;nativeSum.set(0,0,0);
      }
      nativeCount++;nativeSum.add(nativeSample);drive.set(0,0,0);
      if(nativeCount<NATIVE_CALIBRATION_SAMPLES)return;
      nativeRest.copy(nativeSum).divideScalar(nativeCount);
      gravity.set(0,GRAVITY,0);sensor.calibrated=true;
      return;
    }
    nativeDelta.copy(nativeSample).sub(nativeRest);
    const n=nativeDelta.length();
    // Smooth radial dead zone removes stillness noise without killing real tilts.
    nativeDelta.multiplyScalar(n>NATIVE_DEADZONE?1-NATIVE_DEADZONE/n:0);
    felt.copy(nativeDelta);felt.y+=GRAVITY;
  }else{
    sensor.good++;
  }
  const sign = !native && IOS ? -1 : 1, a = THREE.MathUtils.degToRad(screen.orientation?.angle ?? 0);
  if(!native){
    const c = Math.cos(a), sn = Math.sin(a), ax = g.x * sign, ay = g.y * sign;
    felt.set(ax * c - ay * sn, ax * sn + ay * c, g.z * sign);
  }
  if (gravity.lengthSq() === 0) gravity.copy(felt);
  gravity.lerp(felt, GRAVITY_BLEND);
  drive.copy(gravity).sub(felt).multiplyScalar(SHAKE_GAIN);
  drive.x -= gravity.x * TILT_GAIN;
  drive.y -= (gravity.y - GRAVITY) * TILT_GAIN;
  drive.z -= gravity.z * TILT_GAIN;
  if(native)drive.clampLength(0,20);
}
addEventListener("devicemotion", (e) => applyMotionReading(e.accelerationIncludingGravity));

// iOS only grants the motion sensor from a tap, and only on click, not on pointerdown.
addEventListener("click", (e) => {
  if (nativeMotion || e.target.closest?.("a, #mac-motion")) return;
  if (typeof DeviceMotionEvent !== "undefined" && DeviceMotionEvent.requestPermission) {
    DeviceMotionEvent.requestPermission().then(
      (answer) => { sensor.permission = answer; },
      (err) => { sensor.permission = "error " + err.message; });
  }
});

// Each finger holds the breast it landed on, so two fingers move the two sides independently.
const held = new Map();
let draggedAt = -Infinity, sweep;

export function onDrag(fn) {
  sweep = fn;
}

// Whether a finger moved a mass just now: a boink that follows is the finger's doing, not a shake's.
export function dragging() {
  return performance.now() - draggedAt < DRAG_MEMORY_MS;
}

function springAt(x, y) {
  let best = null, reach = GRAB_RADIUS / metresPerPixel;
  for (const s of springs) {
    s.bone.getWorldPosition(point).project(camera);
    const d = Math.hypot((point.x * 0.5 + 0.5) * innerWidth - x, (0.5 - point.y * 0.5) * innerHeight - y);
    if (d < reach) [best, reach] = [s, d];
  }
  return best;
}

addEventListener("pointerdown", (e) => {
  if (e.target.closest?.("button, a, dialog")) return;
  held.set(e.pointerId, { spring: springAt(e.clientX, e.clientY), x: e.clientX, y: e.clientY });
});
for (const type of ["pointerup", "pointercancel"]) addEventListener(type, (e) => held.delete(e.pointerId));
addEventListener("pointermove", (e) => {
  const grip = held.get(e.pointerId);
  if (!grip) return;
  if (grip.spring) {
    draggedAt = performance.now();
    const gain = metresPerPixel * DRAG_GAIN;
    nudge(grip.spring, (e.clientX - grip.x) * gain, (grip.y - e.clientY) * gain);
  }
  sweep?.(e.pointerId, grip.x, grip.y, e.clientX, e.clientY);
  grip.x = e.clientX;
  grip.y = e.clientY;
});
