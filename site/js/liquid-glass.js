/* MIT optical displacement adapted from:
   UI Layouts / Liquid Glass, https://www.ui-layouts.com/components/liquid-glass
   Copyright (c) 2024 UI LAYOUT. License: ../vendor/ui-layouts/LICENSE.
   The original rounded-rectangle normal, Snell and Fresnel profiles are
   adapted for tiny static, native HTML buttons. No extra WebGL context. */
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const svgNS="http://www.w3.org/2000/svg";
const fullOptics=new URLSearchParams(location.search).get("glass")==="full";
const opticsSupported=fullOptics && /Chrome\/|Chromium\/|Edg\//.test(navigator.userAgent)
  && CSS.supports("backdrop-filter", 'url("#glass-test")');
const reduced=matchMedia("(prefers-reduced-motion: reduce)");
const layer=document.createElementNS(svgNS,"svg");
layer.setAttribute("aria-hidden","true");layer.setAttribute("width","0");layer.setAttribute("height","0");
layer.style.cssText="position:absolute;pointer-events:none;overflow:hidden";
const defs=document.createElementNS(svgNS,"defs");layer.append(defs);document.body.append(layer);
let counter=0;

function opticalMap(width,height,radius){
  const ratio=Math.min(1,160/Math.max(width,height));
  const w=Math.max(2,Math.round(width*ratio)),h=Math.max(2,Math.round(height*ratio));
  const displacement=document.createElement("canvas"),reflection=document.createElement("canvas");
  displacement.width=reflection.width=w;displacement.height=reflection.height=h;
  const ctx=displacement.getContext("2d"),rc=reflection.getContext("2d");
  if(!ctx||!rc)return null;
  const map=ctx.createImageData(w,h),rimPixels=rc.createImageData(w,h);
  const r=clamp(radius,1,Math.min(width,height)/2);
  const rim=Math.max(1.5,Math.min(width,height)*.20),refraction=.85;
  const extent=Math.max(1,(rim*2.4+Math.max(width,height)*.025)*refraction);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const px=(x+.5)/w*width-width/2,py=(y+.5)/h*height-height/2;
    const qx=Math.abs(px)-width/2+r,qy=Math.abs(py)-height/2+r;
    const ax=Math.max(qx,0),ay=Math.max(qy,0),length=Math.hypot(ax,ay);
    const inside=-(length+Math.min(Math.max(qx,qy),0)-r);
    const nx=Math.sign(px)*(length?ax/length:Number(qx>qy));
    const ny=Math.sign(py)*(length?ay/length:Number(qy>=qx));
    const curve=clamp(1-inside/rim,0,1),angle=Math.asin(clamp(curve,0,.997));
    const bend=Math.tan(angle-Math.asin(Math.sin(angle)/1.48))*rim*refraction;
    const dx=-nx*bend-px*.04*refraction,dy=-ny*bend-py*.04*refraction;
    const fresnel=.045+.955*(1-Math.sqrt(Math.max(0,1-curve*curve)))**5;
    const i=(y*w+x)*4;
    map.data.set([clamp(128+127*dx/extent,0,255),clamp(128+127*dy/extent,0,255),128,255],i);
    rimPixels.data.set([255,245,251,255*curve*.65*fresnel],i);
  }
  ctx.putImageData(map,0,0);rc.putImageData(rimPixels,0,0);
  return {map:displacement.toDataURL(),rim:reflection.toDataURL(),scale:extent*2};
}
function opticalFilter(node){
  const id="boobo-glass-"+(++counter);
  const filter=document.createElementNS(svgNS,"filter");
  for(const [k,v] of Object.entries({id,x:"0%",y:"0%",width:"100%",height:"100%","color-interpolation-filters":"sRGB"}))filter.setAttribute(k,v);
  const image=document.createElementNS(svgNS,"feImage");
  for(const [k,v] of Object.entries({x:"0%",y:"0%",width:"100%",height:"100%",preserveAspectRatio:"none",result:"surface"}))image.setAttribute(k,v);
  const displace=document.createElementNS(svgNS,"feDisplacementMap");
  for(const [k,v] of Object.entries({in:"SourceGraphic",in2:"surface",xChannelSelector:"R",yChannelSelector:"G"}))displace.setAttribute(k,v);
  filter.append(image,displace);defs.append(filter);
  let last="";
  return ()=>{
    const w=node.offsetWidth,h=node.offsetHeight;if(!w||!h)return;
    const signature=w+"x"+h;if(last===signature)return;last=signature;
    const field=opticalMap(w,h,Math.min(w,h)/2);if(!field)return;
    image.setAttribute("href",field.map);displace.setAttribute("scale",String(field.scale));
    node.style.setProperty("--glass-rim",'url("'+field.rim+'")');
    if(opticsSupported)node.style.setProperty("--glass-optic",'url("#'+id+'") saturate(1.23) blur(3px)');
    else if(fullOptics)node.style.setProperty("--glass-optic","saturate(1.23) blur(3px)");
  };
}
const controls=document.querySelectorAll(".chip");
const measures=new Map();
const resize=typeof ResizeObserver!=="undefined"?new ResizeObserver(entries=>{
  for(const entry of entries)measures.get(entry.target)?.();
}):null;
for(const node of controls){
  const measure=opticalFilter(node);measures.set(node,measure);measure();resize?.observe(node);
  if(!node.matches("button,a"))continue;
  let animation=null,pointer=null,pressedAt=0;
  function point(e){
    const rect=node.getBoundingClientRect();
    node.style.setProperty("--glass-x",clamp((e.clientX-rect.left)/Math.max(rect.width,1)*100,0,100)+"%");
    node.style.setProperty("--glass-y",clamp((e.clientY-rect.top)/Math.max(rect.height,1)*100,0,100)+"%");
  }
  function rebound(){
    if(reduced.matches||node.matches(":disabled"))return;
    animation?.cancel();
    const elapsed=performance.now()-pressedAt;
    animation=node.animate([
      {transform:elapsed<70?"scale(.965,.945)":"scale(.955,.935)",offset:0},
      {transform:"scale(1.033,1.018)",offset:.46},
      {transform:"scale(.994,.998)",offset:.77},
      {transform:"scale(1)",offset:1}
    ],{duration:275,easing:"cubic-bezier(.18,.72,.26,1)"});
  }
  node.addEventListener("pointerdown",e=>{
    if(e.button!==0||node.matches(":disabled"))return;
    pointer=e.pointerId;pressedAt=performance.now();point(e);animation?.cancel();node.classList.add("is-pressed");
  },{passive:true});
  node.addEventListener("pointermove",e=>{if(e.pointerType==="mouse")point(e);},{passive:true});
  window.addEventListener("pointerup",e=>{
    if(e.pointerId!==pointer)return;
    pointer=null;node.classList.remove("is-pressed");rebound();
  },{passive:true});
  function cancel(){pointer=null;node.classList.remove("is-pressed");}
  window.addEventListener("pointercancel",e=>{if(e.pointerId===pointer)cancel();},{passive:true});
  window.addEventListener("blur",cancel);
  node.addEventListener("click",e=>{
    if(e.detail===0){pressedAt=performance.now();rebound();}
  });
}


// Trigger the marker on entry, never on pointer exit. The CSS resting state
// is fully highlighted, so finishing or cancelling a sweep leaves it intact.
const profileBadge=document.getElementById("github");
const profileMarker=profileBadge?.querySelector(".github-marker");
if(profileMarker && typeof profileMarker.animate==="function"){
  let markerSweep;
  const sweepMarker=(initial=false)=>{
    if(reduced.matches)return;
    markerSweep?.cancel();
    markerSweep=profileMarker.animate([
      {clipPath:"polygon(2% 9%, 2% 9%, 0 100%, 0 100%)"},
      {clipPath:"polygon(2% 9%, 100% 0, 98% 90%, 0 100%)"}
    ],{duration:initial?680:480,delay:initial?180:0,fill:"backwards",
       easing:"cubic-bezier(.22,.75,.22,1)"});
  };
  sweepMarker(true);
  profileBadge.addEventListener("pointerenter",e=>{
    if(e.pointerType==="mouse" || (e.pointerType==="pen" && e.buttons===0))sweepMarker();
  },{passive:true});
  reduced.addEventListener?.("change",()=>{
    if(reduced.matches)markerSweep?.cancel();
  });
}
