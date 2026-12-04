// main.js — 入口：渲染器与后期、场景装配、主循环、相机系统、交互、调试接口。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createBicycle } from './bicycle.js';
import { createPelican } from './pelican.js';
import { createWorld } from './world-entry.js';
import { createFX } from './fx.js';
import { createAudio } from './audio.js';
import { createUI, CAMS } from './ui.js';
import { clamp, damp, smoothstep, rad } from './util.js';

const V3 = THREE.Vector3;
const params = new URLSearchParams(location.search);
const canvas = document.getElementById('scene');

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (err) {
  document.getElementById('fade').innerHTML =
    '<div class="msg">当前浏览器无法创建 WebGL 上下文，3D 动画无法显示。<br>请换用新版 Chrome / Edge / Firefox / Safari。</div>';
  throw err;
}
let pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
renderer.setPixelRatio(pixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 4000);
const world = createWorld({ renderer, scene, quality: 'high' });

// 后期：HDR 渲染 → 泛光 → 色调映射输出（4x MSAA）
const composer = new EffectComposer(
  renderer,
  new THREE.WebGLRenderTarget(window.innerWidth * pixelRatio, window.innerHeight * pixelRatio, { type: THREE.HalfFloatType, samples: 4 })
);
composer.setPixelRatio(pixelRatio);
composer.setSize(window.innerWidth, window.innerHeight);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.2, 0.55, 1.35);
composer.addPass(bloom);
composer.addPass(new OutputPass());

const state = {
  time: 0,
  s: 0,
  speed: 4.6,
  targetSpeed: 4.6,
  wheelAngle: 0,
  crankAngle: 0,
  hour: 10.5,
  cycle: true,
  paused: false,
  sound: true,
  camMode: 'orbit',
  quality: 'high',
  hidden: false,
  manual: params.has('manual'),
};

// ---- 主角 ----
const rig = new THREE.Group();
rig.rotation.order = 'YXZ';
scene.add(rig);
const bike = createBicycle();
rig.add(bike.group);
const pelican = createPelican(bike);
rig.add(pelican.root);
// 第一人称：镜头就在颅骨上方几厘米，颅骨落在近裁剪面以内，会被切出"透视"破面。
// 镜头贴近后把颅骨、冠羽、眼睛换成"只投影不绘制"的材质：喙与喉囊照常可见，地面影子不变。
const povHidden = [];
pelican.head.traverse((o) => {
  if (!o.isMesh) return;
  let p = o;
  while (p && !p.userData.povHide) p = p.parent;
  if (!p) return;
  const ghost = o.material.clone();
  ghost.colorWrite = false;
  ghost.depthWrite = false;
  povHidden.push({ mesh: o, solid: o.material, ghost });
});
let povGhost = false;
function updatePovGhost() {
  pelican.head.getWorldPosition(_v);
  const near = _v.distanceToSquared(camera.position) < 0.55 * 0.55;
  const want = cam.mode === 'pov' ? cam.blend >= 1 : near;
  if (want === povGhost) return;
  povGhost = want;
  for (const h of povHidden) h.mesh.material = want ? h.ghost : h.solid;
}
const audio = createAudio();
const fx = createFX({ rig, bike, pelican, audio });

// ---- 相机 ----
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.enablePan = false;
controls.minDistance = 1.6;
controls.maxDistance = 45;
controls.maxPolarAngle = Math.PI / 2 - 0.03;
controls.autoRotateSpeed = 0.55;
controls.target.set(0, 0.8, 0);

const cam = {
  mode: 'orbit',
  yaw: 0,
  blend: 1,
  idle: 10,
  cineT: 0,
  cineIdx: 0,
  tgt: new V3(0, 0.8, 0),
  wantPos: new V3(),
  wantTgt: new V3(),
  fromPos: new V3(),
  fromTgt: new V3(),
  lastRig: new V3(),
  fit: 1,
};
const SHOTS = [
  { p: [-1.3, 0.3, 2.8], t: [0.1, 0.88, 0], dur: 6, drift: 0.25, occl: false },
  { p: [3.3, 1.35, 2.3], t: [0, 0.9, 0], dur: 7, drift: -0.2 },
  { p: [-4.6, 3.3, -1.6], t: [0.6, 0.8, 0], dur: 7, drift: 0.15 },
  { p: [0.6, 1.0, 5.6], t: [0.2, 0.85, 0], dur: 7, drift: 0.1 },
  { p: [1.6, 1.55, 0.95], t: [0.28, 1.32, 0], dur: 6, drift: -0.3, occl: false },
  { p: [2.2, 5.2, 2.2], t: [0, 0.5, 0], dur: 7, drift: 0.35 },
];
// 各镜头模式的垂直视场角（第一人称用广角，才看得到自己的喙和前方的路）
const FOV = { orbit: 40, chase: 42, side: 38, front: 40, top: 40, pov: 60, cine: 40 };
const POV = { back: 0.07, up: 0.125, pitch: 12 };
// 窄屏 / 竖屏自适应：宽高比小于 1 时按比例拉远机位，并把画面整体上移，给底部面板让位
const FIT_W = { chase: 0.35, side: 1, front: 1, top: 0.3, cine: 1 };
const fitState = { fit: 1, shift: 0, shiftApplied: 0, hFree: 1 };
// 可用画面 = 底部面板（含提示行）以上的部分；主体在可用区域内居中，横向或纵向放不下时拉远机位
function applyFit() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (!(w > 0 && h > 0)) return;
  const a = w / h;
  const bottom = document.querySelector('#ui .bottom');
  const hFree = clamp((bottom ? bottom.getBoundingClientRect().top : h) / h, 0.5, 1);
  const fitH = 0.8 / a; // 横向：窄屏拉远
  const fitV = 0.936 / hFree; // 纵向：面板占比大时拉远（桌面 16:9 约 1.07）
  fitState.fit = clamp(Math.max(fitH, fitV), 1, 2.6);
  fitState.hFree = hFree;
  fitState.shift = Math.round(h * Math.max(clamp((fitH - 1) * 0.5, 0, 0.12), (1 - hFree) / 2));
  camera.aspect = a;
  fitState.shiftApplied = -1;
  applyShift(cam.mode === 'pov' ? 0 : fitState.shift);
  camera.updateProjectionMatrix();
  controls.minDistance = 1.6 * fitState.fit;
}
// 画面整体上移 px 像素（镜头偏移，不改变透视）；第一人称不偏移，避免露出头部被近裁剪面切开的部分
function applyShift(px) {
  if (px === fitState.shiftApplied) return;
  fitState.shiftApplied = px;
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (px > 0) camera.setViewOffset(w, h, 0, px, w, h);
  else camera.clearViewOffset();
}
const _X = new V3();
const _Z = new V3();
const _a = new V3();
const _b = new V3();
const _v = new V3();
const _q = new THREE.Quaternion();

// 把“相对车身”的偏移（+X 前进、+Z 右侧）按当前车头朝向变换到世界坐标
function rigRel(x, y, z, out) {
  const c = Math.cos(rig.rotation.y);
  const s = Math.sin(rig.rotation.y);
  return out.set(x * c + z * s, y, -x * s + z * c).add(rig.position);
}

function rel(x, y, z, out) {
  out.copy(rig.position).addScaledVector(_X, x).addScaledVector(_Z, z);
  out.y += y;
  return out;
}

function pose(mode, time, p, t) {
  switch (mode) {
    case 'chase':
      rel(-4.3, 2.5, 0, p);
      rel(1.4, 0.75, 0, t);
      break;
    case 'side':
      rel(0.3 + 0.7 * Math.sin(time * 0.17), 0.95, 4.4, p);
      rel(0.15, 0.85, 0, t);
      break;
    case 'front':
      rel(4.4, 1.15, 1.2 * Math.sin(time * 0.21), p);
      rel(0, 0.9, 0, t);
      break;
    case 'top':
      rel(-0.7, 7.4, 0, p);
      rel(0.25, 0, 0, t);
      break;
    case 'pov': {
      // 第一人称：镜头贴在眼睛后上方，随头部转动；画面下方是伸向前方的喙
      pelican.head.updateWorldMatrix(true, false);
      _v.setFromMatrixColumn(pelican.head.matrixWorld, 0).normalize();
      _a.set(_v.x, 0, _v.z);
      if (_a.lengthSq() < 1e-6) _a.copy(_X);
      _a.normalize();
      pelican.head.getWorldPosition(p);
      p.addScaledVector(_a, -POV.back);
      p.y += POV.up;
      const pitch = Math.asin(clamp(_v.y, -1, 1)) * 0.35 - rad(POV.pitch);
      t.copy(p).addScaledVector(_a, Math.cos(pitch) * 6);
      t.y += Math.sin(pitch) * 6;
      break;
    }
    case 'cine': {
      const sh = SHOTS[cam.cineIdx];
      const a = sh.drift * (cam.cineT - sh.dur / 2);
      const c = Math.cos(a);
      const s = Math.sin(a);
      const ox = sh.p[0] - sh.t[0];
      const oz = sh.p[2] - sh.t[2];
      rel(sh.t[0] + ox * c - oz * s, sh.p[1], sh.t[2] + ox * s + oz * c, p);
      rel(sh.t[0], sh.t[1], sh.t[2], t);
      break;
    }
    default:
      break;
  }
  const fw = FIT_W[mode];
  if (fw && fitState.fit > 1) {
    const k = 1 + (fitState.fit - 1) * fw;
    p.sub(t).multiplyScalar(k).add(t);
  }
}

function beginBlend() {
  cam.fromPos.copy(camera.position).sub(rig.position);
  cam.fromTgt.copy(cam.tgt).sub(rig.position);
  cam.blend = 0;
}

function setCam(mode) {
  if (mode === cam.mode) return;
  beginBlend();
  cam.mode = mode;
  cam.cineT = 0;
  state.camMode = mode;
  if (mode === 'orbit') {
    cam.lastRig.copy(rig.position);
    controls.target.copy(rig.position);
    controls.target.y += 0.8;
    controls.enabled = true;
    controls.update();
  } else {
    controls.enabled = false;
  }
  ui.setCam(mode);
}

function dampAngle(cur, target, lambda, dt) {
  let d = target - cur;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  return cur + d * (1 - Math.exp(-lambda * dt));
}

function updateCamera(dt) {
  cam.idle += dt;
  applyShift(cam.mode === 'pov' ? 0 : fitState.shift);
  updatePovGhost();
  const fovWant = FOV[cam.mode] || 40;
  if (Math.abs(camera.fov - fovWant) > 0.01) {
    camera.fov = damp(camera.fov, fovWant, 5, dt);
    camera.updateProjectionMatrix();
  }
  cam.yaw = dampAngle(cam.yaw, rig.rotation.y, 3.5, dt);
  _X.set(Math.cos(cam.yaw), 0, -Math.sin(cam.yaw));
  _Z.set(Math.sin(cam.yaw), 0, Math.cos(cam.yaw));
  if (cam.mode === 'orbit') {
    _v.copy(rig.position).sub(cam.lastRig);
    camera.position.add(_v);
    controls.target.add(_v);
    cam.lastRig.copy(rig.position);
    const fk = fitState.fit / cam.fit;
    if (Math.abs(fk - 1) > 1e-3) camera.position.sub(controls.target).multiplyScalar(fk).add(controls.target);
    cam.fit = fitState.fit;
    controls.autoRotate = cam.idle > 4;
    controls.update();
    cam.tgt.copy(controls.target);
    updateOcclusion();
    return;
  }
  if (cam.mode === 'cine') {
    cam.cineT += dt;
    if (cam.cineT > SHOTS[cam.cineIdx].dur) {
      cam.cineT = 0;
      cam.cineIdx = (cam.cineIdx + 1) % SHOTS.length;
      beginBlend();
    }
  }
  pose(cam.mode, state.time, cam.wantPos, cam.wantTgt);
  if (cam.blend < 1) {
    cam.blend = Math.min(1, cam.blend + dt / 1.3);
    const e = cam.blend * cam.blend * (3 - 2 * cam.blend);
    _a.copy(rig.position).add(cam.fromPos);
    _b.copy(rig.position).add(cam.fromTgt);
    camera.position.lerpVectors(_a, cam.wantPos, e);
    cam.tgt.lerpVectors(_b, cam.wantTgt, e);
  } else {
    camera.position.copy(cam.wantPos);
    cam.tgt.copy(cam.wantTgt);
  }
  if (camera.position.y < rig.position.y + 0.22) camera.position.y = rig.position.y + 0.22;
  camera.lookAt(cam.tgt);
  updateOcclusion();
}

// ---- 遮挡镂空：相机与主角连线上的前景物体（灯杆、树干、围栏、灌木）用抖动方式镂空，主角始终可见 ----
const occl = {
  on: { value: 0 },
  b: { value: new V3(0, 0, -4) }, // 目标点（视图空间）
  rad: { value: new THREE.Vector2(0.4, 0.85) },
  tr: { value: new THREE.Vector2(0.08, 0.7) },
};
const OCCL_TMIN = { orbit: 0.08, side: 0.08, front: 0.08, chase: 0.1, cine: 0.25 };
function patchOcclusion(mat) {
  if (!mat || mat.userData.occl || !(mat.isMeshStandardMaterial || mat.isMeshLambertMaterial || mat.isMeshPhongMaterial)) return;
  mat.userData.occl = true;
  const prevCompile = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey;
  mat.onBeforeCompile = (shader, r) => {
    if (prevCompile) prevCompile.call(mat, shader, r);
    shader.uniforms.uOcclOn = occl.on;
    shader.uniforms.uOcclB = occl.b;
    shader.uniforms.uOcclRad = occl.rad;
    shader.uniforms.uOcclTr = occl.tr;
    shader.fragmentShader =
      'uniform float uOcclOn;\nuniform vec3 uOcclB;\nuniform vec2 uOcclRad;\nuniform vec2 uOcclTr;\n' +
      shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        '#include <clipping_planes_fragment>\n' +
          'if ( uOcclOn > 0.5 ) {\n' +
          '  float ott = dot( - vViewPosition, uOcclB ) / dot( uOcclB, uOcclB );\n' +
          '  if ( ott > uOcclTr.x && ott < uOcclTr.y ) {\n' +
          '    float od = length( - vViewPosition - uOcclB * ott );\n' +
          '    float oa = smoothstep( uOcclRad.x, uOcclRad.y, od );\n' +
          '    if ( oa < 1.0 ) {\n' +
          '      float on = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );\n' +
          '      if ( on > oa ) discard;\n' +
          '    }\n' +
          '  }\n' +
          '}\n'
      );
  };
  mat.customProgramCacheKey = () => (prevKey ? prevKey.call(mat) : '') + '|occl';
  mat.needsUpdate = true;
}
world.group.traverse((o) => {
  if (!o.material) return;
  if (Array.isArray(o.material)) o.material.forEach(patchOcclusion);
  else patchOcclusion(o.material);
});
function updateOcclusion() {
  const tmin = cam.mode === 'cine' && SHOTS[cam.cineIdx].occl === false ? 0 : OCCL_TMIN[cam.mode];
  occl.on.value = tmin ? 1 : 0;
  if (!tmin) return;
  camera.updateMatrixWorld();
  occl.b.value.copy(cam.tgt).applyMatrix4(camera.matrixWorldInverse);
  occl.tr.value.x = tmin;
}

controls.addEventListener('start', () => {
  cam.idle = 0;
});
controls.addEventListener('change', () => {
  if (cam.mode === 'orbit' && controls.autoRotate) cam.idle = Math.min(cam.idle, 4.01);
});

// ---- 模拟 ----
const frame = { pos: new V3(), tangent: new V3(), right: new V3(), curvature: 0 };
const env = {};
const hop = { y: 0, v: 0, air: false, squash: 0 };
const look = { t: 0, yaw: 0, pitch: 0 };
let clapT = 0;
let hourApplied = -1;
let lastTick = 0;
let lastUiTick = -1;

function simulate(dt) {
  state.time += dt;
  const time = state.time;
  if (state.cycle) {
    state.hour = (state.hour + dt * (24 / 300)) % 24;
    if (time - lastUiTick > 0.25) {
      lastUiTick = time;
      ui.setHour(state.hour);
    }
  }
  state.speed = damp(state.speed, state.targetSpeed, 2.2, dt);

  // 跳跃
  let hopPitch = 0;
  let accY = 0;
  if (hop.air) {
    hop.v -= 14.5 * dt;
    hop.y += hop.v * dt;
    accY = -14.5;
    if (hop.y <= 0) {
      hop.y = 0;
      hop.air = false;
      hop.squash = 1;
      audio.land();
    }
  }
  hop.squash = Math.max(0, hop.squash - dt * 4);
  if (hop.air) hopPitch = Math.min(clamp(hop.v * 0.075, -0.1, 0.2), Math.asin(Math.min(1, hop.y / 0.44)));

  const ds = state.speed * dt;
  state.s = (state.s + ds) % world.road.length;
  state.wheelAngle += ds / bike.P.R;
  state.crankAngle = state.wheelAngle / bike.P.gear;
  world.road.sample(state.s, frame);
  const yaw = Math.atan2(-frame.tangent.z, frame.tangent.x);
  const ph = -state.crankAngle;
  const amp = clamp(state.speed / 4.6, 0.2, 1.7);
  // 压弯：向弯心倾斜；踩踏时车身轻微左右摆动
  const lean = Math.atan((state.speed * state.speed * frame.curvature) / 9.81) * 0.9 - 0.012 * Math.cos(ph) * amp;
  rig.position.copy(frame.pos);
  rig.position.y += hop.y;
  rig.rotation.set(lean, yaw, hopPitch);
  const steer = Math.atan(bike.P.wheelbase * frame.curvature) + (Math.sin(time * 1.3) * 0.03 + Math.sin(time * 3.7) * 0.012) * amp;
  bike.setState(state.wheelAngle, state.crankAngle, steer);
  bike.update(dt, time);

  // 昼夜
  const h = state.hour;
  if (Math.abs(h - hourApplied) > 0.004) {
    const night = clamp(smoothstep(18.0, 19.3, h) + (1 - smoothstep(5.0, 6.3, h)), 0, 1);
    world.setTimeOfDay(h);
    hourApplied = h;
    bike.setNight(night);
  }

  // 鹈鹕
  env.crankAngle = state.crankAngle;
  env.speed = state.speed;
  env.rollAdd = -lean * 0.35;
  env.lift = -0.018 * hop.squash;
  env.accY = accY;
  env.sagAdd = 0.03 * hop.squash;
  // 高速时俯身冲刺
  const sprint = smoothstep(6.5, 11, state.speed);
  env.pitchAdd = 0.1 * sprint;
  env.headX = 0.05 * sprint;
  env.headY = -0.05 * sprint;
  env.lookYaw = 0;
  env.lookPitch = 0;
  env.headX = 0;
  env.headY = 0;
  env.headZ = 0;
  env.blink = 0;
  env.mouth = 0;
  env.fishU = 0.3;
  env.fishA = 0;
  env.gulpU = -1;
  env.gulpA = 0;
  if (look.t > 0) {
    look.t -= dt;
    const w = smoothstep(0, 0.3, look.t);
    env.lookYaw = look.yaw * w;
    env.lookPitch = look.pitch * w;
  }
  if (clapT > 0) {
    clapT -= dt;
    env.mouth = Math.max(env.mouth, 0.55 * Math.abs(Math.sin(clapT * 13)) * smoothstep(0, 0.25, clapT));
  }
  fx.update(dt, time, state.speed, env);
  pelican.update(dt, time, env);

  world.update(dt, time, rig.position, camera);

  const tickN = Math.floor(state.crankAngle / Math.PI);
  if (tickN !== lastTick) {
    lastTick = tickN;
    if (state.speed > 0.3) audio.tick();
  }
  audio.update(time, state.speed);
}

renderer.info.autoReset = false;
function renderFrame() {
  renderer.info.reset();
  if (state.quality === 'high') composer.render();
  else renderer.render(scene, camera);
}

// ---- 交互 ----
const actions = {
  gesture() {
    audio.start();
  },
  setCam(m) {
    setCam(m);
  },
  setSpeed(v) {
    state.targetSpeed = v;
    ui.setSpeed(v);
  },
  setHour(h) {
    state.hour = h;
    state.cycle = false;
    ui.setHour(h);
    ui.setCycle(false);
  },
  bell() {
    audio.start();
    bike.ringBell();
    audio.bell();
  },
  feed() {
    audio.start();
    fx.startFeed();
  },
  hop() {
    audio.start();
    if (!hop.air) {
      hop.v = 2.7;
      hop.air = true;
      audio.hop();
    }
  },
  cycle() {
    state.cycle = !state.cycle;
    ui.setCycle(state.cycle);
  },
  pause() {
    state.paused = !state.paused;
    ui.setPaused(state.paused);
  },
  sound() {
    state.sound = !state.sound;
    audio.setEnabled(state.sound);
    ui.setSound(state.sound);
  },
};
const ui = createUI(state, actions);

window.addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  audio.start();
  if (k === ' ') {
    e.preventDefault();
    actions.hop();
  } else if (k === 'b') actions.bell();
  else if (k === 'f') actions.feed();
  else if (k === 'p') actions.pause();
  else if (k === 'm') actions.sound();
  else if (k === 'h') {
    state.hidden = !state.hidden;
    ui.setHidden(state.hidden);
  } else if (k === 'c') {
    const i = CAMS.findIndex((c) => c[0] === cam.mode);
    setCam(CAMS[(i + 1) % CAMS.length][0]);
  }
});

// 点击鹈鹕：它会转头看你并开心地拍喙
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let downX = 0;
let downY = 0;
canvas.addEventListener('pointerdown', (e) => {
  downX = e.clientX;
  downY = e.clientY;
  audio.start();
});
canvas.addEventListener('pointerup', (e) => {
  if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) return;
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  if (raycaster.intersectObjects([pelican.root, bike.group], true).length) {
    pelican.head.getWorldPosition(_v);
    _v.subVectors(camera.position, _v).applyQuaternion(_q.copy(rig.quaternion).invert());
    look.yaw = clamp(Math.atan2(-_v.z, _v.x), -1.25, 1.25);
    look.pitch = clamp(Math.atan2(_v.y, Math.hypot(_v.x, _v.z)) + rad(11), -0.2, 0.7);
    look.t = 2.6;
    clapT = 1.1;
  }
});

window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  applyFit();
});

// ---- 主循环（含自适应画质）----
let last = performance.now();
let fpsAvg = 60;
let lowT = 0;
function loop(now) {
  requestAnimationFrame(loop);
  if (state.manual) return;
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.25) dt = 0.016;
  dt = Math.min(dt, 0.05);
  if (!state.paused) simulate(dt);
  updateCamera(dt);
  renderFrame();
  if (dt > 0) {
    fpsAvg += (1 / dt - fpsAvg) * 0.05;
    if (fpsAvg < 28) {
      lowT += dt;
      if (lowT > 4) {
        lowT = 0;
        if (pixelRatio > 1) {
          pixelRatio = Math.max(1, pixelRatio - 0.5);
          renderer.setPixelRatio(pixelRatio);
          composer.setPixelRatio(pixelRatio);
        } else if (state.quality === 'high') {
          state.quality = 'low';
        }
      }
    } else {
      lowT = Math.max(0, lowT - dt);
    }
  }
}

// ---- 调试接口（截图验证用）----
const dbg = {
  ready: false,
  state,
  camera,
  scene,
  rig,
  bike,
  pelican,
  world,
  cam,
  actions,
  bloom,
  composer,
  renderer,
  occl,
  audio,
  render() {
    renderFrame();
  },
  advance(sec, step = 1 / 60) {
    const n = Math.max(1, Math.round(sec / step));
    for (let i = 0; i < n; i++) {
      simulate(step);
      updateCamera(step);
    }
  },
  // 机位相对车身：p/t 为相对 rig 的偏移
  view(px, py, pz, tx, ty, tz, fov = 40) {
    camera.fov = fov;
    camera.aspect = window.innerWidth / window.innerHeight;
    applyShift(0);
    camera.up.set(0, 1, 0);
    occl.on.value = 0;
    rigRel(px, py, pz, _a);
    rigRel(tx, ty, tz, _b);
    camera.position.copy(_a);
    camera.lookAt(_b);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  },
  // 多视图联系表：views = [{p:[x,y,z], t:[x,y,z], fov}]
  sheet(views, cols = 2) {
    state.manual = true;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const rows = Math.ceil(views.length / cols);
    applyShift(0);
    renderer.setScissorTest(true);
    views.forEach((v, i) => {
      const cw = Math.floor(W / cols);
      const ch = Math.floor(H / rows);
      const x = (i % cols) * cw;
      const y = H - (Math.floor(i / cols) + 1) * ch;
      renderer.setViewport(x, y, cw, ch);
      renderer.setScissor(x, y, cw, ch);
      camera.aspect = cw / ch;
      camera.fov = v.fov || 30;
      camera.up.set(0, 1, 0);
      rigRel(v.p[0], v.p[1], v.p[2], _a);
      rigRel(v.t[0], v.t[1], v.t[2], _b);
      camera.position.copy(_a);
      camera.lookAt(_b);
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    });
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, W, H);
    camera.fov = 40;
    applyFit();
  },
  // 时间条带：每格先推进 adv 秒再渲染，用于检查动画过程
  strip(list, cols = 2) {
    state.manual = true;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const rows = Math.ceil(list.length / cols);
    applyShift(0);
    renderer.setScissorTest(true);
    list.forEach((v, i) => {
      dbg.advance(v.adv ?? 0.1);
      const cw = Math.floor(W / cols);
      const ch = Math.floor(H / rows);
      const x = (i % cols) * cw;
      const y = H - (Math.floor(i / cols) + 1) * ch;
      renderer.setViewport(x, y, cw, ch);
      renderer.setScissor(x, y, cw, ch);
      camera.aspect = cw / ch;
      camera.fov = v.fov || 30;
      camera.up.set(0, 1, 0);
      rigRel(v.p[0], v.p[1], v.p[2], _a);
      rigRel(v.t[0], v.t[1], v.t[2], _b);
      camera.position.copy(_a);
      camera.lookAt(_b);
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    });
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, W, H);
    camera.fov = 40;
    applyFit();
  },
  // 用正式相机系统拍一张（mode 切换后推进 settle 秒）
  shotCam(mode, settle = 2) {
    state.manual = true;
    if (cam.mode !== mode) setCam(mode);
    dbg.advance(settle);
    renderFrame();
  },
  info() {
    return { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geos: renderer.info.memory.geometries, tex: renderer.info.memory.textures, fps: Math.round(fpsAvg), pr: pixelRatio, quality: state.quality };
  },
};
window.__pelican = dbg;

simulate(0);
cam.yaw = rig.rotation.y;
cam.lastRig.copy(rig.position);
applyFit();
// 面板折行或窗口变化时重新计算取景
if (window.ResizeObserver) {
  const ub = document.querySelector('#ui .bottom');
  if (ub) new ResizeObserver(() => applyFit()).observe(ub);
}
camera.position.copy(rig.position).add(new V3(2.6, 1.5, 3.4));
controls.target.copy(rig.position);
controls.target.y += 0.8;
updateCamera(0);
renderFrame();
dbg.ready = true;
requestAnimationFrame(loop);
if (state.manual) {
  document.getElementById('fade').style.display = 'none';
} else {
  requestAnimationFrame(() => document.getElementById('fade').classList.add('off'));
}
