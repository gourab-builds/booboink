import vm from "node:vm";
import fs from "node:fs";
import assert from "node:assert/strict";
import {setTimeout as delay} from "node:timers/promises";
const events=new Map(),btnListeners=new Map(),messages=[];
const origin="https://booboink-gourab.pages.dev",local="http://127.0.0.1:7333";
const nonce="12345678-1234-1234-1234-123456789abc";
let active=false,focused=true,opened=false;
const sensor={good:0,calibrated:false,permission:""};
const popup={closed:false,postMessage(m,target){assert.equal(target,local);messages.push(m)},close(){this.closed=true}};
const button={hidden:true,textContent:"Mac motion",attrs:{},setAttribute(k,v){this.attrs[k]=v},addEventListener(k,f){btnListeners.set(k,f)}};
const document={hidden:false,hasFocus:()=>focused,getElementById:()=>button,addEventListener(){}};
const liveWindow={name:"original-window-name",open(url){assert.equal(url,local+"/motion-companion.html#"+nonce);assert.equal(this.name,"booboink-view-"+nonce);opened=true;return popup}};
const context=vm.createContext({document,window:liveWindow,
  location:{hostname:"booboink-gourab.pages.dev",origin},navigator:{userAgent:"Macintosh Safari/605.1.15",maxTouchPoints:0},
  crypto:{randomUUID:()=>nonce},setTimeout,clearTimeout,setInterval,clearInterval,
  addEventListener:(n,f)=>events.set(n,f),fetch(){throw Error("Safari must not directly fetch loopback")}});
const deps=new vm.SyntheticModule(["applyMotionReading","setNativeMotion","sensor"],function(){
 this.setExport("applyMotionReading",(_g,n)=>{assert.ok(n&&active);sensor.good++;sensor.calibrated=true});
 this.setExport("setNativeMotion",v=>{active=v;sensor.calibrated=false});
 this.setExport("sensor",sensor);
},{context});
await deps.link(()=>{});await deps.evaluate();
const mod=new vm.SourceTextModule(fs.readFileSync("site/js/mac-motion.js","utf8"),{context});
await mod.link(()=>deps);await mod.evaluate();
const deliver=(type,data={},from=local)=>events.get("message")({origin:from,source:popup,data:{nonce,type,...data}});
assert.equal(button.hidden,false);assert.equal(opened,false);
btnListeners.get("click")();assert.equal(opened,true);
deliver("ready",{},"https://evil.example");assert.equal(messages.length,0);
deliver("ready");await delay(20);
assert.ok(messages.some(m=>m.type==="ack"));
const start=messages.find(m=>m.action==="start");assert.ok(start);
deliver("response",{id:start.id,status:200,body:{token:"token"}});await delay(20);
assert.ok(messages.some(m=>m.type==="stream"&&m.token==="token"));
deliver("sample",{sample:{x:0,y:9.81,z:0}},"https://evil.example");assert.equal(sensor.good,0);
deliver("sample",{sample:{x:0,y:9.81,z:0}});assert.equal(button.textContent,"Mac motion on");assert.equal(sensor.good,1);
btnListeners.get("click")();await delay(20);assert.equal(button.textContent,"Mac motion");assert.equal(popup.closed,true);assert.equal(active,false);assert.equal(liveWindow.name,"original-window-name");

// Test the actual helper document logic separately: reject foreign/unauthenticated messages.
const source=fs.readFileSync("local-tools/motion-companion.html","utf8").match(/<script>([\s\S]*?)<\/script>/)[1];
const childEvents=new Map(),sent=[],requests=[],childStatus={textContent:""},childIntervals=[];
let focusCount=0,openCalls=[],wrongClosed=false,returnTarget;
const childButtons=new Map();
const opener={closed:false,postMessage(m,target){assert.equal(target,origin);sent.push(m)},focus(){focusCount++}};
returnTarget=opener;
let tick=1000;
const child=vm.createContext({
 location:{hash:"#"+nonce},window:{opener,close(){},open(url,name){openCalls.push({url,name});return returnTarget}},
 document:{getElementById:id=>id==="status"?childStatus:{addEventListener(k,f){childButtons.set(k,f)}}},
 performance:{now:()=>tick},addEventListener:(n,f)=>childEvents.set(n,f),
 setInterval:f=>{childIntervals.push(f);return f},clearInterval(){},
 fetch:async(path)=>{requests.push(path);return {ok:true,status:200,json:async()=>({token:"local-token"})}},
 EventSource:class{constructor(path){this.path=path;}close(){this.closed=true;}}
});
vm.runInContext(source,child);
const msg=(type,fields={},from=origin)=>childEvents.get("message")({origin:from,source:opener,data:{nonce,type,...fields}});
await msg("request",{id:1,action:"start"},"https://evil.example");assert.equal(requests.length,0);
await msg("ack");
childButtons.get("click")();assert.equal(focusCount,1);assert.deepEqual(openCalls[0],{url:"",name:"booboink-view-"+nonce});
returnTarget={close(){wrongClosed=true}};childButtons.get("click")();assert.equal(wrongClosed,true);assert.equal(focusCount,1);
returnTarget=null;childButtons.get("click")();assert.equal(focusCount,1);assert.match(childStatus.textContent,/switch back/i);
await msg("request",{id:2,action:"start"});assert.equal(requests.length,0);
await msg("ping");await msg("request",{id:3,action:"start"});assert.equal(requests[0],"/api/motion/start");
await msg("stream",{token:"local-token"});assert.equal(childStatus.textContent,"Motion enabled in the live tab");
tick+=3000;childIntervals[0]();await delay(20);assert.equal(requests.at(-1),"/api/motion/stop");
console.log("PASS: Safari popup handshake, exact origins, no direct loopback fetch, calibration, close, foreground heartbeat expiry, existing named tab activation without navigation, and unexpected blank-window cleanup");
