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
const context=vm.createContext({document,window:{open(url){assert.equal(url,local+"/motion-companion.html#"+nonce);opened=true;return popup}},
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
deliver("handoff");await delay(20);assert.equal(button.textContent,"Mac motion");assert.equal(popup.closed,false);assert.equal(active,false);assert.ok(!messages.some(m=>m.type==="close"));

// Test the actual helper document logic separately: reject foreign/unauthenticated messages.
const source=fs.readFileSync("local-tools/motion-companion.html","utf8").match(/<script>([\s\S]*?)<\/script>/)[1];
const childEvents=new Map(),sent=[],requests=[],childStatus={textContent:""},childIntervals=[];
const opener={closed:false,postMessage(m,target){assert.equal(target,origin);sent.push(m)},focus(){}};
const adoptedMessages=[],adopted={closed:false,postMessage(m,target){assert.equal(target,origin);adoptedMessages.push(m)}};
const childButtons=new Map();
let destination;
let tick=1000;
const child=vm.createContext({
 location:{hash:"#"+nonce},window:{opener,close(){},open(url,target){assert.equal(target,"_blank");destination=url;return adopted}},
 document:{getElementById:id=>id==="status"?childStatus:{addEventListener(k,f){childButtons.set(k,f)}}},
 crypto:{getRandomValues:a=>a.fill(7)},setTimeout,clearTimeout,
 performance:{now:()=>tick},addEventListener:(n,f)=>childEvents.set(n,f),
 setInterval:f=>{childIntervals.push(f);return f},clearInterval(){},
 fetch:async(path)=>{requests.push(path);return {ok:true,status:200,json:async()=>({token:"local-token"})}},
 EventSource:class{constructor(path){this.path=path;}close(){this.closed=true;}}
});
vm.runInContext(source,child);
const msg=(type,fields={},from=origin)=>childEvents.get("message")({origin:from,source:opener,data:{nonce,type,...fields}});
await msg("request",{id:1,action:"start"},"https://evil.example");assert.equal(requests.length,0);
await msg("ack");await msg("request",{id:2,action:"start"});assert.equal(requests.length,0);
await msg("ping");await msg("request",{id:3,action:"start"});assert.equal(requests[0],"/api/motion/start");
await msg("stream",{token:"local-token"});assert.equal(childStatus.textContent,"Motion enabled in the live tab");
tick+=3000;childIntervals[0]();await delay(20);assert.equal(requests.at(-1),"/api/motion/stop");
childButtons.get("click")();
const handoff=new URL(destination);assert.equal(handoff.origin,origin);assert.equal(handoff.search,"?companion=1");
const nextNonce=handoff.hash.slice("#motion=".length);
const newMsg=(type,fields={},from=origin)=>childEvents.get("message")({origin:from,source:adopted,data:{nonce:nextNonce,type,...fields}});
await newMsg("adopt",{},"https://evil.example");assert.equal(adoptedMessages.length,0);
await newMsg("adopt");assert.ok(sent.some(m=>m.type==="handoff"));assert.ok(adoptedMessages.some(m=>m.type==="ready"));
await msg("ping");await msg("request",{id:4,action:"start"});assert.equal(requests.length,2);
await newMsg("ack");await newMsg("ping");await newMsg("request",{id:1,action:"start"});assert.equal(requests.at(-1),"/api/motion/start");
await newMsg("request",{id:2,action:"stop"});assert.equal(requests.at(-1),"/api/motion/stop");
console.log("PASS: Safari popup handshake, exact origins, no direct loopback fetch, calibration, close, foreground heartbeat expiry and connected-view handoff");

// A newly opened live page only activates after adoption by the exact local
// companion; incorrect senders cannot enable motion.
const adopEvents=new Map(),adopButtonEvents=new Map(),adopSent=[];
let activeNew=false,cleanURL=null;
const adoptedSensor={good:0,calibrated:false,permission:""};
const companionWindow={closed:false,postMessage(m,target){assert.equal(target,local);adopSent.push(m)},close(){this.closed=true}};
const adoptedButton={hidden:true,textContent:"Mac motion",attrs:{},setAttribute(k,v){this.attrs[k]=v},addEventListener(k,f){adopButtonEvents.set(k,f)}};
const adoptedDoc={hidden:false,hasFocus:()=>true,getElementById:()=>adoptedButton,addEventListener(){}};
const ctx2=vm.createContext({document:adoptedDoc,window:{opener:companionWindow},location:{hostname:"booboink-gourab.pages.dev",origin,pathname:"/",search:"?companion=1",hash:"#motion="+nextNonce},history:{replaceState(_a,_b,url){cleanURL=url}},navigator:{userAgent:"Macintosh Safari/605.1.15",maxTouchPoints:0},setTimeout,clearTimeout,setInterval,clearInterval,addEventListener:(n,f)=>adopEvents.set(n,f),fetch(){throw Error("unexpected fetch")}});
const deps2=new vm.SyntheticModule(["applyMotionReading","setNativeMotion","sensor"],function(){
this.setExport("applyMotionReading",(_g,n)=>{assert.ok(n&&activeNew);adoptedSensor.good++;adoptedSensor.calibrated=true});
this.setExport("setNativeMotion",v=>{activeNew=v;adoptedSensor.calibrated=false});
this.setExport("sensor",adoptedSensor);
},{context:ctx2});
await deps2.link(()=>{});await deps2.evaluate();
const mod2=new vm.SourceTextModule(fs.readFileSync("site/js/mac-motion.js","utf8"),{context:ctx2});await mod2.link(()=>deps2);await mod2.evaluate();
const fromCompanion=(type,fields={},from=local)=>adopEvents.get("message")({origin:from,source:companionWindow,data:{nonce:nextNonce,type,...fields}});
assert.ok(adopSent.some(m=>m.type==="adopt"));assert.ok(!adopSent.some(m=>m.action==="start"));
fromCompanion("ready",{},"https://evil.example");assert.ok(!adopSent.some(m=>m.action==="start"));
fromCompanion("ready");await delay(20);assert.equal(cleanURL,"/?companion=1");
const req=adopSent.find(m=>m.action==="start");assert.ok(req);
fromCompanion("response",{id:req.id,status:200,body:{token:"adopted-motion"}});await delay(20);
fromCompanion("sample",{sample:{x:0,y:9.81,z:0}});assert.equal(adoptedButton.textContent,"Mac motion on");
adopButtonEvents.get("click")();await delay(20);assert.equal(companionWindow.closed,true);assert.equal(activeNew,false);
console.log("PASS: new live view adopts existing companion, calibrates, clears fragment and shuts down");
