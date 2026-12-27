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
const terrainFog = new THREE.Fog('#b6c6a0', 58, 155);
scene.fog = terrainFog; // Clear within 40 m; only the far perimeter fades.
const camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.1, 1100);
camera.position.set(0, 16, 29);
const renderer = new THREE.WebGLRenderer({ antialias: !isMobile, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, isMobile ? 1 : 1.35));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.78;
renderer.shadowMap.enabled = !isMobile;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
app.prepend(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xf0f7e8, 0x87936a, 3.65));
const sun = new THREE.DirectionalLight(0xffe0ad, 3.25);
sun.position.set(-42, 72, 38);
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
const grassTex = makeTexture('grass', '#e6e8dc');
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
  const edgeRise = 18 * THREE.MathUtils.smoothstep(edge, 25, 49);
  return 1.2+hills+ridge*.38+gullies+edgeRise;
}
function trailDistanceAt(x,z){
 const pts=[[-29,19],[-23,14],[-18,8],[-12,3],[-6,-1],[1,-5],[8,-9],[14,-14],[20,-20],[28,-25]];
 let d=1e6;
 for(let j=0;j<pts.length-1;j++){const [ax,az]=pts[j],[bx,bz]=pts[j+1],dx=bx-ax,dz=bz-az,t=THREE.MathUtils.clamp(((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz),0,1);d=Math.min(d,Math.hypot(x-(ax+t*dx),z-(az+t*dz)));}
 return d;
}
const groundAlbedo=makeGroundTexture(),groundNormal=makeNormalTexture();
function terrain() {
 const size=100,segments=isMobile?180:240,geo=new THREE.PlaneGeometry(size,size,segments,segments);geo.rotateX(-Math.PI/2);
 const pos=geo.attributes.position,colors=[],grass=new THREE.Color('#405b35'),green2=new THREE.Color('#63784a'),laterite=new THREE.Color('#89583f'),rock=new THREE.Color('#746e60');
 for(let i=0;i<pos.count;i++){
  const x=pos.getX(i),z=pos.getZ(i),d=trailDistanceAt(x,z),trail=1-THREE.MathUtils.smoothstep(d,.72,1.45);
  const y=sampleHeight(x,z)-.13*trail;pos.setY(i,y);
  const slope=Math.abs(sampleHeight(x+.35,z)-sampleHeight(x-.35,z))+Math.abs(sampleHeight(x,z+.35)-sampleHeight(x,z-.35));
  const patch=THREE.MathUtils.smoothstep(noise(x*.11+8,z*.11-4),-.35,.72);
  const c=grass.clone().lerp(green2,THREE.MathUtils.clamp(.28+noise(x*.19,z*.19)*.24,0,.68));
  c.lerp(laterite,Math.max(patch*.10,trail*.86));c.lerp(rock,THREE.MathUtils.smoothstep(slope,.7,2.2)*.58);
  colors.push(c.r,c.g,c.b);
 }
 geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geo.computeVertexNormals();
 const groundMat=new THREE.MeshStandardMaterial({color:'#ffffff',vertexColors:true,roughness:1});
 groundMat.map=groundAlbedo;groundMat.normalMap=groundNormal;groundMat.normalScale.set(.32,.32);
 const ground=new THREE.Mesh(geo,groundMat);ground.receiveShadow=true;world.add(ground);
 const base=new THREE.Mesh(new THREE.PlaneGeometry(104,104),mat('#293b2b'));base.rotation.x=-Math.PI/2;base.position.y=-.65;world.add(base);
}
terrain();

// Trail is painted directly into terrain vertex colours with a soft laterite edge.
// Procedural fractured stone: multi-scale displacement, smooth normals and a moss cap.
const rockCanvas=document.createElement('canvas');rockCanvas.width=rockCanvas.height=512;
const rctx=rockCanvas.getContext('2d');rctx.fillStyle='#77776c';rctx.fillRect(0,0,512,512);
let rockSeed=881;const rockRand=()=>{rockSeed=(rockSeed*1664525+1013904223)>>>0;return rockSeed/4294967296;};
for(let i=0;i<17000;i++){const v=rockRand();rctx.fillStyle=v>.5?'rgba(225,220,202,.10)':'rgba(24,29,25,.13)';rctx.beginPath();rctx.ellipse(rockRand()*512,rockRand()*512,1+rockRand()*9,.5+rockRand()*3,rockRand()*3,0,Math.PI*2);rctx.fill();}
const rockMap=new THREE.CanvasTexture(rockCanvas);rockMap.colorSpace=THREE.SRGBColorSpace;rockMap.wrapS=rockMap.wrapT=THREE.RepeatWrapping;
const rockNormal=makeNormalTexture(rockCanvas);
const rockMaterial=new THREE.MeshStandardMaterial({map:rockMap,normalMap:rockNormal,normalScale:new THREE.Vector2(.65,.65),roughness:1,vertexColors:true});
function addBoulder(x,z,scale,seed){
 const g=new THREE.IcosahedronGeometry(1,5),p=g.attributes.position,cols=[];
 for(let i=0;i<p.count;i++){
  const v=new THREE.Vector3().fromBufferAttribute(p,i);
  const n=noise(v.x*7+seed,v.z*7-seed)*.075+noise(v.x*17+seed*2,v.y*17)*.025;
  const cracks=Math.sin((v.x*3.1+v.y*1.7+v.z*2.4+seed)*11)*.012;
  v.multiplyScalar(1+n+cracks);p.setXYZ(i,v.x,v.y,v.z);
  const moss=THREE.MathUtils.smoothstep(v.y+noise(v.x*8+seed,v.z*8)*.13,.48,.82);
  const stone=new THREE.Color('#858477'),mossCol=new THREE.Color('#536b3c');stone.lerp(mossCol,moss*.78);cols.push(stone.r,stone.g,stone.b);
 }
 g.setAttribute('color',new THREE.Float32BufferAttribute(cols,3));g.computeVertexNormals();
 const sx=scale*(1.15+seed%3*.08),sy=scale*(.72+(seed%2)*.08),sz=scale*(.92+(seed%4)*.04);
 const nx=(sampleHeight(x+.35,z)-sampleHeight(x-.35,z))/.7,nz=(sampleHeight(x,z+.35)-sampleHeight(x,z-.35))/.7;
 const normal=new THREE.Vector3(-nx,1,-nz).normalize();
 const m=new THREE.Mesh(g,rockMaterial);m.scale.set(sx,sy,sz);m.rotation.y=seed;
 m.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),normal));
 // Sink 25–35% of the rock's vertical extent into the sampled slope.
 // Sample the rock footprint and seat it from the lowest terrain point.
 const footprint=Math.max(sx,sz)*.78;let lowest=Infinity;
 for(let k=0;k<16;k++){const a=k*Math.PI/8;lowest=Math.min(lowest,sampleHeight(x+Math.cos(a)*footprint,z+Math.sin(a)*footprint));}
 lowest=Math.min(lowest,sampleHeight(x,z));
 m.position.set(x,lowest+sy*.56,z);
 m.castShadow=true;m.receiveShadow=true;world.add(m);
}
[[-24,-18,2.1],[-21,-19,1.15],[-19,-22,1.25],[-10,24,2.5],[-7,25,1.1],[15,22,1.9],[17,23,1.05],[24,8,1.6],[26,9,.9],[19,-2,1.2],[-27,2,1.5],[5,27,2.0]].forEach((v,i)=>addBoulder(v[0],v[1],v[2],i*1.7+1));

// High-frequency procedural albedo and normal maps; broad, non-repeating variation.
function makeNormalTexture(source){
 const c=document.createElement('canvas');c.width=c.height=512;const x=c.getContext('2d'),im=x.createImageData(512,512);
 for(let y=0;y<512;y++)for(let xx=0;xx<512;xx++){const i=(y*512+xx)*4,n=128+Math.sin(xx*.17+Math.sin(y*.09)*2)*13+Math.sin(y*.23+xx*.04)*8;im.data[i]=n;im.data[i+1]=128+Math.cos(y*.16+xx*.06)*12;im.data[i+2]=246;im.data[i+3]=255;}x.putImageData(im,0,0);const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(5,5);return t;
}
function makeGroundTexture(){
 const c=document.createElement('canvas');c.width=c.height=1024;const x=c.getContext('2d');x.fillStyle='#8a9273';x.fillRect(0,0,1024,1024);
 let seed=3491;const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
 for(let i=0;i<42000;i++){const v=rand();x.fillStyle=v>.52?'rgba(214,207,166,.10)':'rgba(22,38,22,.12)';const q=rand()*3+0.5;x.beginPath();x.ellipse(rand()*1024,rand()*1024,q,q*.55,rand()*3,0,Math.PI*2);x.fill();}
 for(let i=0;i<160;i++){x.fillStyle='rgba(118,83,54,.10)';x.beginPath();x.ellipse(rand()*1024,rand()*1024,18+rand()*55,9+rand()*28,rand()*3,0,Math.PI*2);x.fill();}
 const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(1.35,1.35);t.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());return t;
}
function makeAlphaTexture(type){
 const c=document.createElement('canvas');c.width=128;c.height=128;const x=c.getContext('2d');
 if(type==='grass'){
  const shades=['#294f25','#3f7130','#5b8739','#769947','#416b2e'];
  for(let i=0;i<8;i++){const bx=54+(i%4)*6,tx=18+((i*29)%92),ty=5+((i*17)%35);x.fillStyle=shades[i%shades.length];x.beginPath();x.moveTo(bx-3,128);x.quadraticCurveTo(bx-10,70,tx,ty);x.quadraticCurveTo(bx+5,63,bx+3,128);x.closePath();x.fill();}
  const g=x.createLinearGradient(0,45,0,128);g.addColorStop(0,'rgba(105,145,58,0)');g.addColorStop(1,'rgba(34,75,28,.45)');x.fillStyle=g;x.fillRect(0,45,128,83);
 } else {const shades=['#756044','#9a8058','#53633e','#b09a6c'];for(let i=0;i<7;i++){x.fillStyle=shades[i%shades.length];x.beginPath();x.ellipse(24+(i*31)%82,22+(i*19)%84,8+(i%3)*4,3+(i%2)*2,i*.7,0,Math.PI*2);x.fill();}}
 const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping;t.needsUpdate=true;return t;
}
function scatterGrassClumps(count,seed){
 const texture=makeAlphaTexture('grass'),geo=new THREE.PlaneGeometry(1,1);
 const material=new THREE.MeshStandardMaterial({map:texture,color:'#83a84f',transparent:false,alphaTest:.5,side:THREE.DoubleSide,roughness:1,depthWrite:true});
 const mesh=new THREE.InstancedMesh(geo,material,count*3),rand=seededRandom(seed),obj=new THREE.Object3D();let clumps=0;
 for(let i=0;i<count*4&&clumps<count;i++){
  const near=rand()<.86;let x,z;
  if(near){const a=rand()*Math.PI*2,r=Math.sqrt(rand())*15;x=Math.cos(a)*r;z=12+Math.sin(a)*r;}
  else{x=(rand()-.5)*57;z=(rand()-.5)*57;}
  if(trailDistanceAt(x,z)<2.05)continue;
  const y=sampleHeight(x,z),height=.4+rand()*.3,width=.18+rand()*.14,angle=rand()*Math.PI*2;
  for(let b=0;b<3;b++){obj.position.set(x,y+height*.5,z);obj.rotation.set(0,angle+b*Math.PI/3,0);obj.scale.set(width*(.85+rand()*.35),height*(.85+rand()*.25),1);obj.updateMatrix();mesh.setMatrixAt(clumps*3+b,obj.matrix);}
  clumps++;
 }
 mesh.count=clumps*3;mesh.instanceMatrix.needsUpdate=true;world.add(mesh);
}
function scatterCards(texture,count,width,height,seed){
 const geo=new THREE.PlaneGeometry(1,1),material=new THREE.MeshStandardMaterial({map:texture,transparent:true,alphaTest:.28,side:THREE.DoubleSide,roughness:1});
 const mesh=new THREE.InstancedMesh(geo,material,count),rand=seededRandom(seed),obj=new THREE.Object3D();let placed=0;
 for(let i=0;i<count*2&&placed<count;i++){const x=(rand()-.5)*57,z=(rand()-.5)*57;if(trailDistanceAt(x,z)<1.45)continue;const y=sampleHeight(x,z);obj.position.set(x,y+.025,z);obj.rotation.set(-Math.PI/2,0,rand()*Math.PI*2);obj.scale.set(width*(.6+rand()),height*(.65+rand()),1);obj.updateMatrix();mesh.setMatrixAt(placed++,obj.matrix);}
 mesh.count=placed;mesh.instanceMatrix.needsUpdate=true;world.add(mesh);
}
function scatterPebbles(count){
 const geo=new THREE.IcosahedronGeometry(.11,1),material=new THREE.MeshStandardMaterial({color:'#77786a',roughness:1});
 const mesh=new THREE.InstancedMesh(geo,material,count),rand=seededRandom(8831),obj=new THREE.Object3D();
 for(let i=0;i<count;i++){const x=(rand()-.5)*58,z=(rand()-.5)*58,d=trailDistanceAt(x,z),y=sampleHeight(x,z)-.08;obj.position.set(x,y,z);obj.rotation.set(rand()*2,rand()*6,rand()*2);const q=.35+rand()*1.3;obj.scale.set(q,q*.55,q*.8);obj.updateMatrix();mesh.setMatrixAt(i,obj.matrix);}mesh.instanceMatrix.needsUpdate=true;world.add(mesh);
}
scatterGrassClumps(isMobile?1250:2200,2026);
scatterCards(makeAlphaTexture('leaves'),isMobile?520:900,.32,.22,3030);
scatterPebbles(isMobile?360:620);


function seededRandom(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const rnd = seededRandom(20261227);
const leafWindUniforms = [];
const treeLeafCanvas=document.createElement('canvas');treeLeafCanvas.width=treeLeafCanvas.height=128;
const tlc=treeLeafCanvas.getContext('2d');
for(let i=0;i<46;i++){const x=8+(i*37)%112,y=8+(i*61)%112;tlc.save();tlc.translate(x,y);tlc.rotate((i%9)*.39);tlc.fillStyle=['#315d2d','#47783a','#638b43','#789b4c','#3d6b32'][i%5];tlc.beginPath();tlc.ellipse(0,0,4+(i%4)*1.8,2.4+(i%3),0,0,Math.PI*2);tlc.fill();tlc.restore();}
const leafTexture=new THREE.CanvasTexture(treeLeafCanvas);leafTexture.colorSpace=THREE.SRGBColorSpace;leafTexture.needsUpdate=true;
const leafMaterial=new THREE.MeshStandardMaterial({map:leafTexture,transparent:true,alphaTest:.28,side:THREE.DoubleSide,roughness:.9,color:'#b3c98a',emissive:'#20351a',emissiveIntensity:.12});
leafMaterial.onBeforeCompile=(shader)=>{shader.uniforms.uWindTime={value:0};leafWindUniforms.push(shader.uniforms.uWindTime);shader.vertexShader='uniform float uWindTime;\n'+shader.vertexShader;shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed.x += sin(uWindTime*1.15 + instanceMatrix[3][0]*0.07 + position.y*2.0)*0.045*position.y;');};
const barkMaterial= new THREE.MeshStandardMaterial({color:'#59432f',roughness:1});
const rootMaterial=new THREE.MeshStandardMaterial({color:'#665039',roughness:1});
const segmentGeo=new THREE.CylinderGeometry(.72,1,1,6,1);
const trunkBatch=new THREE.InstancedMesh(segmentGeo,barkMaterial,1800);
const rootBatch=new THREE.InstancedMesh(segmentGeo,rootMaterial,900);
const leafGeo=new THREE.PlaneGeometry(1,1);
const leafBatch=new THREE.InstancedMesh(leafGeo,leafMaterial,5200);
const leafObj=new THREE.Object3D(),segObj=new THREE.Object3D();
let trunkN=0,rootN=0,leafN=0;
function addSegment(batch,a,b,r1,r2){const d=new THREE.Vector3().subVectors(b,a),len=d.length();if(len<.05)return;segObj.position.copy(a).add(b).multiplyScalar(.5);segObj.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize());segObj.scale.set(r1+r2,len,r1+r2);segObj.updateMatrix();batch.setMatrixAt(batch===rootBatch?rootN++:trunkN++,segObj.matrix);}
function addLeafCluster(x,y,z,size,rotation){for(let k=0;k<3;k++){leafObj.position.set(x,y,z);leafObj.rotation.set((k===1?.18:0),rotation+k*Math.PI/3,k===2?-.12:0);leafObj.scale.set(size*(.9+(k%2)*.25),size*(.72+(k%3)*.12),1);leafObj.updateMatrix();if(leafN<5200)leafBatch.setMatrixAt(leafN++,leafObj.matrix);}}
function branchTree(x,z,type,scale,rotation){
 const ground=sampleHeight(x,z),height=(type==='coconut'?8.2:type==='areca'?6.4:type==='bamboo'?7.0: type==='jackfruit'?8.5:9.2)*scale;
 const base=new THREE.Vector3(x,ground,z),top=new THREE.Vector3(x,ground+height,z);
 const trunkR=(type==='bamboo'?.13:type==='areca'?.19:type==='coconut'?.28:.43)*scale;
 const levels=type==='bamboo'?7:5;let previous=base.clone();
 for(let j=1;j<=levels;j++){const p=base.clone().lerp(top,j/levels);p.x+=Math.sin(rotation+j*.5)*.09*scale;p.z+=Math.cos(rotation+j*.5)*.09*scale;addSegment(trunkBatch,previous,p,trunkR*(1-(j-1)/levels*.55),trunkR*(1-j/levels*.55));previous=p;}
 // Visible surface roots radiate from the trunk base.
 if(type!=='bamboo'&&type!=='areca'){for(let k=0;k<5;k++){const a=rotation+k*Math.PI*2/5,tip=new THREE.Vector3(x+Math.cos(a)*(.9+scale*.45),ground+.06,z+Math.sin(a)*(.9+scale*.45));addSegment(rootBatch,base.clone().add(new THREE.Vector3(0,.18,0)),tip,.11*scale,.025*scale);}}
 if(type==='coconut'||type==='areca'){
  for(let k=0;k<7;k++){const a=rotation+k*Math.PI*2/7,mid=new THREE.Vector3(x+Math.cos(a)*height*.22,ground+height*.91,z+Math.sin(a)*height*.22),tip=new THREE.Vector3(x+Math.cos(a)*height*.47,ground+height*.72,z+Math.sin(a)*height*.47);addSegment(trunkBatch,top.clone().add(new THREE.Vector3(0,-height*.08,0)),mid,.045*scale,.025*scale);addSegment(trunkBatch,mid,tip,.025*scale,.008*scale);addLeafCluster(mid.x,mid.y,mid.z,1.25*scale,a);}
 } else if(type==='bamboo'){
  for(let k=0;k<5;k++){const a=rotation+k*2.4;addLeafCluster(x+Math.cos(a)*.5,ground+height*(.55+(k%3)*.1),z+Math.sin(a)*.5,.7*scale,a);}
 } else {
  const branchCount=type==='jackfruit'?10:8;
  for(let k=0;k<branchCount;k++){const level=.48+(k%4)*.12,a=rotation+k*Math.PI*2/branchCount,origin=new THREE.Vector3(x,ground+height*level,z),mid=new THREE.Vector3(x+Math.cos(a)*height*.23,ground+height*(level+.1),z+Math.sin(a)*height*.23),tip=new THREE.Vector3(x+Math.cos(a)*height*.34,ground+height*(level+.14),z+Math.sin(a)*height*.34);addSegment(trunkBatch,origin,mid,.12*scale,.065*scale);addSegment(trunkBatch,mid,tip,.065*scale,.025*scale);addLeafCluster(tip.x,tip.y,tip.z,1.45*scale,a);}
  addLeafCluster(x,ground+height*.94,z,1.55*scale,rotation);
 }
}
const types=['jackfruit','teak','coconut','areca','bamboo'];
let trees=0;
for(let iz=0;iz<15;iz++)for(let ix=0;ix<15;ix++){
 const x=-28+ix*4+(rnd()-.5)*2.2,z=-28+iz*4+(rnd()-.5)*2.2;
 const edge=Math.max(Math.abs(x),Math.abs(z));
 if(edge<17.5||trailDistanceAt(x,z)<4.2||Math.hypot(x,z-12)<8)continue;
 if(rnd()>.78)continue;
 const type=types[Math.floor(rnd()*types.length)],sc=.78+rnd()*.42;
 branchTree(x,z,type,sc,rnd()*Math.PI*2);trees++;
}
// Instanced undergrowth: broad leaf-card ferns and shrub clusters, all kept off the path.
const underTex=makeAlphaTexture('leaves');
const underMat=new THREE.MeshStandardMaterial({map:underTex,color:'#668b43',transparent:true,alphaTest:.22,side:THREE.DoubleSide,roughness:1});
const fernGeo=new THREE.PlaneGeometry(1,1),fernBatch=new THREE.InstancedMesh(fernGeo,underMat,1800),fernObj=new THREE.Object3D();let fernN=0;
for(let i=0;i<600;i++){const x=(rnd()-.5)*57,z=(rnd()-.5)*57;if(Math.max(Math.abs(x),Math.abs(z))<15||trailDistanceAt(x,z)<2.7)continue;const y=sampleHeight(x,z),h=.45+rnd()*.65;for(let k=0;k<3;k++){fernObj.position.set(x,y+h*.28,z);fernObj.rotation.set(-.18+(rnd()-.5)*.25,rnd()*Math.PI*2+k*Math.PI/3,-.25+(rnd()-.5)*.3);fernObj.scale.set(.35+rnd()*.35,h,1);fernObj.updateMatrix();if(fernN<1800)fernBatch.setMatrixAt(fernN++,fernObj.matrix);}}
fernBatch.count=fernN;fernBatch.instanceMatrix.needsUpdate=true;world.add(fernBatch);
// Banana plants: broad upright leaf cards in small edge-side groups.
const bananaBatch=new THREE.InstancedMesh(fernGeo,underMat,420),bananaObj=new THREE.Object3D();let bananaN=0;
for(let i=0;i<70;i++){const x=(rnd()-.5)*55,z=(rnd()-.5)*55;if(Math.max(Math.abs(x),Math.abs(z))<19||trailDistanceAt(x,z)<4)continue;const y=sampleHeight(x,z);for(let k=0;k<6;k++){bananaObj.position.set(x,y+.75,z);bananaObj.rotation.set((rnd()-.5)*.45,rnd()*Math.PI*2+k*Math.PI/3,(rnd()-.5)*.55);bananaObj.scale.set(.45+rnd()*.25,1.5+rnd()*.7,1);bananaObj.updateMatrix();if(bananaN<420)bananaBatch.setMatrixAt(bananaN++,bananaObj.matrix);}}
bananaBatch.count=bananaN;bananaBatch.instanceMatrix.needsUpdate=true;world.add(bananaBatch);
// Fallen logs and cut stumps, aligned to the uneven ground.
const logGeo=new THREE.CylinderGeometry(.18,.24,1,7),logMat=new THREE.MeshStandardMaterial({color:'#59432e',roughness:1}),logBatch=new THREE.InstancedMesh(logGeo,logMat,42),logObj=new THREE.Object3D();let logN=0;
for(let i=0;i<52&&logN<26;i++){const x=(rnd()-.5)*55,z=(rnd()-.5)*55;if(Math.max(Math.abs(x),Math.abs(z))<18||trailDistanceAt(x,z)<3)continue;const y=sampleHeight(x,z),a=rnd()*Math.PI*2,len=1.6+rnd()*2.4;logObj.position.set(x,y+.2,z);logObj.rotation.set(0,a,Math.PI/2+(rnd()-.5)*.12);logObj.scale.set(1,len,1);logObj.updateMatrix();logBatch.setMatrixAt(logN++,logObj.matrix);}
logBatch.count=logN;logBatch.instanceMatrix.needsUpdate=true;world.add(logBatch);
const stumpGeo=new THREE.CylinderGeometry(.2,.28,.65,7),stumpMat=new THREE.MeshStandardMaterial({color:'#6a5138',roughness:1}),stumpBatch=new THREE.InstancedMesh(stumpGeo,stumpMat,18),stumpObj=new THREE.Object3D();let stumpN=0;
for(let i=0;i<28&&stumpN<14;i++){const x=(rnd()-.5)*55,z=(rnd()-.5)*55;if(Math.max(Math.abs(x),Math.abs(z))<18||trailDistanceAt(x,z)<3)continue;stumpObj.position.set(x,sampleHeight(x,z)+.3,z);stumpObj.rotation.y=rnd()*6;stumpObj.scale.set(.8+rnd()*.5,.65+rnd()*.4,.8+rnd()*.5);stumpObj.updateMatrix();stumpBatch.setMatrixAt(stumpN++,stumpObj.matrix);}
stumpBatch.count=stumpN;stumpBatch.instanceMatrix.needsUpdate=true;world.add(stumpBatch);

// Low shrubs and hanging vines add layered edge growth without closing the play corridor.
const shrubBatch=new THREE.InstancedMesh(fernGeo,underMat,900),shrubObj=new THREE.Object3D();let shrubN=0;
for(let i=0;i<300;i++){const x=(rnd()-.5)*57,z=(rnd()-.5)*57;if(Math.max(Math.abs(x),Math.abs(z))<17||trailDistanceAt(x,z)<2.8)continue;const y=sampleHeight(x,z);for(let k=0;k<3;k++){shrubObj.position.set(x,y+.32,z);shrubObj.rotation.set((rnd()-.5)*.3,rnd()*Math.PI*2+k*Math.PI/3,(rnd()-.5)*.4);shrubObj.scale.set(.55+rnd()*.5,.5+rnd()*.45,1);shrubObj.updateMatrix();if(shrubN<900)shrubBatch.setMatrixAt(shrubN++,shrubObj.matrix);}}
shrubBatch.count=shrubN;shrubBatch.instanceMatrix.needsUpdate=true;world.add(shrubBatch);
const vineMat=new THREE.MeshStandardMaterial({color:'#527c3e',roughness:1}),vineGeo=new THREE.PlaneGeometry(.045,1),vineBatch=new THREE.InstancedMesh(vineGeo,vineMat,180),vineObj=new THREE.Object3D();let vineN=0;
for(let i=0;i<60;i++){const x=(rnd()-.5)*55,z=(rnd()-.5)*55;if(Math.max(Math.abs(x),Math.abs(z))<18||trailDistanceAt(x,z)<3.2)continue;const y=sampleHeight(x,z)+3.2+rnd()*2;for(let k=0;k<3;k++){vineObj.position.set(x+(rnd()-.5)*1.5,y-rnd()*1.2,z+(rnd()-.5)*1.5);vineObj.rotation.set((rnd()-.5)*.25,rnd()*Math.PI*2,(rnd()-.5)*.2);vineObj.scale.set(1,1.2+rnd()*1.8,1);vineObj.updateMatrix();if(vineN<180)vineBatch.setMatrixAt(vineN++,vineObj.matrix);}}
vineBatch.count=vineN;vineBatch.instanceMatrix.needsUpdate=true;world.add(vineBatch);

trunkBatch.count=trunkN;rootBatch.count=rootN;leafBatch.count=leafN;trunkBatch.instanceMatrix.needsUpdate=true;rootBatch.instanceMatrix.needsUpdate=true;leafBatch.instanceMatrix.needsUpdate=true;world.add(trunkBatch,rootBatch,leafBatch);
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
composer.addPass(new OutputPass()); composer.addPass(gradePass);
if (isMobile) bloom.strength = .18;

let yaw = .72, pitch = .34, distance = 48, dragging = false, lastX = 0, lastY = 0, cameraMode='overview';
const target = new THREE.Vector3(0, 2, 0);
function updateCamera() {
  scene.fog = cameraMode==='ground' ? terrainFog : null;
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
document.querySelector('#viewOrbit')?.addEventListener('click',()=>{cameraMode='overview';pitch=.48;distance=76;updateCamera();});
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
