// Optional on-device Mac acceleration, with a persistent-in-this-tab opt-in.
// A temporary focus change pauses the stream; returning resumes it automatically.
import { applyMotionReading, setNativeMotion, sensor } from "./input.js";
const button = document.getElementById("mac-motion");
const local = location.hostname === "127.0.0.1" || location.hostname === "localhost";
const published = location.origin === "https://booboink-gourab.pages.dev";
const macDesktop = typeof navigator!=="undefined" && /Macintosh|Mac OS X/.test(navigator.userAgent) && !(navigator.maxTouchPoints>1);
const hosted = published && macDesktop;
const endpoint = path=>hosted?"http://127.0.0.1:7333"+path:path;
const chromium = hosted && /Chrome\/|Chromium\/|Edg\//.test(navigator.userAgent);
const safariCompanion=hosted && (!chromium || /(?:^|[?&])companion=1(?:&|$)/.test(location.search||""));
const bridgeFetch=(path,options={})=>safariCompanion?companionRequest(path,options):fetch(endpoint(path),hosted?{
  ...options,mode:"cors",credentials:"omit",...(chromium?{targetAddressSpace:"loopback"}:{})
}:options);
const headers = {"X-Boobo-Motion":"local-v2","Content-Type":"application/json"};
let wanted=false, foreground=true, stream=null, token=null, connecting=false;
let generation=0, blurTimer=0, sampleTimer=0, focusTimer=0, stopping=Promise.resolve();
let startupTimer=0,startController=null;
const usable=()=>wanted && foreground && !document.hidden;

function show(state, title) {
  button.setAttribute("aria-pressed",String(wanted));
  button.textContent=({off:"Mac motion",on:"Mac motion on",paused:"Mac motion paused",connecting:"Connecting…",calibrating:"Hold still…",busy:"Mac motion busy",error:"Mac motion retry"})[state];
  button.title=title;
}
function stopToken(old) {
  if(!old)return Promise.resolve();
  return bridgeFetch("/api/motion/stop",{method:"POST",headers,body:JSON.stringify({token:old}),keepalive:true,...(!safariCompanion&&hosted&&typeof AbortSignal!=="undefined"&&AbortSignal.timeout?{signal:AbortSignal.timeout(4000)}:{})}).catch(()=>{});
}
function disconnect() {
  generation++;
  clearTimeout(sampleTimer);
  clearTimeout(startupTimer);
  startController?.abort();startController=null;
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
  if(safariCompanion)closeCompanion();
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
  if(safariCompanion && !companion?.ready){show("paused","Open the local companion, then return to this website");return;}
  connecting=true;
  const version=++generation;
  show("connecting","Connecting to the Mac motion sensor");
  try{
    await stopping;
    if(version!==generation||!usable())return;
    if(hosted && !safariCompanion){
      startController=new AbortController();
      startupTimer=setTimeout(()=>startController?.abort(),25000);
    }
    const r=await bridgeFetch("/api/motion/start",{method:"POST",headers,body:"{}",...(startController?{signal:startController.signal}:{})});
    clearTimeout(startupTimer);startController=null;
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
    const current=safariCompanion?companionStream(token):hosted?hostedStream("/api/motion/live?token="+encodeURIComponent(token)):new EventSource("/api/motion/live?token="+encodeURIComponent(token));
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
    current.onerror=()=>{
      const wasConnecting=connecting;
      fail(version,hosted?"Local connection stopped; retry or open the local version":"Motion connection stopped; click to retry");
      if(hosted && wasConnecting && !wanted && version+1===generation)document.getElementById("motion-help")?.showModal();
    };
  }catch{
    fail(version,hosted?"Start Open Live Booboink.command and allow local connection; click to retry":"Motion connection stopped; click to retry");
    if(hosted && !wanted && version+1===generation)document.getElementById("motion-help")?.showModal();
  }
}
// Fetch streaming keeps access to the loopback helper limited to this tab,
// using the browser's normal local-network permission when it is required.
function hostedStream(path){
  const controller=new AbortController();
  const current={onmessage:null,onerror:null,close(){controller.abort();}};
  void (async()=>{
    try{
      const response=await bridgeFetch(path,{signal:controller.signal,cache:"no-store",headers:{"X-Boobo-Motion":"local-v2"}});
      if(!response.ok || !response.body)throw Error("Bridge stream unavailable");
      const reader=response.body.getReader();
      const decoder=new TextDecoder();
      let pending="";
      try{
        while(!controller.signal.aborted){
          const {value,done}=await reader.read();
          if(done)break;
          pending+=decoder.decode(value,{stream:true});
          if(pending.length>65536)throw Error("Invalid motion stream");
          let end;
          while((end=pending.indexOf("\n"))>=0){
            const line=pending.slice(0,end).trim();pending=pending.slice(end+1);
            if(line.startsWith("data:"))current.onmessage?.({data:line.slice(5).trim()});
          }
        }
      }finally{reader.releaseLock();}
      if(!controller.signal.aborted)current.onerror?.();
    }catch{if(!controller.signal.aborted)current.onerror?.();}
  })();
  return current;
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
  foreground=true;wanted=true;
  if(safariCompanion){
    if(!openCompanion()){wanted=false;show("error","Allow this site's companion popup, or use the local version");document.getElementById("motion-help")?.showModal();return;}
    if(!companion.ready){show("paused","Keep the local companion open and return to this tab");return;}
  }
  void connect();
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
// Safari can block HTTPS-to-HTTP loopback fetches. Its alternative uses a
// user-opened top-level local companion and origin-checked postMessage instead.
// No iframe, insecure browser flag, certificate installation or remote relay.
const companionOrigin="http://127.0.0.1:7333";
let companion=null;
const closeCompanion=(notify=true)=>{
  const c=companion;companion=null;
  if(!c)return;
  clearInterval(c.pulse);clearTimeout(c.readyTimer);
  for(const p of c.pending.values()){clearTimeout(p.timeout);p.reject(Error("Companion closed"));}
  c.pending.clear();
  if(notify)try{c.window.postMessage({nonce:c.nonce,type:"close"},companionOrigin);c.window.close();}catch{}
};
function sendCompanion(message){
  if(!companion || companion.window.closed)throw Error("Companion closed");
  companion.window.postMessage({nonce:companion.nonce,...message},companionOrigin);
}
function openCompanion(){
  if(companion && !companion.window.closed)return true;
  closeCompanion();
  const nonce=crypto.randomUUID(),popup=window.open(companionOrigin+"/motion-companion.html#"+nonce,"booboink-motion-"+nonce,"popup,width=440,height=340");
  if(!popup)return false;
  registerCompanion(popup,nonce,false);
  return true;
}
function registerCompanion(popup,nonce,adopted){
  const c={window:popup,nonce,adopted,ready:false,pending:new Map(),stream:null,next:0,pulse:0,readyTimer:0};
  companion=c;
  const pulse=()=>{
    if(companion!==c)return;
    if(c.window.closed){closeCompanion(false);if(wanted)disable("Companion closed; click to reconnect");return;}
    if(!c.ready&&c.adopted)sendCompanion({type:"adopt"});
    if(c.ready && wanted && foreground && !document.hidden && document.hasFocus())sendCompanion({type:"ping"});
  };
  c.pulse=setInterval(pulse,600);
  c.readyTimer=setTimeout(()=>{
    if(companion===c&&!c.ready){closeCompanion(!c.adopted);if(wanted){disable("Start Open Live Booboink.command, then retry");show("error","Local companion did not connect");if(!document.hidden)document.getElementById("motion-help")?.showModal();}}
  },15000);
  if(adopted)pulse();
}

function companionRequest(path,options={}){
  if(!companion?.ready)return Promise.reject(Error("Companion not ready"));
  const c=companion,id=++c.next;
  const action=path.endsWith("/start")?"start":path.endsWith("/stop")?"stop":"invalid";
  if(action==="invalid")return Promise.reject(Error("Invalid companion endpoint"));
  return new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>{c.pending.delete(id);reject(Error("Companion timed out"));},5000);
    c.pending.set(id,{resolve,reject,timeout});
    try{if(action==="start")sendCompanion({type:"ping"});
      sendCompanion({type:"request",id,action,body:options.body||"{}"});
    }catch(e){clearTimeout(timeout);c.pending.delete(id);reject(e);}
  });
}
function companionStream(session){
  const c=companion;
  const current={onmessage:null,onerror:null,close(){if(c?.stream===current){c.stream=null;try{sendCompanion({type:"stop-stream",token:session});}catch{}}}};
  if(!c)return current;
  c.stream=current;sendCompanion({type:"stream",token:session});
  return current;
}
if(safariCompanion)addEventListener("message",event=>{
  const c=companion,m=event.data;
  if(!c || event.origin!==companionOrigin || event.source!==c.window || !m || m.nonce!==c.nonce)return;
  if(m.type==="ready"){
    if(c.ready)return;
    c.ready=true;clearTimeout(c.readyTimer);
    sendCompanion({type:"ack"});
    if(c.adopted)history.replaceState(null,"",location.pathname+location.search);
    if(wanted && !document.hidden && document.hasFocus()){foreground=true;void connect();}
    else if(wanted)show("paused","Return to the main Booboink tab to start motion");
  }else if(m.type==="handoff"){
    // The companion was explicitly handed to a newly opened live view.
    // Retire this tab without closing the shared companion or its new session.
    wanted=false;clearTimeout(blurTimer);
    closeCompanion(false);disconnect();
    sensor.permission="Mac bridge transferred";
    show("off","Mac motion moved to the connected Booboink view");
  }else if(m.type==="response"){
    const pending=c.pending.get(m.id);if(!pending)return;
    clearTimeout(pending.timeout);c.pending.delete(m.id);
    pending.resolve({status:m.status,ok:m.status>=200&&m.status<300,json:async()=>m.body});
  }else if(m.type==="sample")c.stream?.onmessage?.({data:JSON.stringify(m.sample)});
  else if(m.type==="stream-ended")c.stream?.onerror?.();
});
if(hosted && button){
  button.hidden=false;
  button.title="Enable Mac motion using the local companion app";
  const handoff=safariCompanion && /^#motion=([0-9a-f-]{36})$/i.exec(location.hash||"");
  if(handoff && window.opener){
    wanted=true;foreground=!document.hidden&&document.hasFocus();
    show("paused","Connecting this view to the local companion");
    registerCompanion(window.opener,handoff[1],true);
  }
}else if(local && button){
  fetch("/api/motion/status",{cache:"no-store"}).then(r=>r.ok?r.json():null).then(s=>{
    if(s?.available && s?.protocol===2)button.hidden=false;
  }).catch(()=>{});
}
