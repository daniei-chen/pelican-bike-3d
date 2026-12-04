// 通用工具：数学、放样几何、羽毛、IK、弹簧、批量合并、画布纹理。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const TAU = Math.PI * 2;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const damp = (cur, target, lambda, dt) => cur + (target - cur) * (1 - Math.exp(-lambda * dt));
export const rad = (d) => (d * Math.PI) / 180;

// 可复现的伪随机数
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 平滑的 1D 噪声（用于抖动/摆动）
export function noise1(x) {
  const i = Math.floor(x);
  const f = x - i;
  const h = (n) => {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const u = f * f * (3 - 2 * f);
  return lerp(h(i), h(i + 1), u) * 2 - 1;
}

const _up = new THREE.Vector3(0, 1, 0);
const _d = new THREE.Vector3();

export function canvasTexture(w, h, draw, { srgb = true, repeat = null, aniso = 8 } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

export function mesh(geo, mat, { cast = true, receive = true } = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast;
  m.receiveShadow = receive;
  return m;
}

// 两点之间的圆柱（a 端半径 r1，b 端半径 r2）
export function cyl(a, b, r1, r2, mat, radial = 12, open = false) {
  _d.subVectors(b, a);
  const len = _d.length();
  const g = new THREE.CylinderGeometry(r2, r1, len, radial, 1, open);
  const m = new THREE.Mesh(g, mat);
  m.position.copy(a).addScaledVector(_d, 0.5);
  m.quaternion.setFromUnitVectors(_up, _d.normalize());
  return m;
}

// 沿曲线的圆管
export function tubeAlong(points, radius, mat, { segs = 32, radial = 10, closed = false, tension = 0.5 } = {}) {
  const curve = new THREE.CatmullRomCurve3(points, closed, 'catmullrom', tension);
  return mesh(new THREE.TubeGeometry(curve, segs, radius, radial, closed), mat);
}

// 闭合环的接缝法线平均（环的首尾点重复以承载 UV）
export function fixSeamNormals(g, M, cols) {
  const n = g.attributes.normal;
  const N = cols - 1;
  for (let i = 0; i < M; i++) {
    const a = i * cols;
    const b = i * cols + N;
    const x = n.getX(a) + n.getX(b);
    const y = n.getY(a) + n.getY(b);
    const z = n.getZ(a) + n.getZ(b);
    const l = Math.hypot(x, y, z) || 1;
    n.setXYZ(a, x / l, y / l, z / l);
    n.setXYZ(b, x / l, y / l, z / l);
  }
  n.needsUpdate = true;
}

// 放样：rings 为 M 个环，每环 N 个点。约定：环内点按 u×v = 前进方向 排列时法线朝外。
export function loftGeometry(rings, { closed = true, flip = false } = {}) {
  const M = rings.length;
  const N = rings[0].length;
  const cols = closed ? N + 1 : N;
  const pos = new Float32Array(M * cols * 3);
  const uv = new Float32Array(M * cols * 2);
  for (let i = 0; i < M; i++) {
    for (let j = 0; j < cols; j++) {
      const p = rings[i][j % N];
      const k = i * cols + j;
      pos[k * 3] = p.x;
      pos[k * 3 + 1] = p.y;
      pos[k * 3 + 2] = p.z;
      uv[k * 2] = i / (M - 1);
      uv[k * 2 + 1] = j / (cols - 1);
    }
  }
  const idx = [];
  for (let i = 0; i < M - 1; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      if (flip) idx.push(a, c, b, b, c, d);
      else idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (closed) fixSeamNormals(g, M, cols);
  return g;
}

// 椭圆环：center + u*ru*cos(t) + v*rv*sin(t)
export function ring(center, u, v, ru, rv, N = 16) {
  const out = [];
  for (let j = 0; j < N; j++) {
    const t = (j / N) * TAU;
    out.push(
      new THREE.Vector3()
        .copy(center)
        .addScaledVector(u, ru * Math.cos(t))
        .addScaledVector(v, rv * Math.sin(t))
    );
  }
  return out;
}

// 超椭圆环（圆角矩形截面）：n=2 为椭圆，n 越大越方
export function superRing(center, u, v, ru, rv, N = 16, n = 2.6) {
  const out = [];
  const sp = (x) => Math.sign(x) * Math.pow(Math.abs(x), 2 / n);
  for (let j = 0; j < N; j++) {
    const t = (j / N) * TAU;
    out.push(
      new THREE.Vector3()
        .copy(center)
        .addScaledVector(u, ru * sp(Math.cos(t)))
        .addScaledVector(v, rv * sp(Math.sin(t)))
    );
  }
  return out;
}

// 沿 +Y 的渐变胶囊肢段（底端半径 r0 在 y=0，顶端半径 r1 在 y=L）
export function limbGeometry(L, r0, r1, { radial = 14, cap = 4, flat = 1 } = {}) {
  const rings = [];
  const u = new THREE.Vector3(0, 0, 1);
  const v = new THREE.Vector3(1, 0, 0);
  const c = new THREE.Vector3();
  for (let i = 0; i <= cap; i++) {
    const a = -Math.PI / 2 + (Math.PI / 2) * (i / cap);
    c.set(0, Math.sin(a) * r0, 0);
    rings.push(ring(c, u, v, Math.max(1e-5, Math.cos(a) * r0), Math.max(1e-5, Math.cos(a) * r0 * flat), radial));
  }
  for (let i = 0; i <= cap; i++) {
    const a = (Math.PI / 2) * (i / cap);
    c.set(0, L + Math.sin(a) * r1, 0);
    rings.push(ring(c, u, v, Math.max(1e-5, Math.cos(a) * r1), Math.max(1e-5, Math.cos(a) * r1 * flat), radial));
  }
  return loftGeometry(rings);
}

// 羽毛/叶片：根部在原点，沿 +X 伸展，宽度沿 Z，正面法线 +Y。curl 沿长度下弯，cup 两侧上翘。
export function featherGeometry({ length = 0.2, width = 0.05, curl = 0.08, cup = 0.2, nu = 9, nv = 4, widest = 0.6, tip = 0.5 } = {}) {
  const cols = nv * 2 + 1;
  const pos = new Float32Array((nu + 1) * cols * 3);
  const uv = new Float32Array((nu + 1) * cols * 2);
  const p = Math.log(0.5) / Math.log(widest);
  for (let i = 0; i <= nu; i++) {
    const u = i / nu;
    const hw = 0.5 * width * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(u, p))), tip);
    for (let j = 0; j < cols; j++) {
      const v = (j - nv) / nv;
      const k = i * cols + j;
      pos[k * 3] = u * length;
      pos[k * 3 + 1] = -curl * u * u * length + cup * v * v * hw;
      pos[k * 3 + 2] = v * hw;
      uv[k * 2] = u;
      uv[k * 2 + 1] = j / (cols - 1);
    }
  }
  const idx = [];
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const _ik = new THREE.Vector3();
const _ikp = new THREE.Vector3();

// 两段骨骼解析 IK。pole 为弯曲方向提示。返回夹紧后的末端距离，outMid 为中间关节。
export function solveTwoBone(root, target, l1, l2, pole, outMid, outEnd) {
  _ik.subVectors(target, root);
  const d = _ik.length();
  if (d < 1e-6) _ik.set(0, -1, 0);
  else _ik.multiplyScalar(1 / d);
  const dc = clamp(d, Math.abs(l1 - l2) * 1.02 + 1e-4, (l1 + l2) * 0.998);
  const a = (l1 * l1 - l2 * l2 + dc * dc) / (2 * dc);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  _ikp.copy(pole).addScaledVector(_ik, -pole.dot(_ik));
  if (_ikp.lengthSq() < 1e-8) {
    _ikp.set(0, 0, 1).addScaledVector(_ik, -_ik.z);
    if (_ikp.lengthSq() < 1e-8) _ikp.set(1, 0, 0);
  }
  _ikp.normalize();
  outMid.copy(root).addScaledVector(_ik, a).addScaledVector(_ikp, h);
  if (outEnd) outEnd.copy(root).addScaledVector(_ik, dc);
  return dc;
}

const _bx = new THREE.Vector3();
const _by = new THREE.Vector3();
const _bz = new THREE.Vector3();
const _bm = new THREE.Matrix4();

// 把沿 +Y 建模的肢段摆到 A→B，并用 hint 固定绕自身轴的扭转
export function orientLimb(obj, A, B, hint) {
  _by.subVectors(B, A).normalize();
  _bz.copy(hint).addScaledVector(_by, -hint.dot(_by));
  if (_bz.lengthSq() < 1e-8) {
    _bz.set(0, 0, 1).addScaledVector(_by, -_by.z);
    if (_bz.lengthSq() < 1e-8) _bz.set(1, 0, 0);
  }
  _bz.normalize();
  _bx.crossVectors(_by, _bz);
  _bm.makeBasis(_bx, _by, _bz);
  obj.quaternion.setFromRotationMatrix(_bm);
  obj.position.copy(A);
}

// 阻尼弹簧（半隐式欧拉 + 子步）
export class Spring {
  constructor(k = 120, c = 12, x = 0) {
    this.k = k;
    this.c = c;
    this.x = x;
    this.v = 0;
  }
  step(dt, target) {
    const n = Math.max(1, Math.ceil(dt / 0.006));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      const a = -this.k * (this.x - target) - this.c * this.v;
      this.v += a * h;
      this.x += this.v * h;
    }
    return this.x;
  }
  kick(v) {
    this.v += v;
  }
}

// 把很多小几何体按材质合并成少量网格，降低 draw call
export class Batch {
  constructor() {
    this.map = new Map();
  }
  add(geo, mat, matrix = null) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
    }
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((g.attributes.position.count) * 2), 2));
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    if (matrix) g.applyMatrix4(matrix);
    if (!this.map.has(mat)) this.map.set(mat, []);
    this.map.get(mat).push(g);
    return this;
  }
  // 加入一个已摆好位置的 Mesh
  addMesh(m) {
    m.updateMatrix();
    return this.add(m.geometry, m.material, m.matrix);
  }
  build({ cast = true, receive = true } = {}) {
    const group = new THREE.Group();
    for (const [mat, list] of this.map) {
      const g = mergeGeometries(list, false);
      if (!g) continue;
      group.add(mesh(g, mat, { cast, receive }));
    }
    return group;
  }
}
