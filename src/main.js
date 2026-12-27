import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import './style.css';

const isMobile = matchMedia('(pointer:coarse)').matches || innerWidth < 760;
const app = document.querySelector('#app');
const scene = new THREE.Scene();
const skyCanvas=document.createElement('canvas'); skyCanvas.width=2; skyCanvas.height=256;
const skyCtx=skyCanvas.getContext('2d'), skyGrad=skyCtx.createLinearGradient(0,0,0,256);
skyGrad.addColorStop(0,'#79b7df'); skyGrad.addColorStop(.48,'#b8d7df'); skyGrad.addColorStop(.78,'#e8c99d'); skyGrad.addColorStop(1,'#f0d7aa');
skyCtx.fillStyle=skyGrad; skyCtx.fillRect(0,0,2,256);
const skyTexture=new THREE.CanvasTexture(skyCanvas); skyTexture.colorSpace=THREE.SRGBColorSpace;
scene.background=skyTexture;
scene.fog = new THREE.FogExp2('#b6c6a0', isMobile ? 0.012 : 0.008);
const camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.1, 1100);
camera.position.set(0, 16, 29);
const renderer = new THREE.WebGLRenderer({ antialias: !isMobile, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, isMobile ? 1 : 1.35));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.32;
renderer.shadowMap.enabled = !isMobile;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
app.prepend(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xdaf0ff, 0x65734d, 2.25));
const sun = new THREE.DirectionalLight(0xffd49a, 2.45);
sun.position.set(-190, 118, 145);
sun.castShadow = !isMobile;
sun.shadow.mapSize.set(isMobile ? 768 : 2048, isMobile ? 768 : 2048);
sun.shadow.camera.left = -300; sun.shadow.camera.right = 300;
sun.shadow.camera.top = 300; sun.shadow.camera.bottom = -300;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 600;
sun.shadow.bias = -0.00015; sun.shadow.normalBias = 0.025;
scene.add(sun);

const world = new THREE.Group();
scene.add(world);
const mat = (color, roughness = .92, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const terrainMat = mat('#ffffff', .96);
function makeTexture(kind, base) {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const ctx = c.getContext('2d'); ctx.fillStyle = base; ctx.fillRect(0, 0, 512, 512);
  let seed = kind === 'soil' ? 7193 : 3821;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 11000; i++) {
    const v = rand(); ctx.fillStyle = v > .52 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.065)';
    const s = kind === 'rock' ? 1 + rand() * 4 : 1 + rand() * 2;
    ctx.fillRect(rand() * 512, rand() * 512, s, s);
  }
  if (kind === 'grass') for (let i = 0; i < 1900; i++) {
    ctx.strokeStyle = rand() > .5 ? 'rgba(30,70,27,.2)' : 'rgba(220,224,153,.15)';
    ctx.beginPath(); const x = rand() * 512, y = rand() * 512;
    ctx.moveTo(x, y); ctx.lineTo(x + (rand() - .5) * 5, y - 2 - rand() * 9); ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(isMobile ? 2 : 8, renderer.capabilities.getMaxAnisotropy());
  return t;
}
const grassTex = makeTexture('grass', '#647c3e');
const rockTex = makeTexture('rock', '#938875');
terrainMat.map = grassTex; terrainMat.bumpMap = isMobile ? null : grassTex; terrainMat.bumpScale = .16;
terrainMat.color.set('#ffffff'); grassTex.repeat.set(13,13);

function hash(x, z) { const v = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return v - Math.floor(v); }
function noise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(a, b, u), THREE.MathUtils.lerp(c, d, u), v) * 2 - 1;
}
const peaks = [
  [-185,-145,82,72,58],[-95,-195,68,84,50],[45,-190,86,78,58],[178,-125,75,76,55],
  [-205,5,72,66,50],[205,65,88,75,60],[-145,185,77,82,58],[30,190,70,92,52],[175,190,82,72,58]
];
function rawHeightAt(x, z) {
  let h = 5 + noise(x * .025, z * .025) * 5 + noise(x * .075, z * .075) * 2.1;
  for (const [px,pz,amp,rx,rz] of peaks) {
    const dx = (x-px)/rx, dz = (z-pz)/rz;
    h += amp * Math.exp(-(dx*dx + dz*dz) * 1.12);
  }
  h += Math.exp(-Math.pow((z - .48*x + 42) / 24, 2)) * 35;
  h += Math.exp(-Math.pow((z + .62*x - 88) / 31, 2)) * 24;
  // Broad, low-gradient central valley floor with a soft transition into surrounding foothills.
h -= 23 * Math.exp(-Math.pow(x / 132, 4)) * Math.exp(-Math.pow((z - 12) / 118, 4));
// Raised outer ridges frame the playable valley; peaks remain on the distant skyline.
h += 13 * Math.exp(-Math.pow((Math.hypot(x,z)-218)/48,2));
// Gentle undulation keeps the valley readable without becoming perfectly flat.
h += noise(x*.018,z*.018)*1.7;
  return Math.max(1, h);
}
// Lightweight hydraulic erosion: downhill water flow transports sediment and softens sharp slopes.
const ERODE_N=161, ERODE_MIN=-260, ERODE_SIZE=520;
const erodedHeights=new Float32Array(ERODE_N*ERODE_N);
for(let z=0;z<ERODE_N;z++) for(let x=0;x<ERODE_N;x++) erodedHeights[z*ERODE_N+x]=rawHeightAt(ERODE_MIN+x*ERODE_SIZE/(ERODE_N-1),ERODE_MIN+z*ERODE_SIZE/(ERODE_N-1));
const water=new Float32Array(erodedHeights.length);
for(let iteration=0;iteration<9;iteration++){
 const delta=new Float32Array(erodedHeights.length);
 for(let z=1;z<ERODE_N-1;z++) for(let x=1;x<ERODE_N-1;x++){
  const i=z*ERODE_N+x,h=erodedHeights[i]; water[i]+=.018;
  const ns=[i-1,i+1,i-ERODE_N,i+ERODE_N],flows=[]; let total=0;
  for(const ni of ns){const flow=Math.max(0,h-erodedHeights[ni])*.035;flows.push(flow);total+=flow;}
  if(total>0){const moved=Math.min(water[i]*.24,total);for(let k=0;k<4;k++)if(flows[k]>0)delta[ns[k]]+=moved*flows[k]/total*.018;const cut=Math.min(.035,moved*.035);delta[i]-=cut;water[i]-=moved;}
  water[i]*=.91;
 }
 for(let i=0;i<erodedHeights.length;i++)erodedHeights[i]+=delta[i];
}
function erodedHeightAt(x,z){
 const gx=THREE.MathUtils.clamp((x-ERODE_MIN)/ERODE_SIZE*(ERODE_N-1),0,ERODE_N-1.001),gz=THREE.MathUtils.clamp((z-ERODE_MIN)/ERODE_SIZE*(ERODE_N-1),0,ERODE_N-1.001);
 const ix=Math.floor(gx),iz=Math.floor(gz),fx=gx-ix,fz=gz-iz;
 const a=erodedHeights[iz*ERODE_N+ix],b=erodedHeights[iz*ERODE_N+ix+1],c=erodedHeights[(iz+1)*ERODE_N+ix],d=erodedHeights[(iz+1)*ERODE_N+ix+1];
 return THREE.MathUtils.lerp(THREE.MathUtils.lerp(a,b,fx),THREE.MathUtils.lerp(c,d,fx),fz);
}
// Natural survivor pockets: broad, gently rolling benches blended into the hillsides.
const clearings = [
  [-118,-82,24,19],[-42,-112,20,17],[92,-72,27,20],
  [138,28,25,18],[-154,92,23,18],[-42,148,28,21],[78,158,22,18]
];
function heightAt(x, z) {
  const raw = erodedHeightAt(x,z);
  let h = raw;
  for (const [cx,cz,rx,rz] of clearings) {
    const d = ((x-cx)/rx)**2 + ((z-cz)/rz)**2;
    const influence = 1 - THREE.MathUtils.smoothstep(d, .28, 1.18);
    if (influence > 0) {
      const level = erodedHeightAt(cx,cz);
      const gentle = level + noise(x*.035,z*.035)*1.15;
      h = THREE.MathUtils.lerp(h, gentle, influence*.88);
    }
  }
  const pondD=Math.hypot((x-5)/1.12,(z+28)/.88);
  const basin=1-THREE.MathUtils.smoothstep(pondD,19,33);
  h=THREE.MathUtils.lerp(h,erodedHeightAt(5,-28)-3.4+Math.pow(pondD/33,2)*2.4,basin);
  const valleyD=Math.hypot(x/92,(z-12)/86);
  const valleyMask=1-THREE.MathUtils.smoothstep(valleyD,.62,1.18);
  h=THREE.MathUtils.lerp(h,9+noise(x*.028,z*.028)*.48,valleyMask*.72);
  return h;
}
function sampleHeight(x,z){
  const edge=Math.max(Math.abs(x),Math.abs(z));
  const hills=7.5*Math.exp(-Math.pow((edge-25)/7,2));
  const ridge=2.2*Math.sin(x*.22+z*.08)+1.5*Math.sin(z*.31-x*.12);
  const gullies=1.1*noise(x*.18,z*.18)+.45*noise(x*.55,z*.55);
  return 1.2+hills+ridge*.38+gullies;
}
function terrain() {
  const segments=isMobile?104:160, size=60;
  const geo=new THREE.PlaneGeometry(size,size,segments,segments); geo.rotateX(-Math.PI/2);
  const pos=geo.attributes.position, colors=[];
  const grass=new THREE.Color('#405b35'), green2=new THREE.Color('#63784a');
  const lateriteColor=new THREE.Color('#9b5738'), rockColor=new THREE.Color('#746e60');
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),z=pos.getZ(i),y=sampleHeight(x,z); pos.setY(i,y);
    const slope=Math.abs(sampleHeight(x+0.35,z)-sampleHeight(x-0.35,z))+Math.abs(sampleHeight(x,z+0.35)-sampleHeight(x,z-0.35));
    const patch=THREE.MathUtils.smoothstep(noise(x*.09+8,z*.09-4),-.15,.62);
    const c=grass.clone().lerp(green2,THREE.MathUtils.clamp(.25+noise(x*.12,z*.12)*.22,0,.65));
    c.lerp(lateriteColor,patch*.22);
    c.lerp(rockColor,THREE.MathUtils.smoothstep(slope,.7,2.2)*.78);
    colors.push(c.r,c.g,c.b);
  }
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3)); geo.computeVertexNormals();
  const groundMat=new THREE.MeshStandardMaterial({color:'#ffffff',vertexColors:true,roughness:.96});
  groundMat.map=grassTex; grassTex.repeat.set(3,3);
  const ground=new THREE.Mesh(geo,groundMat);ground.receiveShadow=true;world.add(ground);
  const base=new THREE.Mesh(new THREE.PlaneGeometry(64,64),mat('#3d4d32'));
  base.rotation.x=-Math.PI/2;base.position.y=-.4;world.add(base);
}
terrain();

// Stage A: procedural, layered laterite trail with subtle uneven margins.
const trailPoints=[[-29,19],[-23,14],[-18,8],[-12,3],[-6,-1],[1,-5],[8,-9],[14,-14],[20,-20],[28,-25]];
const trailCurve=new THREE.CatmullRomCurve3(trailPoints.map(([x,z])=>new THREE.Vector3(x,sampleHeight(x,z)+.14,z)));
const trailGeo=new THREE.TubeGeometry(trailCurve,180,.92,7,false);
const trailMat=new THREE.MeshStandardMaterial({color:'#925335',roughness:1});
const trail=new THREE.Mesh(trailGeo,trailMat);world.add(trail);
// Broken trail-edge soil shoulders, not a raised road.
const shoulderMat=mat('#76513a',1);
for(let i=0;i<75;i++){
 const t=i/74,p=trailCurve.getPoint(t),tan=trailCurve.getTangent(t),side=new THREE.Vector3(-tan.z,0,tan.x);
 for(const sign of [-1,1]){
  const q=p.clone().addScaledVector(side,sign*(1.0+Math.sin(i*2.7)*.16));
  const peb=new THREE.Mesh(new THREE.DodecahedronGeometry(.12+(i%4)*.035,0),shoulderMat);
  peb.position.set(q.x,sampleHeight(q.x,q.z)+.06,q.z);peb.scale.set(1,.35,1.5);peb.rotation.y=i*.73;world.add(peb);
 }
}
// Original displaced boulders with layered strata and moss flecks.
const rockMaterial=new THREE.MeshStandardMaterial({color:'#817b6b',roughness:.98});
function addBoulder(x,z,scale,seed){
 const g=new THREE.IcosahedronGeometry(1,4),p=g.attributes.position;
 for(let i=0;i<p.count;i++){
  const v=new THREE.Vector3().fromBufferAttribute(p,i),n=noise(v.x*5+seed,v.z*5-seed);
  const layer=Math.sin(v.y*17+seed)*.045;
  v.multiplyScalar(1+n*.095+layer);p.setXYZ(i,v.x,v.y,v.z);
 }
 g.computeVertexNormals();
 const m=new THREE.Mesh(g,rockMaterial);m.position.set(x,sampleHeight(x,z)+scale*.36,z);
 m.scale.set(scale*1.25,scale*.72,scale);m.rotation.y=seed; m.castShadow=true;m.receiveShadow=true;world.add(m);
}
[[-24,-18,2.1],[-19,-22,1.25],[-10,24,2.5],[15,22,1.9],[24,8,1.6],[19,-2,1.2],[-27,2,1.5],[5,27,2.0]].forEach((v,i)=>addBoulder(v[0],v[1],v[2],i*1.7));


function seededRandom(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const rnd = seededRandom(20261227);
const dummy = new THREE.Object3D();
const leafWindUniforms = [];
const treeCount = 0; // Stage A: terrain and geology sample only.
const forestClusters = [[-190,-145],[-95,-195],[45,-190],[178,-125],[-205,5],[205,65],[-145,185],[30,190],[175,190],[-70,-70],[95,40],[-25,120]];
const broadPositions = [], palmPositions = [], bambooPositions = [];
for (let i = 0; i < treeCount; i++) {
  const center = forestClusters[Math.floor(rnd() * forestClusters.length)];
  const x = THREE.MathUtils.clamp(center[0] + ((rnd()+rnd()+rnd())-1.5)*52,-245,245);
  const z = THREE.MathUtils.clamp(center[1] + ((rnd()+rnd()+rnd())-1.5)*52,-245,245);
  if (Math.hypot(x - 5, z + 28) < 31) continue;
  const y = heightAt(x, z);
  const slope = Math.abs(heightAt(x + 2, z) - heightAt(x - 2, z)) + Math.abs(heightAt(x, z + 2) - heightAt(x, z - 2));
  if (slope > 17 || y > 105) continue;
  const r = rnd();
  const item = { x, y, z, scale: .72 + rnd() * .62, rotation: rnd() * Math.PI * 2 };
  if (r < .13 && y < 38) palmPositions.push(item);
  else if (r < .27) bambooPositions.push(item);
  else broadPositions.push(item);
}
// Stage A intentionally excludes vegetation.
// Stage A intentionally excludes water features.
// Soft, stylised volumetric shafts between canopy gaps and the valley floor.
const shafts = new THREE.Group(); world.add(shafts);
const beamMaterial = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  uniforms: { color: { value: new THREE.Color('#f4d9a0') }, time: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
  fragmentShader: 'varying vec2 vUv; uniform vec3 color; uniform float time; void main(){float edge=smoothstep(0.0,.22,vUv.x)*smoothstep(1.0,.78,vUv.x);float fade=smoothstep(0.0,.16,vUv.y)*(1.0-smoothstep(.72,1.0,vUv.y));float pulse=.82+.18*sin(time+vUv.y*4.0);gl_FragColor=vec4(color,edge*fade*.12*pulse);}'
});
for (let i=0;i<0;i++) {
  const x=-100+i*21, z=-70+(i%3)*37, top=heightAt(x,z)+32;
  const beam=new THREE.Mesh(new THREE.CylinderGeometry(1.3,8,38,12,1,true),beamMaterial);
  beam.position.set(x,top-19,z); beam.rotation.z=(i%2?-.18:.2); shafts.add(beam);
}

// Colour grading + restrained emissive bloom.
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), isMobile ? .32 : .55, .72, .78);
composer.addPass(bloom);
const gradePass = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, saturation: { value: 1.08 }, contrast: { value: 1.055 }, warmth: { value: .025 } },
  vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
  fragmentShader: 'uniform sampler2D tDiffuse;uniform float saturation;uniform float contrast;uniform float warmth;varying vec2 vUv;void main(){vec4 c=texture2D(tDiffuse,vUv);vec3 l=vec3(dot(c.rgb,vec3(.2126,.7152,.0722)));c.rgb=mix(l,c.rgb,saturation);c.rgb=(c.rgb-.5)*contrast+.5;c.rgb+=vec3(warmth,0.0,-warmth*.55);gl_FragColor=c;}'
});
composer.addPass(gradePass); composer.addPass(new OutputPass());
if (isMobile) bloom.strength = .18;

let yaw = .72, pitch = .34, distance = 48, dragging = false, lastX = 0, lastY = 0, cameraMode='overview';
const target = new THREE.Vector3(0, 2, 0);
function updateCamera() {
  if(cameraMode==='ground'){const gx=0,gz=12,gy=sampleHeight(gx,gz);camera.position.set(gx,gy+1.7,gz);camera.up.set(0,1,0);camera.lookAt(gx+Math.sin(yaw)*24,gy+1.45,gz-Math.cos(yaw)*24);return;}
  if(cameraMode==='top'){camera.position.set(0,75,.01);camera.up.set(0,0,-1);camera.lookAt(0,0,0);return;}
  camera.up.set(0,1,0);
  const cp = Math.cos(pitch);
  camera.position.set(target.x + Math.sin(yaw)*cp*distance, target.y + Math.sin(pitch)*distance, target.z + Math.cos(yaw)*cp*distance);
  camera.lookAt(target);
}
updateCamera();
renderer.domElement.addEventListener('pointerdown', e => { if(cameraMode!=='overview') return; dragging = true; lastX=e.clientX; lastY=e.clientY; renderer.domElement.setPointerCapture(e.pointerId); });
renderer.domElement.addEventListener('pointerup', () => dragging = false);
renderer.domElement.addEventListener('pointercancel', () => dragging = false);
renderer.domElement.addEventListener('pointermove', e => {
  if (!dragging) return;
  yaw -= (e.clientX-lastX)*.004; pitch = THREE.MathUtils.clamp(pitch+(e.clientY-lastY)*.003, .08, 1.05);
  lastX=e.clientX; lastY=e.clientY; updateCamera();
});
addEventListener('wheel', e => { if(cameraMode==='overview') distance = THREE.MathUtils.clamp(distance + e.deltaY*.06, 12, 75); updateCamera(); }, { passive: true });
const keys = {};
addEventListener('keydown', e => keys[e.key.toLowerCase()] = true);
addEventListener('keyup', e => keys[e.key.toLowerCase()] = false);
let started = false;
document.querySelector('#startGame').addEventListener('click', () => {
  started = true; document.querySelector('#intro').classList.add('hide');
  document.querySelector('#hud').classList.remove('hide');
  document.querySelector('#loading').classList.add('hide');
});
document.querySelector('#loading').classList.add('hide');
document.querySelector('#viewGround')?.addEventListener('click',()=>{cameraMode='ground';updateCamera();});
document.querySelector('#viewTop')?.addEventListener('click',()=>{cameraMode='top';updateCamera();});
document.querySelector('#viewOrbit')?.addEventListener('click',()=>{cameraMode='overview';pitch=.34;distance=190;updateCamera();});
const clock = new THREE.Clock();
let fpsFrames=0,fpsElapsed=0;
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), .04);
  fpsFrames++; fpsElapsed+=dt;
  if(fpsElapsed>=.5){const el=document.querySelector('#fps');if(el)el.textContent='FPS '+Math.round(fpsFrames/fpsElapsed);fpsFrames=0;fpsElapsed=0;}
  if (started) {
    const step = 8 * dt;
    if (keys.w || keys.arrowup || keys.up) target.z -= step;
    if (keys.s || keys.arrowdown || keys.down) target.z += step;
    if (keys.a || keys.arrowleft || keys.left) target.x -= step;
    if (keys.d || keys.arrowright || keys.right) target.x += step;
    target.x = THREE.MathUtils.clamp(target.x,-29,29); target.z = THREE.MathUtils.clamp(target.z,-29,29);
    updateCamera();
  }
  beamMaterial.uniforms.time.value = clock.elapsedTime;
  for (const windUniform of leafWindUniforms) windUniform.value = clock.elapsedTime;
  composer.render();
}
animate();
addEventListener('resize', () => {
  camera.aspect=innerWidth/innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth,innerHeight);
  composer.setSize(innerWidth,innerHeight); bloom.setSize(innerWidth,innerHeight);
});
window.addEventListener('error', e => { const l=document.querySelector('#loading'); if(l && !started){l.classList.remove('hide');l.textContent='WORLD ERROR: '+e.message;} });
