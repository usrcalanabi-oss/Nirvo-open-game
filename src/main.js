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
scene.background = new THREE.Color('#9bb8a4');
scene.fog = new THREE.FogExp2('#9bb8a4', isMobile ? 0.0028 : 0.0021);
const camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.1, 1100);
camera.position.set(145, 105, 180);
const renderer = new THREE.WebGLRenderer({ antialias: !isMobile, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, isMobile ? 1 : 1.35));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = !isMobile;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
app.prepend(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xdcefe5, 0x40583d, 1.85));
const sun = new THREE.DirectionalLight(0xffe5c2, 3.1);
sun.position.set(-150, 230, 80);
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
const terrainMat = mat('#ffffff', .98);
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
const grassTex = makeTexture('grass', '#667f4b');
const rockTex = makeTexture('rock', '#6b7068');
terrainMat.map = grassTex; terrainMat.bumpMap = isMobile ? null : grassTex; terrainMat.bumpScale = .16;
terrainMat.color.set('#d4ddc7'); grassTex.repeat.set(18,18);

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
function heightAt(x, z) {
  let h = 5 + noise(x * .025, z * .025) * 5 + noise(x * .075, z * .075) * 2.1;
  for (const [px,pz,amp,rx,rz] of peaks) {
    const dx = (x-px)/rx, dz = (z-pz)/rz;
    h += amp * Math.exp(-(dx*dx + dz*dz) * 1.12);
  }
  const ridgeA = Math.exp(-Math.pow((z - .48*x + 42) / 24, 2)) * 35;
  const ridgeB = Math.exp(-Math.pow((z + .62*x - 88) / 31, 2)) * 24;
  h += ridgeA + ridgeB;
  h -= 16 * Math.exp(-Math.pow((z + 5) / 55, 2)) * Math.exp(-Math.pow(x / 135, 2));
  return Math.max(1, h);
}
function terrain() {
  const segments = isMobile ? 190 : 280;
  const geo = new THREE.PlaneGeometry(520, 520, segments, segments);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = [];
  const low = new THREE.Color('#426b43'), mid = new THREE.Color('#71834b'), high = new THREE.Color('#77786c'), cliff = new THREE.Color('#a0a092');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), y = heightAt(x, z);
    pos.setY(i, y);
    const slopeNoise = Math.abs(noise(x * .06, z * .06));
    const col = y > 65 ? high.clone().lerp(cliff, THREE.MathUtils.clamp((y - 65) / 42 + slopeNoise * .16, 0, .7)) :
      low.clone().lerp(mid, THREE.MathUtils.clamp(y / 58 + slopeNoise * .18, 0, 1));
    colors.push(col.r, col.g, col.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  terrainMat.vertexColors = true;
  const ground = new THREE.Mesh(geo, terrainMat); ground.receiveShadow = true; ground.castShadow = false; world.add(ground);
  const under = new THREE.Mesh(new THREE.PlaneGeometry(900,900), mat('#243e30'));
  under.rotation.x = -Math.PI / 2; under.position.y = -2; world.add(under);
}
terrain();

function seededRandom(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const rnd = seededRandom(20261227);
const dummy = new THREE.Object3D();
const treeCount = isMobile ? 1150 : 2450;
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
function addInstancedForest(list, type) {
  const count = list.length;
  if (!count) return;
  const trunkGeo = type === 'palm' ? new THREE.CylinderGeometry(.12,.25,6.6,6) :
    type === 'bamboo' ? new THREE.CylinderGeometry(.045,.07,5.4,5) : new THREE.CylinderGeometry(.16,.34,5.8,7);
  const trunkMat = mat(type === 'bamboo' ? '#58734a' : '#654a31', .96);
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
  trunks.castShadow = !isMobile; trunks.receiveShadow = true;
  const crownGeo = type === 'palm' ? new THREE.ConeGeometry(.42,5.3,5) :
    type === 'bamboo' ? new THREE.ConeGeometry(.52,2.3,5) : new THREE.IcosahedronGeometry(2.45,1);
  const crownMat = mat(type === 'bamboo' ? '#527849' : '#426d43', .94);
  const crowns = new THREE.InstancedMesh(crownGeo, crownMat, type === 'bamboo' ? count * 3 : type === 'palm' ? count * 7 : count * 3);
  crowns.castShadow = !isMobile; crowns.receiveShadow = true;
  let ci = 0;
  list.forEach((p, instanceIndex) => {
    const s = p.scale;
    dummy.position.set(p.x, p.y + (type === 'palm' ? 3.3 : type === 'bamboo' ? 2.7 : 2.9) * s, p.z);
    dummy.rotation.set(0, p.rotation, type === 'palm' ? .035 : 0); dummy.scale.set(s,s,s); dummy.updateMatrix();
    trunks.setMatrixAt(instanceIndex, dummy.matrix);
    const clusters = type === 'bamboo' ? 3 : type === 'palm' ? 7 : 3;
    for (let j=0;j<clusters;j++) {
      const a = p.rotation + j * Math.PI * 2 / clusters;
      dummy.position.set(p.x + Math.cos(a) * (type === 'palm' ? 2.0 : type === 'bamboo' ? .38 : 1.05) * s,
        p.y + (type === 'palm' ? 6.5 : type === 'bamboo' ? 4.8 : 5.3) * s + (type === 'bamboo' ? j*.15 : 0),
        p.z + Math.sin(a) * (type === 'palm' ? 2.0 : type === 'bamboo' ? .38 : 1.05) * s);
      dummy.rotation.set(type === 'palm' ? .78 : 0, a, type === 'palm' ? Math.cos(a)*.7 : 0);
      dummy.scale.set(type === 'palm' ? .8*s : type === 'bamboo' ? .7*s : 1.0*s, type === 'palm' ? 1.1*s : type === 'bamboo' ? 1.15*s : .82*s, type === 'palm' ? .8*s : type === 'bamboo' ? .7*s : 1.0*s);
      dummy.updateMatrix(); crowns.setMatrixAt(ci++, dummy.matrix);
    }
  });
  trunks.instanceMatrix.needsUpdate = true; crowns.instanceMatrix.needsUpdate = true;
  world.add(trunks, crowns);
}
addInstancedForest(broadPositions, 'broadleaf');
addInstancedForest(palmPositions, 'palm');
addInstancedForest(bambooPositions, 'bamboo');

// A small natural highland pool provides the planar reflection surface; there is no dam or reservoir.
const pool = new Reflector(new THREE.CircleGeometry(23, 64), {
  clipBias: .003, textureWidth: isMobile ? 512 : 1024, textureHeight: isMobile ? 512 : 1024,
  color: 0x8aa7a2, recursion: 0
});
pool.rotation.x = -Math.PI / 2; pool.position.set(5, heightAt(5, -28) + .12, -28); pool.scale.set(1.35, .82, 1); world.add(pool);
const poolBed = new THREE.Mesh(new THREE.CircleGeometry(24, 64), mat('#344d43', .22, .08));
poolBed.rotation.x = -Math.PI / 2; poolBed.position.set(5, pool.position.y - .7, -28); poolBed.scale.set(1.35,.82,1); world.add(poolBed);

// Soft, stylised volumetric shafts between canopy gaps and the valley floor.
const shafts = new THREE.Group(); world.add(shafts);
const beamMaterial = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  uniforms: { color: { value: new THREE.Color('#f4d9a0') }, time: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
  fragmentShader: 'varying vec2 vUv; uniform vec3 color; uniform float time; void main(){float edge=smoothstep(0.0,.22,vUv.x)*smoothstep(1.0,.78,vUv.x);float fade=smoothstep(0.0,.16,vUv.y)*(1.0-smoothstep(.72,1.0,vUv.y));float pulse=.82+.18*sin(time+vUv.y*4.0);gl_FragColor=vec4(color,edge*fade*.12*pulse);}'
});
for (let i=0;i<(isMobile?5:11);i++) {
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

let yaw = .72, pitch = .34, distance = 190, dragging = false, lastX = 0, lastY = 0;
const target = new THREE.Vector3(0, 28, 0);
function updateCamera() {
  const cp = Math.cos(pitch);
  camera.position.set(target.x + Math.sin(yaw)*cp*distance, target.y + Math.sin(pitch)*distance, target.z + Math.cos(yaw)*cp*distance);
  camera.lookAt(target);
}
updateCamera();
renderer.domElement.addEventListener('pointerdown', e => { dragging = true; lastX=e.clientX; lastY=e.clientY; renderer.domElement.setPointerCapture(e.pointerId); });
renderer.domElement.addEventListener('pointerup', () => dragging = false);
renderer.domElement.addEventListener('pointercancel', () => dragging = false);
renderer.domElement.addEventListener('pointermove', e => {
  if (!dragging) return;
  yaw -= (e.clientX-lastX)*.004; pitch = THREE.MathUtils.clamp(pitch+(e.clientY-lastY)*.003, .08, 1.05);
  lastX=e.clientX; lastY=e.clientY; updateCamera();
});
addEventListener('wheel', e => { distance = THREE.MathUtils.clamp(distance + e.deltaY*.12, 70, 310); updateCamera(); }, { passive: true });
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
const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), .04);
  if (started) {
    const step = 32 * dt;
    if (keys.w || keys.arrowup || keys.up) target.z -= step;
    if (keys.s || keys.arrowdown || keys.down) target.z += step;
    if (keys.a || keys.arrowleft || keys.left) target.x -= step;
    if (keys.d || keys.arrowright || keys.right) target.x += step;
    target.x = THREE.MathUtils.clamp(target.x,-210,210); target.z = THREE.MathUtils.clamp(target.z,-210,210);
    updateCamera();
  }
  beamMaterial.uniforms.time.value = clock.elapsedTime;
  composer.render();
}
animate();
addEventListener('resize', () => {
  camera.aspect=innerWidth/innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth,innerHeight);
  composer.setSize(innerWidth,innerHeight); bloom.setSize(innerWidth,innerHeight);
});
window.addEventListener('error', e => { const l=document.querySelector('#loading'); if(l && !started){l.classList.remove('hide');l.textContent='WORLD ERROR: '+e.message;} });
