import vm from "node:vm";
import fs from "node:fs";
import assert from "node:assert/strict";
import {setTimeout as delay} from "node:timers/promises";
const buttonListeners=new Map(), calls=[];
const button={hidden:true,textContent:"Mac motion",attrs:{},addEventListener(k,f){buttonListeners.set(k,f)},setAttribute(k,v){this.attrs[k]=v}};
const help={opened:false,showModal(){this.opened=true}};
let active=false;
const sensor={good:0,calibrated:false,permission:""};
const page={hidden:false,hasFocus:()=>true,getElementById:id=>id==="mac-motion"?button:help,addEventListener(){}};
const base="http://127.0.0.1:7333";
let readSignal;
let finishReader;
const ctx=vm.createContext({
  document:page,location:{hostname:"booboink-gourab.pages.dev",origin:"https://booboink-gourab.pages.dev"},
  navigator:{userAgent:"Mozilla/5.0 (Macintosh; Intel Mac OS X) Chrome/150.0.0.0",maxTouchPoints:0},
  AbortController,TextDecoder,setTimeout,clearTimeout,addEventListener(){},
  fetch:async(url,options)=>{
    calls.push({url,options});
    if(url.endsWith("/start"))return {ok:true,status:200,json:async()=>({token:"test-session"})};
    if(url.includes("/live?")){
      readSignal=options.signal;
      let first=true;
      return {ok:true,body:{getReader(){return {
        read(){if(first){first=false;return Promise.resolve({done:false,value:Buffer.from('data: {"x":0,"y":9.81,"z":0}\n\n')})}
          return new Promise(resolve=>{finishReader=()=>resolve({done:true}); readSignal.addEventListener("abort",finishReader,{once:true})})},
        releaseLock(){}
      }}}};
    }
    if(url.endsWith("/stop"))return {ok:true,status:200};
    throw Error("Unexpected endpoint");
  }
});
const deps=new vm.SyntheticModule(["applyMotionReading","setNativeMotion","sensor"],function(){
  this.setExport("applyMotionReading",(_g,native)=>{assert.equal(native,true);assert.equal(active,true);sensor.good++;sensor.calibrated=true});
  this.setExport("setNativeMotion",v=>{active=v;sensor.calibrated=false});
  this.setExport("sensor",sensor);
},{context:ctx});
await deps.link(()=>{});await deps.evaluate();
const mod=new vm.SourceTextModule(fs.readFileSync("site/js/mac-motion.js","utf8"),{context:ctx});
await mod.link(()=>deps);await mod.evaluate();
assert.equal(button.hidden,false);assert.equal(calls.length,0,"no loopback probe without click");
buttonListeners.get("click")();await delay(30);
assert.equal(button.textContent,"Mac motion on");assert.equal(sensor.good,1);
assert.equal(calls[0].url,base+"/api/motion/start");
assert.equal(calls[0].options.targetAddressSpace,"loopback");
assert.equal(calls[0].options.credentials,"omit");
assert.equal(calls[1].url,base+"/api/motion/live?token=test-session");
assert.equal(help.opened,false);
buttonListeners.get("click")();await delay(30);
assert.equal(button.textContent,"Mac motion");assert.equal(readSignal.aborted,true);
assert.equal(calls[2].url,base+"/api/motion/stop");
assert.equal(active,false);
console.log("PASS: public Mac button, no connection before opt-in, streaming calibration, stop and abort");
