// Optional on-device Mac acceleration, with a persistent-in-this-tab opt-in.
// A temporary focus change pauses the stream; returning resumes it automatically.
import { applyMotionReading, setNativeMotion, sensor } from "./input.js";
const button = document.getElementById("mac-motion");
const local = location.hostname === "127.0.0.1" || location.hostname === "localhost";
const headers = {"X-Boobo-Motion":"local-v2","Content-Type":"application/json"};
let wanted=false, foreground=true, stream=null, token=null, connecting=false;
let generation=0, blurTimer=0, sampleTimer=0, focusTimer=0, stopping=Promise.resolve();
const usable=()=>wanted && foreground && !document.hidden;

function show(state, title) {
  button.setAttribute("aria-pressed",String(wanted));
  button.textContent=({off:"Mac motion",on:"Mac motion on",paused:"Mac motion paused",connecting:"Connecting…",calibrating:"Hold still…",busy:"Mac motion busy",error:"Mac motion retry"})[state];
  button.title=title;
}
function stopToken(old) {
  if(!old)return Promise.resolve();
  return fetch("/api/motion/stop",{method:"POST",headers,body:JSON.stringify({token:old}),keepalive:true}).catch(()=>{});
}
function disconnect() {
  generation++;
  clearTimeout(sampleTimer);
  clearTimeout(focusTimer);
  const old=token;
  token=null;connecting=false;
  const previous=stream;
  stream=null;previous?.close();
  setNativeMotion(false);
  // Serialize stop with the next start to avoid closing a new hardware session.
  stopping=stopping.then(()=>stopToken(old));
  return stopping;
}
function pause() {
  if(!wanted)return;
  disconnect();
  sensor.permission="Mac bridge paused";
  show("paused","Motion paused while this tab is not in the foreground; resumes when you return");
}
function disable(reason="Enable local Mac motion") {
  wanted=false;
  clearTimeout(blurTimer);
  disconnect();
  sensor.permission="Mac bridge off";
  show("off",reason);
}
function fail(version, reason="Motion connection stopped; click to retry", state="error") {
  if(version!==generation)return;
  disconnect();
  if(!usable()) { if(wanted)pause();return; }
  // Never loop or visibly cycle the switch on a busy/failed connection.
  wanted=false;
  sensor.permission=state==="busy"?"Mac motion in use":"Mac bridge stopped";
  show(state,reason);
}
function watchdog(version, ms) {
  clearTimeout(sampleTimer);
  sampleTimer=setTimeout(()=>fail(version,"No valid motion data; click to retry"),ms);
}
async function connect(){
  if(!usable()||connecting||token)return;
  connecting=true;
  const version=++generation;
  show("connecting","Connecting to the Mac motion sensor");
  try{
    await stopping;
    if(version!==generation||!usable())return;
    const r=await fetch("/api/motion/start",{method:"POST",headers,body:"{}"});
    if(r.status===409){fail(version,"Another Booboink tab is using Mac motion. Turn it off there, then retry.","busy");return;}
    if(!r.ok)throw Error("Local sensor is not available");
    const {token:fresh}=await r.json();
    if(!fresh)throw Error("Missing local session");
    if(version!==generation||!usable()){
      stopping=stopping.then(()=>stopToken(fresh));
      return;
    }
    token=fresh;setNativeMotion(true);
    watchdog(version,8500);
    show("calibrating","Keep your Mac still while the sensor establishes its resting position");
    const current=new EventSource("/api/motion/live?token="+encodeURIComponent(token));
    stream=current;
    current.onmessage=event=>{
      if(stream!==current || version!==generation)return;
      if(!usable()){pause();return;}
      try{
        const g=JSON.parse(event.data);
        if(!["x","y","z"].every(k=>Number.isFinite(g[k])))return;
        const before=sensor.good;
        applyMotionReading(g,true);
        if(sensor.good===before)return;
        watchdog(version,connecting?3500:1300);
        // Only enable the UI once valid gravity has been calibrated.
        if(connecting && sensor.calibrated){
          connecting=false;
          sensor.permission="local Mac bridge";show("on","Disable local Mac motion");
        }
      }catch{fail(version);}
    };
    current.onerror=()=>fail(version);
  }catch{fail(version);}
}
function returnToPage(){
  clearTimeout(blurTimer);clearTimeout(focusTimer);foreground=true;
  if(wanted && !document.hidden){
    focusTimer=setTimeout(()=>{if(document.hasFocus() && usable())void connect();},120);
  }
}
button?.addEventListener("click",()=>{
  clearTimeout(blurTimer);
  if(wanted){disable();return;}
  foreground=true;wanted=true;void connect();
});
addEventListener("blur",()=>{
  // Browser chrome, dialogs and permission prompts can produce short-lived blur.
  // Stop after a small grace period only if focus really stayed elsewhere.
  clearTimeout(blurTimer);
  blurTimer=setTimeout(()=>{
    if(!document.hasFocus()){foreground=false;pause();}
  },450);
});
addEventListener("focus",returnToPage);
addEventListener("pagehide",()=>{if(wanted)disable();});
document.addEventListener("visibilitychange",()=>{
  if(document.hidden){foreground=false;pause();}
  else returnToPage();
});
if(local && button){
  fetch("/api/motion/status",{cache:"no-store"}).then(r=>r.ok?r.json():null).then(s=>{
    if(s?.available && s?.protocol===2)button.hidden=false;
  }).catch(()=>{});
}
