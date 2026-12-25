import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
async function fixture(ua='Desktop') {
  const listeners=new Map();
  const context=vm.createContext({
    navigator:{userAgent:ua},
    location:{search:''},
    screen:{orientation:{angle:0}},
    URLSearchParams,
    performance:{now:()=>0},
    innerWidth:1280,innerHeight:720,
    addEventListener:(name,handler)=>listeners.set(name,handler),
  });
  const source=(file)=>new vm.SourceTextModule(readFileSync(resolve(root,file),'utf8'),{context,identifier:file});
  const three=source('site/vendor/three/build/three.module.js');
  await three.link(()=>{throw Error('unexpected vendor import')});
  await three.evaluate();
  const T=three.namespace;
  const physics=source('site/js/physics.js');
  await physics.link(name=>{assert.equal(name,'three');return three});
  await physics.evaluate();
  const stage=new vm.SyntheticModule(['camera','metresPerPixel'],function(){
    this.setExport('camera',new T.PerspectiveCamera());
    this.setExport('metresPerPixel',0.001);
  },{context});
  await stage.link(()=>{});
  await stage.evaluate();
  const input=source('site/js/input.js');
  await input.link(name=>({'three':three,'./physics.js':physics,'./stage.js':stage}[name]));
  await input.evaluate();
  const rig=new T.Group();
  for(const [suffix,x] of [['L',-0.07],['R',0.07]]){
    const b=new T.Bone();b.name='breast_'+suffix;b.position.set(x,0,0);
    const t=new T.Bone();t.name='tip_'+suffix;t.position.set(0,0,0.02);
    b.add(t);rig.add(b);
  }
  rig.updateMatrixWorld(true);
  physics.namespace.attach(rig);
  return {P:physics.namespace,I:input.namespace,S:input.namespace.sensor,screen:context.screen, emit:(x,y,z)=>listeners.get('devicemotion')({accelerationIncludingGravity:{x,y,z}})};
}
const a=await fixture();
a.emit(null,null,null);assert.equal(a.S.raw,1);assert.equal(a.S.good,0);
a.emit(0,9.81,0);assert.equal(a.S.good,1);assert.ok(a.P.drive.length()<1e-8);
a.emit(12,9.81,0);assert.ok(a.P.drive.x< -10);
let jiggles=0,collisions=0;
a.P.onJiggle(()=>jiggles++);a.P.onBoink(()=>collisions++);
for(let i=0;i<240;i++){
  a.emit(16*Math.sin(i/60*2*Math.PI*2.1),9.81+3*Math.cos(i/8),2*Math.sin(i/9));
  a.P.advance(1/60);
  for(const s of a.P.springs){assert.ok(Number.isFinite(s.x.length()));assert.ok(s.x.length()<=0.04550001);}
}
assert.ok(jiggles>0,'motion should produce jiggles');
const b=await fixture('iPhone');
b.emit(0,-9.81,0);assert.ok(b.P.drive.length()<1e-8);
b.emit(-12,-9.81,0);assert.ok(b.P.drive.x< -10);
const c=await fixture();
c.screen.orientation.angle=90;c.emit(0,9.81,0);
assert.ok(c.S.felt.x< -9.8);assert.ok(Math.abs(c.S.felt.y)<1e-8);
console.log('PASS: missing sensor fallback, Android/desktop gravity, shake response, iOS sign, landscape axes, stable original physics; jiggle events='+jiggles+', collision events='+collisions);

const native=await fixture();
native.I.setNativeMotion(true);
for(let i=0;i<50;i++)native.I.applyMotionReading({x:0,y:0,z:0},true);
assert.equal(native.S.good,0);assert.equal(native.P.drive.length(),0);
const resting={x:.24,y:9.75,z:-.25};
for(let i=0;i<12;i++)native.I.applyMotionReading(resting,true);
assert.equal(native.S.calibrated,true);assert.equal(native.P.drive.length(),0);
for(let i=0;i<180;i++){
 native.I.applyMotionReading({x:resting.x+(i%2?.245:-.245),y:resting.y,z:resting.z+(i%2?.245:-.245)},true);
 native.P.advance(1/60);
 assert.ok(native.P.drive.length()<.001,"stationary noise must not create forces");
}
native.I.applyMotionReading({x:resting.x+4,y:resting.y,z:resting.z},true);
assert.ok(native.P.drive.length()>2,"real shake must still move the model");
native.I.setNativeMotion(false);assert.equal(native.P.drive.length(),0);
console.log("PASS: native zero rejection, stable non-level calibration, noise-free stillness, real shake response and clean reset.");
