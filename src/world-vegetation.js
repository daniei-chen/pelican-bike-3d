// 植被：椰子树、阔叶树、灌木、草丛、花、石头，以及远处树木的贴地软阴影。
import * as THREE from 'three';
import {
  TAU, C, clamp, lerp, smoothstep, mulberry32, angDiff, GeoBuilder, M, blobGeometry,
  applyWind, makeWindDepthMaterial, vnoise2, vnoise3, instanced,
} from './world-util.js';
import { makeGlowTexture } from './world-textures.js';
import { CAPE_THETA } from './world-road.js';

const _c = new THREE.Color();
const _d = new THREE.Vector3();

const TRUNK_A = C('#a08c78'), TRUNK_B = C('#75664f');
const FROND_A = C('#3a7a2a'), FROND_B = C('#8cba40'), RACHIS = C('#a3ad62');
const COCO_A = C('#6b5a34'), COCO_B = C('#8a8f3c');
const BARK_A = C('#8a6644'), BARK_B = C('#5f4630');
const GRASS_BASE = C('#3d7a2a'), GRASS_MID = C('#4f8f34'), GRASS_TIP = C('#7fb448');
const STEM = C('#4f8f34');
const ROCK_D = C('#6f6a62'), ROCK_L = C('#b0a898');
const TREE_PALS = [
  { d: C('#2f6b2c'), l: C('#72b03c') },
  { d: C('#3b7a28'), l: C('#92c244') },
  { d: C('#2a6242'), l: C('#5ea65a') },
];
const FLOWER_PALS = [
  { p: C('#ffffff'), c: C('#ffb62e') },
  { p: C('#ffd84a'), c: C('#c8761a') },
  { p: C('#ff6fa0'), c: C('#ffd24a') },
];

/** 椰子树：弯曲带环纹的树干 + 11 片下垂羽状叶 + 椰果。局部 +x 为倾斜方向。 */
function buildPalm(seed) {
  const rng = mulberry32(seed);
  const b = new GeoBuilder();
  const H = 7.4 + rng() * 2.6;
  const lean0 = 0.3 + rng() * 0.32;
  const SEG = 12, SIDES = 7;
  const W_TOP = 0.26;
  let x = 0, y = -0.4;
  const base = b.count;
  for (let i = 0; i <= SEG; i++) {
    const t = i / SEG;
    const ang = lean0 * Math.pow(1 - t, 1.25) + 0.03;
    const r = lerp(0.27, 0.145, t) * (1 + 0.4 * Math.exp(-t * 13)) * (1 + 0.045 * Math.sin(t * 62));
    const ux = Math.cos(ang), uy = -Math.sin(ang);
    for (let k = 0; k < SIDES; k++) {
      const a = (k / SIDES) * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      const nx = ux * ca, ny = uy * ca, nz = sa;
      const shade = 0.9 + 0.2 * vnoise2(t * 9, k * 1.7, seed);
      _c.copy(TRUNK_A).lerp(TRUNK_B, clamp(t * 0.6 + (i % 2) * 0.2, 0, 1)).multiplyScalar(shade);
      b.push(x + nx * r, y + ny * r, nz * r, nx, ny, nz, _c, k / SIDES, t * 4, W_TOP * t * t, 0);
    }
    x += Math.sin(ang) * (H / SEG);
    y += Math.cos(ang) * (H / SEG);
  }
  for (let i = 0; i < SEG; i++) {
    for (let k = 0; k < SIDES; k++) {
      const a = base + i * SIDES + k, b2 = base + i * SIDES + ((k + 1) % SIDES), c = a + SIDES, d = b2 + SIDES;
      b.tri(a, c, b2);
      b.tri(b2, c, d);
    }
  }
  const topX = x, topY = y;

  // 冠心
  b.add(blobGeometry(1, 0.1, seed, 2), {
    m: M(topX, topY, 0, 0, 0, 0, 0.36, 0.3, 0.36),
    color: (v, n) => _c.copy(FROND_A).lerp(COCO_B, clamp(n.y * 0.5 + 0.5, 0, 1)),
    wind: [W_TOP, 0],
  });

  // 羽状叶
  const NF = 11;
  for (let k = 0; k < NF; k++) {
    const f = k / (NF - 1);
    const phi = k * 2.39996 + rng() * 0.5;
    const th0 = lerp(1.15, -0.3, Math.pow(f, 0.8)) + (rng() - 0.5) * 0.25;
    const L = (3.3 + rng() * 1.1) * (0.75 + 0.25 * Math.sin(Math.PI * clamp(f + 0.2, 0, 1)));
    const droop = 1.0 + rng() * 0.6;
    const drx = Math.cos(phi), drz = Math.sin(phi);
    const sdx = -Math.sin(phi), sdz = Math.cos(phi);
    const tint = 0.86 + rng() * 0.26;
    const NSEG = 10;
    let px = topX, py = topY, pz = 0;
    let prevL = -1, prevR = -1;
    for (let j = 0; j <= NSEG; j++) {
      const s = j / NSEG;
      const th = th0 - droop * Math.pow(s, 1.6);
      const ct = Math.cos(th), st = Math.sin(th);
      const tx = drx * ct, ty = st, tz = drz * ct;
      const nux = -drx * st, nuy = ct, nuz = -drz * st;
      const sw = W_TOP + 0.55 * s * s, fl = 0.05 * s;
      const rw = lerp(0.05, 0.012, s);
      _c.copy(RACHIS).lerp(FROND_B, s).multiplyScalar(tint);
      const vl = b.push(px - sdx * rw, py, pz - sdz * rw, nux, nuy, nuz, _c, 0, s, sw, fl);
      const vr = b.push(px + sdx * rw, py, pz + sdz * rw, nux, nuy, nuz, _c, 1, s, sw, fl);
      if (j > 0) {
        b.tri(prevL, prevR, vl);
        b.tri(prevR, vr, vl);
      }
      prevL = vl;
      prevR = vr;
      if (j >= 1) {
        const shape = Math.pow(Math.sin(Math.PI * clamp(0.1 + 0.9 * s, 0, 1)), 0.6);
        const len = L * 0.22 * shape + 0.06;
        const hw = (0.17 * Math.sqrt(shape) + 0.04) * 0.5;
        for (let sg = -1; sg <= 1; sg += 2) {
          const dd = 0.42 + 0.3 * s;
          const cd = Math.cos(dd), sd = Math.sin(dd);
          const ss = Math.sin(0.5), cs = Math.cos(0.5);
          let lx = sdx * sg * cd * cs + tx * ss - nux * sd;
          let ly = ty * ss - nuy * sd;
          let lz = sdz * sg * cd * cs + tz * ss - nuz * sd;
          const ll = 1 / Math.hypot(lx, ly, lz);
          lx *= ll;
          ly *= ll;
          lz *= ll;
          // 法线 = 切线 × 小叶方向；不做翻转（双面材质会在背面自动翻转）
          let nx = ty * lz - tz * ly, ny = tz * lx - tx * lz, nz = tx * ly - ty * lx;
          const nl = 1 / Math.hypot(nx, ny, nz);
          nx *= nl;
          ny *= nl;
          nz *= nl;
          _c.copy(FROND_A).lerp(FROND_B, clamp(0.15 + s * 0.85, 0, 1)).multiplyScalar(tint);
          const w = sw + 0.1 * shape;
          const v0 = b.push(px - tx * hw, py - ty * hw, pz - tz * hw, nx, ny, nz, _c, 0, s, w, fl);
          const v1 = b.push(px + tx * hw, py + ty * hw, pz + tz * hw, nx, ny, nz, _c, 1, s, w, fl);
          _c.multiplyScalar(1.08);
          const mx = px + lx * len * 0.55, my = py + ly * len * 0.55 - 0.04 * len, mz = pz + lz * len * 0.55;
          const v2 = b.push(mx - tx * hw * 0.85, my - ty * hw * 0.85, mz - tz * hw * 0.85, nx, ny, nz, _c, 0, s, w + 0.02, fl);
          const v3 = b.push(mx + tx * hw * 0.85, my + ty * hw * 0.85, mz + tz * hw * 0.85, nx, ny, nz, _c, 1, s, w + 0.02, fl);
          _c.multiplyScalar(1.06);
          const v4 = b.push(px + lx * len, py + ly * len - 0.13 * len, pz + lz * len, nx, ny, nz, _c, 0.5, s, w + 0.05, fl * 1.5);
          b.tri(v0, v1, v2);
          b.tri(v1, v3, v2);
          b.tri(v2, v3, v4);
        }
      }
      const step = L / NSEG;
      px += tx * step;
      py += ty * step;
      pz += tz * step;
    }
  }

  // 椰果
  const nc = 3 + Math.floor(rng() * 3);
  for (let i = 0; i < nc; i++) {
    const a = rng() * TAU, r = 0.26 + rng() * 0.14;
    b.add(new THREE.SphereGeometry(0.15 + rng() * 0.04, 7, 5), {
      m: M(topX + Math.cos(a) * r, topY - 0.28 - rng() * 0.25, Math.sin(a) * r),
      color: COCO_A.clone().lerp(COCO_B, rng()),
      wind: [W_TOP, 0],
    });
  }
  return b.build();
}

/** 阔叶树：锥形树干 + 几根枝 + 多个噪声球团拼成的树冠（法线向树冠中心收拢，受光更柔和） */
function buildTree(seed, pal) {
  const rng = mulberry32(seed);
  const b = new GeoBuilder();
  const TH = 2.5 + rng() * 1.2;
  b.add(new THREE.CylinderGeometry(0.15, 0.3, TH + 0.9, 7, 2, true), {
    m: M(0, (TH + 0.9) / 2 - 0.6, 0, 0, rng() * 3, (rng() - 0.5) * 0.1),
    color: (v) => _c.copy(BARK_A).lerp(BARK_B, clamp(1 - v.y / (TH + 0.5), 0, 1) * 0.7),
    wind: (v) => [0.08 * Math.pow(clamp(v.y / (TH + 3), 0, 1), 2), 0],
  });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + rng() * 1.2;
    const bl = 1.3 + rng() * 0.6, tilt = 0.8;
    const dx = Math.sin(tilt) * Math.cos(a), dy = Math.cos(tilt), dz = Math.sin(tilt) * Math.sin(a);
    b.add(new THREE.CylinderGeometry(0.06, 0.11, bl, 5, 1, true), {
      m: M(dx * bl * 0.5, TH - 0.2 + dy * bl * 0.5, dz * bl * 0.5, 0, -a, -tilt),
      color: BARK_A,
      wind: [0.08, 0],
    });
  }
  const cy = TH + 1.25;
  const center = new THREE.Vector3(0, cy + 0.3, 0);
  const blobs = [{ x: 0, y: 0.2, z: 0, r: 1.75 + rng() * 0.3 }];
  const n = 6;
  for (let i = 0; i < n - 1; i++) {
    const a = (i / (n - 1)) * TAU + rng() * 0.9;
    const rr = 1.0 + rng() * 0.5;
    const y = i < 2 ? 1.3 + rng() * 0.5 : -0.1 + rng() * 0.7;
    blobs.push({ x: Math.cos(a) * rr, y, z: Math.sin(a) * rr, r: 1.05 + rng() * 0.45 });
  }
  // 外缘再点缀几团小叶簇，让轮廓更蓬松
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + rng() * 1.1;
    const rr = 1.75 + rng() * 0.45;
    blobs.push({ x: Math.cos(a) * rr, y: 0.1 + rng() * 1.5, z: Math.sin(a) * rr, r: 0.62 + rng() * 0.25 });
  }
  for (const bl of blobs) {
    const g = blobGeometry(bl.r >= 1.25 ? 2 : 1, bl.r < 0.9 ? 0.24 : 0.17, Math.floor(rng() * 999), bl.r < 0.9 ? 2.4 : 1.7);
    b.add(g, {
      m: M(bl.x, cy + bl.y, bl.z, 0, rng() * TAU, 0, bl.r, bl.r * 0.8, bl.r),
      color: (v, nn) => {
        const k = smoothstep(-0.55, 0.9, nn.y) * 0.85 + 0.15 * vnoise3(v.x * 0.9, v.y * 0.9, v.z * 0.9, seed);
        return _c.copy(pal.d).lerp(pal.l, clamp(k, 0, 1)).multiplyScalar(0.9 + 0.2 * vnoise3(v.x * 3.3, v.y * 3.3, v.z * 3.3, seed + 5));
      },
      normal: (v, nn) => {
        _d.set(v.x - center.x, v.y - center.y, v.z - center.z).normalize();
        nn.lerp(_d, 0.5).normalize();
      },
      wind: (v) => {
        const h = clamp((v.y - TH) / 4.5, 0, 1);
        return [0.08 + 0.16 * h, 0.025 * h];
      },
    });
  }
  return b.build();
}

function buildBush(seed, pal) {
  const rng = mulberry32(seed);
  const b = new GeoBuilder();
  const n = 5 + Math.floor(rng() * 2);
  const center = new THREE.Vector3(0, 0.3, 0);
  for (let i = 0; i < n; i++) {
    const a = (i / (n - 1)) * TAU + rng() * 0.8;
    const d = i === 0 ? 0 : 0.42 + rng() * 0.3;
    const r = i === 0 ? 0.6 + rng() * 0.12 : 0.34 + rng() * 0.2;
    const y = i === 0 ? 0.52 : 0.26 + rng() * 0.22;
    const g = blobGeometry(1, 0.24, Math.floor(rng() * 999), 2.4);
    b.add(g, {
      m: M(Math.cos(a) * d, y, Math.sin(a) * d, rng() * 0.6, rng() * TAU, rng() * 0.6, r, r * 0.8, r),
      color: (v, nn) => {
        const k = smoothstep(-0.4, 0.9, nn.y) * 0.75 + 0.25 * vnoise3(v.x * 3.2, v.y * 3.2, v.z * 3.2, seed);
        return _c.copy(pal.d).lerp(pal.l, clamp(k, 0, 1)).multiplyScalar(0.9 + 0.12 * vnoise3(v.x * 7, v.y * 7, v.z * 7, seed + 3));
      },
      normal: (v, nn) => {
        _d.set(v.x - center.x, v.y - center.y, v.z - center.z).normalize();
        nn.lerp(_d, 0.4).normalize();
      },
      wind: (v) => [0.05 * clamp(v.y, 0, 1), 0.01],
    });
  }
  return b.build();
}

/** 草丛：6 片单三角形叶片，向外微弯，法线朝上（与地面同亮），根部深、叶尖浅 */
function buildTuft(seed) {
  const rng = mulberry32(seed);
  const b = new GeoBuilder();
  const N = 6;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU + rng() * 0.9;
    const r = 0.02 + rng() * 0.1;
    const h = 0.17 + rng() * 0.15;
    const lean = 0.1 + rng() * 0.45;
    const w = 0.022 + rng() * 0.014;
    const dx = Math.cos(a), dz = Math.sin(a);
    const sx = -dz, sz = dx;
    const bx = dx * r, bz = dz * r;
    const nx = dx * 0.25, ny = 0.97, nz = dz * 0.25;
    const sh = 0.9 + rng() * 0.2;
    _c.copy(GRASS_BASE).multiplyScalar(sh);
    const v0 = b.push(bx - sx * w, 0, bz - sz * w, nx, ny, nz, _c, 0, 0, 0, 0);
    const v1 = b.push(bx + sx * w, 0, bz + sz * w, nx, ny, nz, _c, 1, 0, 0, 0);
    _c.copy(GRASS_TIP).multiplyScalar(sh);
    const v2 = b.push(bx + dx * lean * h, h, bz + dz * lean * h, nx, ny, nz, _c, 0.5, 1, 0.11, 0.02);
    b.tri(v0, v1, v2);
  }
  return b.build();
}

/** 小花：细茎 + 6 瓣 + 花心 */
function buildFlower(seed, pal) {
  const rng = mulberry32(seed);
  const b = new GeoBuilder();
  const h = 0.26 + rng() * 0.14;
  const R = 0.105;
  const v0 = b.push(-0.008, 0, 0, 0, 1, 0, STEM, 0, 0, 0, 0);
  const v1 = b.push(0.008, 0, 0, 0, 1, 0, STEM, 1, 0, 0, 0);
  const v2 = b.push(-0.006, h, 0, 0, 1, 0, STEM, 0, 1, 0.1, 0);
  const v3 = b.push(0.006, h, 0, 0, 1, 0, STEM, 1, 1, 0.1, 0);
  b.tri(v0, v1, v2);
  b.tri(v1, v3, v2);
  const sw = 0.1;
  const cc = b.push(0, h + 0.004, 0, 0, 1, 0, pal.c, 0.5, 0.5, sw, 0);
  for (let k = 0; k < 6; k++) {
    const a0 = (k / 6) * TAU, a1 = a0 + 0.78, am = a0 + 0.39;
    const p0 = b.push(Math.cos(a0) * R, h + 0.012, Math.sin(a0) * R, 0, 1, 0, pal.p, 0, 1, sw, 0);
    const p1 = b.push(Math.cos(a1) * R, h + 0.012, Math.sin(a1) * R, 0, 1, 0, pal.p, 1, 1, sw, 0);
    const pm = b.push(Math.cos(am) * R * 1.15, h + 0.016, Math.sin(am) * R * 1.15, 0, 1, 0, pal.p, 0.5, 1, sw, 0);
    b.tri(cc, p1, p0);
    b.tri(p0, p1, pm);
    const q0 = b.push(Math.cos(a0) * R * 0.34, h + 0.01, Math.sin(a0) * R * 0.34, 0, 1, 0, pal.c, 0, 0.5, sw, 0);
    const q1 = b.push(Math.cos(a1) * R * 0.34, h + 0.01, Math.sin(a1) * R * 0.34, 0, 1, 0, pal.c, 1, 0.5, sw, 0);
    b.tri(cc, q1, q0);
  }
  return b.build();
}

function buildRock(seed, detail) {
  const b = new GeoBuilder();
  b.add(blobGeometry(detail, 0.2, seed, 1.15), {
    m: M(0, 0.22, 0, 0, 0, 0, 1, 0.62, 0.85),
    color: (v, n) => {
      const k = clamp(n.y * 0.6 + 0.45, 0, 1);
      const mott = 0.88 + 0.24 * vnoise3(v.x * 3.1, v.y * 3.1, v.z * 3.1, seed);
      return _c.copy(ROCK_D).lerp(ROCK_L, k).multiplyScalar(mott);
    },
  });
  return b.build();
}

/** 双面 + 法线朝上的材质：撤销 three 对背面法线的翻转，让草叶和地面同亮 */
function fixUpNormals(material) {
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    if (prev) prev(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\n\tnormal *= faceDirection;\n#endif'
    );
  };
  const prevKey = material.customProgramCacheKey;
  material.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '-upn';
  return material;
}

export function createVegetation(ctx) {
  const { road, hf, sites, wind, rng, high } = ctx;
  const group = new THREE.Group();
  group.name = 'vegetation';
  const clearance = {};
  const note = (type, d) => {
    if (clearance[type] === undefined || d < clearance[type]) clearance[type] = d;
  };
  const placed = [];
  const crowd = (x, z, r) => {
    for (const p of placed) {
      const dx = p.x - x, dz = p.z - z, rr = p.r + r;
      if (dx * dx + dz * dz < rr * rr) return true;
    }
    return false;
  };
  const { polar } = sites;
  const o = { pos: new THREE.Vector3(), tangent: new THREE.Vector3(), right: new THREE.Vector3(), curvature: 0 };
  const decals = []; // 贴地软阴影 { x, z, r, k }
  let triangles = 0;

  // ---------- 椰子树：沿沙滩一圈，东岸最密 ----------
  const N_PALM = high ? 34 : 22;
  const palms = [[], [], []];
  const palmDensity = (th) =>
    0.3 + 0.7 * Math.exp(-Math.pow(angDiff(th, 0.5) / 1.0, 2)) + 0.25 * Math.exp(-Math.pow(angDiff(th, Math.PI * 0.75) / 0.6, 2));
  for (let tries = 0, n = 0; n < N_PALM && tries < 8000; tries++) {
    const th = rng() * TAU;
    if (rng() > palmDensity(th)) continue;
    const p = polar(0.795 + rng() * 0.12, th);
    const d = road.distanceTo(p.x, p.z);
    if (d < 6.0 || sites.isReserved(p.x, p.z, 1.5) || crowd(p.x, p.z, 3.0)) continue;
    const y = hf.heightAt(p.x, p.z);
    const out = Math.atan2(p.z, p.x);
    const s = 0.85 + rng() * 0.35;
    palms[n % 3].push({ x: p.x, y: y - 0.05, z: p.z, ry: -out + (rng() - 0.5) * 1.1, s, color: new THREE.Color().setScalar(0.92 + rng() * 0.16) });
    placed.push({ x: p.x, z: p.z, r: 2.2 });
    decals.push({ x: p.x + Math.cos(out) * 1.2 * s, z: p.z + Math.sin(out) * 1.2 * s, r: 2.3 * s, k: 0.8 });
    note('palm', d);
    n++;
  }

  // ---------- 阔叶树：西侧小树林最密，内陆与外侧零星分布 ----------
  const N_TREE = high ? 26 : 18;
  const trees = [[], [], []];
  const inGrove = (th) => Math.abs(angDiff(th, Math.PI * 1.02)) < 0.75;
  const inMeadow = (th) => Math.abs(angDiff(th, Math.PI * 0.5)) < 0.75;
  for (let tries = 0, n = 0; n < N_TREE && tries < 12000; tries++) {
    const th = rng() * TAU;
    const grove = inGrove(th);
    if (!grove && inMeadow(th) && rng() < 0.92) continue;
    if (!grove && rng() < 0.45) continue;
    const side = rng();
    const rho = side < 0.45 ? 0.3 + rng() * 0.33 : side < 0.8 ? 0.775 + rng() * 0.06 : 0.55 + rng() * 0.1;
    const p = polar(rho, th);
    const d = road.distanceTo(p.x, p.z);
    if (d < 6.5 || sites.isReserved(p.x, p.z, 2.5) || crowd(p.x, p.z, 3.4)) continue;
    const s = 0.8 + rng() * 0.5;
    trees[n % 3].push({ x: p.x, y: hf.heightAt(p.x, p.z) - 0.1, z: p.z, ry: rng() * TAU, s, color: new THREE.Color().setScalar(0.9 + rng() * 0.2) });
    placed.push({ x: p.x, z: p.z, r: 3.0 });
    decals.push({ x: p.x, z: p.z, r: 3.3 * s, k: 1 });
    note('tree', d);
    n++;
  }

  // ---------- 灌木：路边与林下 ----------
  const N_BUSH = high ? 38 : 22;
  const bushes = [[], []];
  for (let tries = 0, n = 0; n < N_BUSH && tries < 8000; tries++) {
    let x, z;
    if (rng() < 0.6) {
      road.sample(rng() * road.length, o);
      const side = (rng() < 0.5 ? -1 : 1) * (3.6 + rng() * 5);
      x = o.pos.x + o.right.x * side;
      z = o.pos.z + o.right.z * side;
    } else {
      const p = polar(0.3 + rng() * 0.5, rng() * TAU);
      x = p.x;
      z = p.z;
    }
    const s = 0.7 + rng() * 0.7;
    const d = road.distanceTo(x, z);
    if (d < 3.0 + 1.35 * s || sites.isReserved(x, z, 1) || crowd(x, z, 1.5)) continue;
    const y = hf.heightAt(x, z);
    if (y < 0.01 || hf.rhoAt(x, z) > 0.862) continue;
    bushes[n % 2].push({ x, y: y - 0.05, z, ry: rng() * TAU, s, color: new THREE.Color().setScalar(0.9 + rng() * 0.2) });
    placed.push({ x, z, r: 1.3 });
    decals.push({ x, z, r: 1.5 * s, k: 0.75 });
    note('bush', d);
    n++;
  }

  // ---------- 石头：海角礁石、沙滩、内陆 ----------
  const rocksBig = [], rocksSmall = [];
  const spots = [];
  for (let i = 0; i < 13; i++) {
    const p = polar(0.9 + rng() * 0.12, CAPE_THETA + (rng() - 0.5) * 1.0);
    spots.push({ x: p.x, z: p.z, s: 0.6 + rng() * 1.3 });
  }
  for (let i = 0; i < 14; i++) {
    const p = polar(0.9 + rng() * 0.08, rng() * TAU);
    spots.push({ x: p.x, z: p.z, s: 0.4 + rng() * 0.8 });
  }
  for (let i = 0; i < 14; i++) {
    const p = polar(0.25 + rng() * 0.55, rng() * TAU);
    spots.push({ x: p.x, z: p.z, s: 0.4 + rng() * 0.9 });
  }
  for (const sp of spots) {
    const d = road.distanceTo(sp.x, sp.z);
    if (d < 3.0 + sp.s * 1.1 || sites.isReserved(sp.x, sp.z, 0.5) || crowd(sp.x, sp.z, sp.s * 1.2)) continue;
    const y = hf.heightAt(sp.x, sp.z);
    const it = { x: sp.x, y: y - 0.08 * sp.s, z: sp.z, ry: rng() * TAU, sx: sp.s * (0.85 + rng() * 0.3), sy: sp.s * (0.8 + rng() * 0.5), sz: sp.s * (0.85 + rng() * 0.3) };
    (sp.s > 0.85 ? rocksBig : rocksSmall).push(it);
    placed.push({ x: sp.x, z: sp.z, r: sp.s });
    note('rock', d);
  }

  // ---------- 草丛：路肩两侧最密 ----------
  const N_GRASS = high ? 8000 : 3000;
  const tufts = [];
  for (let tries = 0; tries < N_GRASS * 16 && tufts.length < N_GRASS; tries++) {
    const a = rng() * TAU, r = Math.sqrt(rng()) * 118;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (hf.rhoAt(x, z) > 0.866) continue;
    const d = road.distanceTo(x, z);
    if (d < 2.45) continue;
    if (rng() > (d < 10 ? 1.0 : d < 22 ? 0.45 : 0.18)) continue;
    if (sites.isReserved(x, z, -1.2)) continue;
    const y = hf.heightAt(x, z);
    const v = rng();
    const color = new THREE.Color(0.86 + v * 0.3, 0.92 + rng() * 0.16, 0.82 + rng() * 0.2);
    tufts.push({ x, y: y - 0.015, z, ry: rng() * TAU, s: 0.7 + rng() * 0.65, color });
    note('grass', d);
  }

  // ---------- 花：草甸成片 + 路边零星 ----------
  const N_PATCH = 16;
  const PER = high ? 42 : 20;
  const flowers = [[], [], []];
  const flowerPatches = [];
  for (let i = 0; i < N_PATCH; i++) {
    let cx, cz;
    if (i < 9) {
      const p = polar(0.42 + rng() * 0.36, Math.PI * 0.5 + (rng() - 0.5) * 1.3);
      cx = p.x;
      cz = p.z;
    } else {
      road.sample(rng() * road.length, o);
      const side = (rng() < 0.5 ? -1 : 1) * (3.4 + rng() * 4);
      cx = o.pos.x + o.right.x * side;
      cz = o.pos.z + o.right.z * side;
    }
    const pr = 2.5 + rng() * 3;
    flowerPatches.push({ x: cx, z: cz, r: pr });
    for (let k = 0; k < PER; k++) {
      const a = rng() * TAU, r = Math.sqrt(rng()) * pr;
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      const d = road.distanceTo(x, z);
      if (d < 2.45 || hf.rhoAt(x, z) > 0.864 || sites.isReserved(x, z, -1.2)) continue;
      const y = hf.heightAt(x, z);
      if (y < 0.01) continue;
      flowers[i % 3].push({ x, y, z, ry: rng() * TAU, s: 0.8 + rng() * 0.6 });
      note('flower', d);
    }
  }

  // ---------- 网格 ----------
  const palmMat = applyWind(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, side: THREE.DoubleSide }), wind, 'palm');
  const treeMat = applyWind(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 }), wind, 'tree');
  const grassMat = fixUpNormals(applyWind(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, side: THREE.DoubleSide }), wind, 'grass'));
  const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
  const depthPalm = makeWindDepthMaterial(wind, 'palm');
  depthPalm.side = THREE.DoubleSide;
  const depthTree = makeWindDepthMaterial(wind, 'tree');

  const addMesh = (mesh, name) => {
    mesh.name = name;
    group.add(mesh);
    triangles += (mesh.geometry.index ? mesh.geometry.index.count : mesh.geometry.attributes.position.count) / 3 * mesh.count;
  };
  palms.forEach((list, i) => list.length && addMesh(instanced(buildPalm(101 + i * 37), palmMat, list, { cast: true, depth: depthPalm }), 'palms-' + i));
  trees.forEach((list, i) => list.length && addMesh(instanced(buildTree(211 + i * 53, TREE_PALS[i]), treeMat, list, { cast: true, depth: depthTree }), 'trees-' + i));
  bushes.forEach((list, i) => list.length && addMesh(instanced(buildBush(307 + i * 41, TREE_PALS[i === 0 ? 0 : 2]), treeMat, list, { cast: true, depth: depthTree }), 'bushes-' + i));
  addMesh(instanced(buildRock(401, 2), rockMat, rocksBig, { cast: true }), 'rocks-big');
  addMesh(instanced(buildRock(409, 1), rockMat, rocksSmall, { cast: true }), 'rocks-small');
  addMesh(instanced(buildTuft(503), grassMat, tufts, { cast: false }), 'grass');
  flowers.forEach((list, i) => list.length && addMesh(instanced(buildFlower(601 + i * 7, FLOWER_PALS[i]), grassMat, list, { cast: false }), 'flowers-' + i));

  // ---------- 贴地软阴影：远处没有真实阴影的树仍然“落地” ----------
  const G = 3; // 每块 3×3 格，贴合地形
  const dp = [], duv = [], dk = [], di = [];
  decals.forEach((dc, n) => {
    const base = n * (G + 1) * (G + 1);
    for (let j = 0; j <= G; j++) {
      for (let i = 0; i <= G; i++) {
        const u = i / G, v = j / G;
        const x = dc.x + (u - 0.5) * 2 * dc.r, z = dc.z + (v - 0.5) * 2 * dc.r;
        dp.push(x, hf.heightAt(x, z) + 0.05, z);
        duv.push(u, v);
        dk.push(dc.k);
      }
    }
    for (let j = 0; j < G; j++) {
      for (let i = 0; i < G; i++) {
        const a = base + j * (G + 1) + i, b = a + 1, c = a + G + 1, d = c + 1;
        di.push(a, c, b, b, c, d);
      }
    }
  });
  const dGeo = new THREE.BufferGeometry();
  dGeo.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3));
  dGeo.setAttribute('uv', new THREE.Float32BufferAttribute(duv, 2));
  dGeo.setAttribute('aK', new THREE.Float32BufferAttribute(dk, 1));
  dGeo.setIndex(di);
  dGeo.computeBoundingSphere();
  const glowTex = makeGlowTexture();
  const blobUniforms = { uTex: { value: glowTex }, uOpacity: { value: 0.4 }, uFocus: { value: new THREE.Vector3() }, uFade: { value: new THREE.Vector2(26, 48) } };
  const blobMat = new THREE.ShaderMaterial({
    uniforms: blobUniforms,
    vertexShader: [
      'attribute float aK;',
      'uniform vec3 uFocus;',
      'uniform vec2 uFade;',
      'varying vec2 vUv;',
      'varying float vA;',
      'void main() {',
      '  vUv = uv;',
      '  vec4 wp = modelMatrix * vec4( position, 1.0 );',
      '  vA = aK * smoothstep( uFade.x, uFade.y, distance( wp.xz, uFocus.xz ) );',
      '  gl_Position = projectionMatrix * viewMatrix * wp;',
      '}',
    ].join('\n'),
    fragmentShader: [
      'uniform sampler2D uTex;',
      'uniform float uOpacity;',
      'varying vec2 vUv;',
      'varying float vA;',
      'void main() {',
      '  float a = texture2D( uTex, vUv ).a * vA * uOpacity;',
      '  gl_FragColor = vec4( 0.0, 0.0, 0.0, a );',
      '}',
    ].join('\n'),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
    fog: false,
  });
  const blobs = new THREE.Mesh(dGeo, blobMat);
  blobs.name = 'blob-shadows';
  blobs.renderOrder = 3;
  group.add(blobs);

  return {
    group,
    clearance,
    flowerPatches,
    triangles,
    counts: { palms: palms.reduce((a, l) => a + l.length, 0), trees: trees.reduce((a, l) => a + l.length, 0), bushes: bushes.reduce((a, l) => a + l.length, 0), rocks: rocksBig.length + rocksSmall.length, grass: tufts.length, flowers: flowers.reduce((a, l) => a + l.length, 0) },
    apply(s) {
      blobUniforms.uOpacity.value = 0.2 + 0.24 * (1 - s.night);
    },
    update(dt, time, focus) {
      if (focus) blobUniforms.uFocus.value.copy(focus);
    },
    /** 阴影贴花的淡出范围（米）：与实时阴影视锥的半宽同步，避免视锥边缘出现无阴影的"空洞" */
    setShadowFade(near, far) {
      blobUniforms.uFade.value.set(near, far);
    },
  };
}
