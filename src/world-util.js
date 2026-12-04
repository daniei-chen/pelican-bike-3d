// 世界模块公共工具：随机数、噪声、几何体拼装、风摆着色器补丁。
// 仅依赖 three，全部程序化，运行时无网络资源。
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const mod = (a, n) => ((a % n) + n) % n;
export const angDiff = (a, b) => {
  let d = (a - b) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};

/** 可复现随机数 */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashInt(x, y, s) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
export const hash2 = hashInt;

export function vnoise2(x, y, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hashInt(xi, yi, seed), b = hashInt(xi + 1, yi, seed);
  const c = hashInt(xi, yi + 1, seed), d = hashInt(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm2(x, y, oct = 4, seed = 0) {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < oct; i++) {
    s += a * vnoise2(x, y, seed + i * 17);
    n += a;
    a *= 0.5;
    x *= 2.03;
    y *= 2.03;
  }
  return s / n;
}

/** 周期值噪声（可平铺）：px/py 为晶格周期 */
export function tnoise2(x, y, px, py, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const x0 = mod(xi, px), x1 = mod(xi + 1, px), y0 = mod(yi, py), y1 = mod(yi + 1, py);
  const a = hashInt(x0, y0, seed), b = hashInt(x1, y0, seed);
  const c = hashInt(x0, y1, seed), d = hashInt(x1, y1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function tfbm2(x, y, px, py, oct, seed) {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < oct; i++) {
    s += a * tnoise2(x, y, px, py, seed + i * 31);
    n += a;
    a *= 0.5;
    x *= 2;
    y *= 2;
    px *= 2;
    py *= 2;
  }
  return s / n;
}

export function vnoise3(x, y, z, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const h = (a, b, c) => hashInt(a + c * 57, b + c * 131, seed);
  const x00 = lerp(h(xi, yi, zi), h(xi + 1, yi, zi), u);
  const x10 = lerp(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), u);
  const x01 = lerp(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), u);
  const x11 = lerp(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), u);
  return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w);
}

/** sRGB 十六进制 → 线性工作空间颜色 */
export const C = (hex) => new THREE.Color(hex);

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _nm = new THREE.Matrix3();
const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();

/** 组合变换矩阵（位置 / 欧拉角 XYZ / 缩放） */
export function M(px = 0, py = 0, pz = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _e.set(rx, ry, rz, 'YXZ');
  _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(_p.set(px, py, pz), _q, _s.set(sx, sy, sz));
}

/**
 * 把若干基础几何体拼成一个带顶点色 / uv / aWind 的 BufferGeometry。
 * color 可以是 THREE.Color 或 (pos, normal, k) => Color；wind 可以是 [sway, flutter] 或 (pos, k) => [sway, flutter]。
 */
export class GeoBuilder {
  constructor() {
    this.p = [];
    this.n = [];
    this.c = [];
    this.uv = [];
    this.w = [];
    this.i = [];
    this.count = 0;
  }

  add(geo, o = {}) {
    const pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv;
    const m = o.m || null;
    const flip = m ? m.determinant() < 0 : false;
    if (m) _nm.getNormalMatrix(m);
    const base = this.count;
    for (let k = 0; k < pos.count; k++) {
      _v.fromBufferAttribute(pos, k);
      if (m) _v.applyMatrix4(m);
      if (nor) {
        _n.fromBufferAttribute(nor, k);
        if (m) _n.applyMatrix3(_nm).normalize();
      } else _n.set(0, 1, 0);
      if (o.normal) o.normal(_v, _n, k);
      this.p.push(_v.x, _v.y, _v.z);
      this.n.push(_n.x, _n.y, _n.z);
      const cc = typeof o.color === 'function' ? o.color(_v, _n, k) : o.color;
      if (cc) this.c.push(cc.r, cc.g, cc.b);
      else this.c.push(1, 1, 1);
      if (uv) this.uv.push(uv.getX(k), uv.getY(k));
      else this.uv.push(0, 0);
      if (typeof o.wind === 'function') {
        const ww = o.wind(_v, k);
        this.w.push(ww[0], ww[1]);
      } else if (o.wind) this.w.push(o.wind[0], o.wind[1]);
      else this.w.push(0, 0);
    }
    const idx = geo.index;
    const n = idx ? idx.count : pos.count;
    for (let k = 0; k < n; k += 3) {
      const a = base + (idx ? idx.getX(k) : k);
      const b = base + (idx ? idx.getX(k + 1) : k + 1);
      const c = base + (idx ? idx.getX(k + 2) : k + 2);
      if (flip) this.i.push(a, c, b);
      else this.i.push(a, b, c);
    }
    this.count += pos.count;
    if (o.dispose !== false) geo.dispose();
    return this;
  }

  /** 手工追加一个顶点，返回索引 */
  push(x, y, z, nx, ny, nz, c, u = 0, v = 0, w0 = 0, w1 = 0) {
    this.p.push(x, y, z);
    this.n.push(nx, ny, nz);
    this.c.push(c.r, c.g, c.b);
    this.uv.push(u, v);
    this.w.push(w0, w1);
    return this.count++;
  }

  tri(a, b, c) {
    this.i.push(a, b, c);
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aWind', new THREE.Float32BufferAttribute(this.w, 2));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

/** 顶点已焊接、可用噪声位移的球体（平滑法线） */
export function blobGeometry(detail, amp, seed, freq = 1.5) {
  let g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g, 1e-4);
  const p = g.attributes.position;
  for (let k = 0; k < p.count; k++) {
    _v.fromBufferAttribute(p, k);
    const nz = vnoise3(_v.x * freq + seed * 1.37, _v.y * freq + seed * 0.71, _v.z * freq - seed * 0.53, seed);
    _v.multiplyScalar(1 + (nz - 0.5) * 2 * amp);
    p.setXYZ(k, _v.x, _v.y, _v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** 统一的“风”uniform（所有植被材质共享） */
export function createWind() {
  return {
    uTime: { value: 0 },
    uWindDir: { value: new THREE.Vector2(0.958, 0.287) },
    uWindStrength: { value: 1 },
  };
}

const WIND_PARS = [
  '#include <common>',
  'attribute vec2 aWind;',
  'uniform float uTime;',
  'uniform vec2 uWindDir;',
  'uniform float uWindStrength;',
].join('\n');

const WIND_PROJECT = [
  'vec4 mvPosition = vec4( transformed, 1.0 );',
  '#ifdef USE_INSTANCING',
  '  mvPosition = instanceMatrix * mvPosition;',
  '#endif',
  '{',
  '  float wPh = dot( mvPosition.xz, vec2( 0.21, 0.17 ) );',
  '  float wGust = sin( uTime * 0.9 + wPh ) * 0.6 + sin( uTime * 2.1 + wPh * 1.7 ) * 0.3 + 0.35;',
  '  mvPosition.xz += uWindDir * ( aWind.x * wGust * uWindStrength );',
  '  mvPosition.y += sin( uTime * 4.3 + wPh * 3.1 + mvPosition.y ) * aWind.y * uWindStrength;',
  '}',
  'mvPosition = modelViewMatrix * mvPosition;',
  'gl_Position = projectionMatrix * mvPosition;',
].join('\n');

/** 给标准材质（及阴影深度材质）打补丁：按 aWind 属性在实例变换之后做世界空间风摆 */
export function applyWind(material, wind, key = '') {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = wind.uTime;
    shader.uniforms.uWindDir = wind.uWindDir;
    shader.uniforms.uWindStrength = wind.uWindStrength;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', WIND_PARS)
      .replace('#include <project_vertex>', WIND_PROJECT);
  };
  material.customProgramCacheKey = () => 'world-wind-' + key;
  return material;
}

/** 与 applyWind 配套的阴影深度材质（让树影跟着摇） */
export function makeWindDepthMaterial(wind, key = '') {
  return applyWind(new THREE.MeshDepthMaterial(), wind, 'depth-' + key);
}

const _im = new THREE.Matrix4(), _iq = new THREE.Quaternion(), _ie = new THREE.Euler();
const _ip = new THREE.Vector3(), _is = new THREE.Vector3();

/** 用一组 { x, y, z, ry, rx, rz, s | sx, sy, sz, color } 生成 InstancedMesh */
export function instanced(geo, mat, list, { cast = false, receive = true, depth = null } = {}) {
  const mesh = new THREE.InstancedMesh(geo, mat, list.length);
  list.forEach((it, i) => {
    _ie.set(it.rx || 0, it.ry || 0, it.rz || 0, 'YXZ');
    _iq.setFromEuler(_ie);
    _im.compose(_ip.set(it.x, it.y, it.z), _iq, _is.set(it.sx ?? it.s ?? 1, it.sy ?? it.s ?? 1, it.sz ?? it.s ?? 1));
    mesh.setMatrixAt(i, _im);
    if (it.color) mesh.setColorAt(i, it.color);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  if (depth) mesh.customDepthMaterial = depth;
  return mesh;
}

export function setShadow(obj, cast, receive) {
  obj.castShadow = !!cast;
  obj.receiveShadow = !!receive;
  return obj;
}
