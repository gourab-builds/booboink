import vm from "node:vm";
import fs from "node:fs";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
const listeners = new Map(), pageListeners = new Map(), buttonListeners = new Map(), streams=[];
const button = {hidden:true,textContent:"Mac motion",title:"",attrs:{},
  setAttribute(k,v){this.attrs[k]=v;},addEventListener(k,f){buttonListeners.set(k,f);}};
let focused=true, active=false, reads=0, startCount=0, stops=0, lastToken=null;
const sensor={permission:"",good:0,calibrated:false};
const doc={hidden:false,hasFocus:()=>focused,getElementById:()=>button,addEventListener(k,f){pageListeners.set(k,f);}};
const ctx=vm.createContext({
  document:doc,location:{hostname:"127.0.0.1"},
  addEventListener(k,f){listeners.set(k,f);},
  setTimeout,clearTimeout,
  fetch:async (url,opts)=>{
    if(url.includes("/status"))return {ok:true,json:async()=>({available:true,protocol:2})};
    if(url.includes("/start")){lastToken="t"+(++startCount);return {ok:true,json:async()=>({token:lastToken})};}
    if(url.includes("/stop")){stops++;return {ok:true,json:async()=>({stopped:true})};}
    throw Error(url);
  },
  EventSource:class{constructor(){streams.push(this);}close(){this.closed=true;}},
});
const deps=new vm.SyntheticModule(["applyMotionReading","setNativeMotion","sensor"],function(){
 this.setExport("applyMotionReading",(_g,src)=>{assert.ok(src&&active);reads++;sensor.good++;sensor.calibrated=true;});
 this.setExport("setNativeMotion",(v)=>{active=v;sensor.calibrated=false;});
 this.setExport("sensor",sensor);
},{context:ctx});
await deps.link(()=>{});
await deps.evaluate();
const entry=new vm.SourceTextModule(fs.readFileSync("site/js/mac-motion.js","utf8"),{context:ctx});
await entry.link(()=>deps);await entry.evaluate();
const tick=()=>delay(20);
const read=()=>streams.at(-1).onmessage({data:'{"x":0,"y":9.81,"z":0}'});
await tick();
assert.equal(button.hidden,false);
buttonListeners.get("click")();await tick();read();
assert.equal(button.textContent,"Mac motion on");assert.equal(reads,1);
focused=false;listeners.get("blur")();await delay(80);focused=true;listeners.get("focus")();await delay(500);
assert.equal(button.textContent,"Mac motion on");assert.equal(startCount,1);
focused=false;listeners.get("blur")();await delay(510);
assert.equal(button.textContent,"Mac motion paused");assert.equal(button.attrs["aria-pressed"],"true");assert.equal(active,false);
focused=true;listeners.get("focus")();await delay(160);read();assert.equal(button.textContent,"Mac motion on");assert.equal(startCount,2);
doc.hidden=true;pageListeners.get("visibilitychange")();await tick();assert.equal(active,false);assert.equal(button.textContent,"Mac motion paused");
doc.hidden=false;pageListeners.get("visibilitychange")();await delay(160);read();assert.equal(button.textContent,"Mac motion on");
buttonListeners.get("click")();await tick();assert.equal(button.attrs["aria-pressed"],"false");assert.equal(active,false);
assert.equal(stops,3);
console.log("PASS: stable transient focus, genuine blur pause, return resume, hidden-tab pause, visible-tab resume, direct motion feed and manual off.");
