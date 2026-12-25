import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
const source=readFileSync(new URL("../site/js/counter.js",import.meta.url),"utf8");
const init=async(reduced=false)=>{
  const tags=Object.fromEntries(["boinks","jiggles"].map(name=>[name,{firstElementChild:{textContent:""},hidden:true,animations:0,animate(){this.animations++;}}]));
  const root={dataset:{}};
  const context=vm.createContext({document:{documentElement:root,getElementById:name=>tags[name]},matchMedia:()=>({matches:reduced}),fetch(){throw Error("unexpected network request")},EventSource(){throw Error("unexpected network request")}});
  const mod=new vm.SourceTextModule(source,{context}); await mod.link(()=>{});await mod.evaluate();
  return {tags,root,api:mod.namespace};
};
const first=await init();assert.equal(first.root.dataset.counts,"local");
assert.equal(first.tags.boinks.hidden,false); assert.equal(first.tags.boinks.firstElementChild.textContent,"0");
first.api.addBoink(true,true);first.api.addBoink(false,false);first.api.addJiggle();
assert.equal(first.tags.boinks.firstElementChild.textContent,"2");assert.equal(first.tags.jiggles.firstElementChild.textContent,"1");
const second=await init(true);assert.equal(second.tags.boinks.firstElementChild.textContent,"0");
second.api.addJiggle();assert.equal(second.tags.jiggles.animations,0);assert.equal(second.tags.jiggles.firstElementChild.textContent,"1");
console.log("PASS: local counters, zero at reload, independent session, reduced motion, no network");
