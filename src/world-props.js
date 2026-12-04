// 地标与道具：灯塔、栈桥、风车、路灯、栅栏、长椅、沙滩伞、帆船、远岛，以及夜间灯光。
import * as THREE from 'three';
import { TAU, C, clamp, lerp, smoothstep, mulberry32, GeoBuilder, M, blobGeometry, vnoise2, vnoise3, instanced } from './world-util.js';
import { makeGlowTexture, makePathTexture } from './world-textures.js';
import { SEA_Y, waveHeight } from './world-terrain.js';
import { LAMP_OFFSET, FENCE_OFFSET, BENCH_OFFSET } from './world-sites.js';

const _c = new THREE.Color();
const flat = (geo) => {
  const n = geo.toNonIndexed();
  n.computeVertexNormals();
  geo.dispose();
  return n;
};
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, seg = 12, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);

// ---------------------------------------------------------------- 灯塔
function buildLighthouse() {
  const b = new GeoBuilder();
  const WHITE = C('#f4efe4'), RED = C('#c63a30'), STONE = C('#bdb5a6'), STONE_D = C('#9d9587');
  const DARK = C('#39404a'), ROOF = C('#b2382e'), WOOD = C('#6f4c34');
  // 基座（埋入地下 1.2 m）
  b.add(cyl(3.2, 3.6, 3.0, 24), {
    m: M(0, 0.3, 0),
    color: (v) => _c.copy(STONE).lerp(STONE_D, clamp(vnoise2(v.x * 1.3 + v.y * 2.1, v.z * 1.3, 5) * 0.7 + (1 - clamp(v.y / 1.8, 0, 1)) * 0.4, 0, 1)),
  });
  const Y0 = 1.8, H = 15, R0 = 2.45, R1 = 1.55, BANDS = 6;
  for (let i = 0; i < BANDS; i++) {
    const t0 = i / BANDS, t1 = (i + 1) / BANDS;
    b.add(cyl(lerp(R0, R1, t1), lerp(R0, R1, t0), H / BANDS, 28, true), { m: M(0, Y0 + (t0 + t1) * 0.5 * H, 0), color: i % 2 ? RED : WHITE });
  }
  b.add(box(1.15, 2.1, 0.3), { m: M(0, Y0 + 1.05, R0 - 0.02), color: WOOD });
  b.add(box(1.5, 0.25, 0.4), { m: M(0, Y0 + 2.2, R0 - 0.02), color: STONE_D });
  for (const [y, a] of [[Y0 + 5.2, 0.5], [Y0 + 9.4, -0.45], [Y0 + 12.2, 0.15]]) {
    const r = lerp(R0, R1, (y - Y0) / H);
    b.add(box(0.5, 0.8, 0.25), { m: M(Math.sin(a) * r, y, Math.cos(a) * r, 0, a, 0), color: DARK });
  }
  // 瞭望台
  const YG = Y0 + H;
  b.add(cyl(2.3, 2.05, 0.28, 28), { m: M(0, YG + 0.1, 0), color: DARK });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU;
    b.add(box(0.06, 0.95, 0.06), { m: M(Math.cos(a) * 2.2, YG + 0.7, Math.sin(a) * 2.2), color: DARK });
  }
  b.add(new THREE.TorusGeometry(2.2, 0.04, 6, 32), { m: M(0, YG + 1.18, 0, Math.PI / 2, 0, 0), color: DARK });
  // 灯室框架
  const YL = YG + 0.24;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + 0.39;
    b.add(box(0.07, 2.3, 0.07), { m: M(Math.cos(a) * 1.22, YL + 1.15, Math.sin(a) * 1.22), color: DARK });
  }
  b.add(cyl(1.32, 1.32, 0.12, 20), { m: M(0, YL + 2.34, 0), color: DARK });
  b.add(new THREE.ConeGeometry(1.6, 1.5, 20), { m: M(0, YL + 3.15, 0), color: ROOF });
  b.add(new THREE.SphereGeometry(0.2, 10, 8), { m: M(0, YL + 3.95, 0), color: DARK });
  return { geo: b.build(), glassY: YL + 1.15 };
}

// ---------------------------------------------------------------- 栈桥
function buildPier(sites, hf, rng) {
  const b = new GeoBuilder();
  const { pier } = sites;
  const L = pier.length, W = pier.width, Y = pier.y;
  const WOODS = [C('#a98458'), C('#b89366'), C('#96744c'), C('#a07c54')];
  const POST = C('#8a6c4c'), POST_D = C('#5a4632');
  const n = Math.floor(L / 0.34);
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * (L / n);
    const col = WOODS[Math.floor(rng() * WOODS.length)].clone().multiplyScalar(0.9 + rng() * 0.2);
    b.add(box(L / n - 0.035, 0.07, W + (rng() - 0.5) * 0.12), { m: M(x, Y - 0.035, (rng() - 0.5) * 0.06, 0, (rng() - 0.5) * 0.02, 0), color: col });
  }
  for (const z of [-1.05, 1.05]) b.add(box(L, 0.2, 0.16), { m: M(L / 2, Y - 0.17, z), color: WOODS[2] });
  const rows = Math.floor(L / 3.4);
  for (let i = 0; i <= rows; i++) {
    const x = 0.4 + (i / rows) * (L - 0.8);
    const x2 = 0.4 + ((i + 1) / rows) * (L - 0.8);
    const rail = x > L - 11.5;
    for (const z of [-1.32, 1.32]) {
      const wx = pier.x + pier.dx * x - pier.dz * z, wz = pier.z + pier.dz * x + pier.dx * z;
      const bed = hf.heightAt(wx, wz, true) - 0.7;
      const top = Y + (rail ? 0.95 : 0.22);
      const h = top - bed;
      b.add(cyl(0.12, 0.14, h, 8), { m: M(x, bed + h / 2, z), color: (v) => _c.copy(POST).lerp(POST_D, clamp((Y - 0.45 - v.y) / 1.4, 0, 1)) });
      if (rail && i < rows) {
        for (const ry of [0.9, 0.5]) b.add(box(x2 - x + 0.1, 0.07, 0.09), { m: M((x + x2) / 2, Y + ry, z), color: WOODS[1] });
      }
    }
  }
  // 斜坡：从沙滩到桥面
  const RAMP = 3.6;
  const hs = hf.heightAt(pier.x - pier.dx * RAMP, pier.z - pier.dz * RAMP) + 0.03;
  const ang = Math.atan2(Y - hs, RAMP);
  const rl = Math.hypot(RAMP, Y - hs);
  for (let i = 0; i < 9; i++) {
    const t = (i + 0.5) / 9;
    b.add(box(rl / 9 - 0.03, 0.07, W), { m: M(-RAMP + t * RAMP, hs + t * (Y - hs) - 0.035, 0, 0, 0, ang), color: WOODS[i % 4].clone().multiplyScalar(0.92 + rng() * 0.16) });
  }
  // 桥头的木箱与木桶
  b.add(box(0.7, 0.55, 0.7), { m: M(L - 2.2, Y + 0.275, -0.85, 0, 0.3, 0), color: C('#b08a5c') });
  b.add(box(0.5, 0.4, 0.5), { m: M(L - 2.15, Y + 0.75, -0.8, 0, -0.2, 0), color: C('#c09a68') });
  b.add(cyl(0.3, 0.26, 0.75, 12), { m: M(L - 1.2, Y + 0.375, -0.95), color: C('#8f6a44') });
  b.add(cyl(0.26, 0.23, 0.6, 12), { m: M(L - 3.1, Y + 0.3, -1.0), color: C('#9a7450') });
  return b.build();
}

// ---------------------------------------------------------------- 风车
function buildWindmill() {
  const b = new GeoBuilder();
  const STONE = C('#b9ad98'), STONE_D = C('#9a8f7c'), CREAM = C('#f1e7d0'), CREAM_D = C('#d9ccb0');
  const ROOF = C('#8f4a38'), WOOD = C('#6f4c34'), DARK = C('#4a5a6a');
  b.add(cyl(2.55, 2.8, 2.4, 20), { m: M(0, 0.4, 0), color: (v) => _c.copy(STONE).lerp(STONE_D, clamp(vnoise2(v.x * 1.2 + v.y, v.z * 1.2, 7) * 0.8, 0, 1)) });
  b.add(cyl(1.55, 2.4, 7.4, 20, true), {
    m: M(0, 5.3, 0),
    color: (v) => _c.copy(CREAM).lerp(CREAM_D, clamp(vnoise2(v.x * 0.9 + v.z * 0.9, v.y * 0.6, 9) * 0.5 + (1 - (v.y - 1.6) / 7.4) * 0.35, 0, 1)),
  });
  const rAt = (y) => lerp(2.4, 1.55, (y - 1.6) / 7.4);
  b.add(cyl(2.28, 2.33, 0.3, 20, true), { m: M(0, 2.9, 0), color: WOOD });
  b.add(box(1.1, 2.0, 0.3), { m: M(0, 2.6, rAt(2.6) - 0.05), color: WOOD });
  b.add(box(0.6, 0.8, 0.25), { m: M(0, 5.6, rAt(5.6) - 0.05), color: DARK });
  b.add(box(0.55, 0.7, 0.25), { m: M(-1.6, 4.4, rAt(4.4) - 0.4, 0, -0.75, 0), color: DARK });
  b.add(box(0.55, 0.7, 0.25), { m: M(1.6, 4.4, rAt(4.4) - 0.4, 0, 0.75, 0), color: DARK });
  b.add(flat(cyl(1.78, 1.78, 0.35, 8)), { m: M(0, 9.15, 0, 0, Math.PI / 8, 0), color: WOOD });
  b.add(flat(new THREE.ConeGeometry(1.98, 2.3, 8)), { m: M(0, 10.45, 0, 0, Math.PI / 8, 0), color: ROOF });
  b.add(cyl(0.16, 0.16, 1.4, 8), { m: M(0, 9.35, 1.5, Math.PI / 2, 0, 0), color: WOOD });
  return b.build();
}

function buildBlades() {
  const b = new GeoBuilder();
  const WOOD = C('#6f4c34'), CLOTH = C('#f3ead6');
  for (let i = 0; i < 4; i++) {
    const rot = M(0, 0, 0, 0, 0, (i / 4) * TAU);
    const add = (geo, m, color) => b.add(geo, { m: rot.clone().multiply(m), color });
    add(box(0.13, 5.9, 0.1), M(0, 3.05, 0), WOOD);
    add(box(1.2, 4.4, 0.03), M(0.68, 3.6, -0.02), CLOTH);
    for (let k = 0; k < 6; k++) add(box(1.26, 0.05, 0.06), M(0.66, 1.5 + k * 0.84, 0.02), WOOD);
    add(box(0.06, 4.5, 0.06), M(1.3, 3.6, 0.02), WOOD);
  }
  b.add(cyl(0.34, 0.34, 0.36, 12), { m: M(0, 0, 0.02, Math.PI / 2, 0, 0), color: WOOD });
  return b.build();
}

// ---------------------------------------------------------------- 路灯
function buildLampPost() {
  const b = new GeoBuilder();
  const METAL = C('#4a5a53'), METAL_L = C('#66776e');
  b.add(cyl(0.1, 0.14, 0.55, 10), { m: M(0, 0.2, 0), color: METAL });
  b.add(cyl(0.045, 0.06, 3.7, 8), { m: M(0, 2.3, 0), color: METAL });
  b.add(new THREE.TorusGeometry(0.42, 0.028, 6, 14, Math.PI), { m: M(0.42, 4.15, 0), color: METAL });
  b.add(new THREE.SphereGeometry(0.06, 8, 6), { m: M(0, 4.15, 0), color: METAL_L });
  b.add(cyl(0.02, 0.02, 0.22, 6), { m: M(0.84, 4.04, 0), color: METAL });
  b.add(new THREE.ConeGeometry(0.19, 0.14, 12), { m: M(0.84, 3.88, 0), color: METAL });
  b.add(cyl(0.085, 0.06, 0.05, 10), { m: M(0.84, 3.5, 0), color: METAL });
  const glass = new THREE.CylinderGeometry(0.125, 0.085, 0.26, 12);
  glass.translate(0.84, 3.66, 0);
  return { geo: b.build(), glass, lamp: new THREE.Vector3(0.84, 3.66, 0) };
}

// ---------------------------------------------------------------- 栅栏 / 长椅
function buildFences(sites, rng) {
  const b = new GeoBuilder();
  const WOOD = C('#b08d62'), WOOD_D = C('#8a6a48');
  for (const [s0, len, side] of sites.fences) {
    const n = Math.round(len / 2.2);
    let prev = null;
    for (let i = 0; i <= n; i++) {
      const p = sites.sidePoint(s0 + (i / n) * len, side, FENCE_OFFSET);
      const p0 = prev;
      b.add(box(0.11, 1.0, 0.11), { m: M(p.x, 0.42, p.z, 0, Math.atan2(p.tx, p.tz), 0), color: WOOD_D.clone().multiplyScalar(0.9 + rng() * 0.2) });
      if (p0) {
        const dx = p.x - p0.x, dz = p.z - p0.z;
        const l = Math.hypot(dx, dz);
        const ry = Math.atan2(dx, dz);
        for (const y of [0.38, 0.72]) b.add(box(0.045, 0.09, l + 0.1), { m: M((p.x + p0.x) / 2, y, (p.z + p0.z) / 2, 0, ry, 0), color: WOOD.clone().multiplyScalar(0.9 + rng() * 0.2) });
      }
      prev = p;
    }
  }
  return b.build();
}

function buildBenches(sites, rng) {
  const b = new GeoBuilder();
  const WOOD = C('#b88450'), METAL = C('#4a525a');
  for (const [s, side] of sites.benches) {
    const p = sites.sidePoint(s, side, BENCH_OFFSET);
    const ry = Math.atan2(-p.dx, -p.dz); // 椅面朝公路
    const base = M(p.x, 0, p.z, 0, ry, 0);
    const add = (geo, m, color) => b.add(geo, { m: base.clone().multiply(m), color });
    const w = 0.94 + rng() * 0.12;
    for (const z of [-0.13, 0.01, 0.15]) add(box(1.5, 0.035, 0.12), M(0, 0.46, z), WOOD.clone().multiplyScalar(w));
    add(box(1.5, 0.11, 0.03), M(0, 0.7, -0.26, -0.16), WOOD.clone().multiplyScalar(w));
    add(box(1.5, 0.11, 0.03), M(0, 0.87, -0.29, -0.16), WOOD.clone().multiplyScalar(w));
    for (const x of [-0.66, 0.66]) {
      add(box(0.05, 0.46, 0.05), M(x, 0.23, 0.15), METAL);
      add(box(0.05, 0.94, 0.05), M(x, 0.47, -0.25, -0.1), METAL);
      add(box(0.05, 0.05, 0.44), M(x, 0.42, -0.05), METAL);
      add(box(0.06, 0.04, 0.46), M(x, 0.66, -0.04), METAL);
    }
  }
  return b.build();
}

// ---------------------------------------------------------------- 沙滩伞
function buildUmbrellas(sites, rng) {
  const b = new GeoBuilder();
  const COLS = [C('#d8433a'), C('#2f7fd0'), C('#f2c230'), C('#2aa59a')];
  const WHITE = C('#f7f3ea'), POLE = C('#e9e4d8');
  const v = new THREE.Vector3(), nn = new THREE.Vector3();
  sites.umbrellas.forEach((u, ui) => {
    const base = M(u.x, u.y - 0.05, u.z, 0, u.rot, 0.1);
    const col = COLS[u.color];
    b.add(cyl(0.025, 0.025, 2.5, 6), { m: base.clone().multiply(M(0, 1.25, 0)), color: POLE });
    const rings = [[0, 2.5], [0.72, 2.36], [1.42, 2.06]];
    for (let g = 0; g < 8; g++) {
      const a0 = (g / 8) * TAU, a1 = ((g + 1) / 8) * TAU;
      const cc = g % 2 ? WHITE : col;
      const idx = [];
      for (let r = 0; r < rings.length; r++) {
        for (let e = 0; e < 2; e++) {
          const a = e ? a1 : a0;
          v.set(Math.cos(a) * rings[r][0], rings[r][1], Math.sin(a) * rings[r][0]).applyMatrix4(base);
          nn.set(Math.cos(a) * 0.32, 0.95, Math.sin(a) * 0.32).transformDirection(base);
          idx.push(b.push(v.x, v.y, v.z, nn.x, nn.y, nn.z, cc));
        }
      }
      for (let r = 0; r < rings.length - 1; r++) {
        const a = idx[r * 2], b2 = idx[r * 2 + 1], c = idx[r * 2 + 2], d = idx[r * 2 + 3];
        if (r === 0) b.tri(a, c, d);
        else {
          b.tri(a, b2, c);
          b.tri(b2, d, c);
        }
      }
    }
    b.add(new THREE.SphereGeometry(0.05, 8, 6), { m: base.clone().multiply(M(0, 2.53, 0)), color: POLE });
    // 沙滩巾
    const tm = M(u.x + Math.cos(u.rot) * 1.2, u.y + 0.03, u.z + Math.sin(u.rot) * 1.2, 0, u.rot + 0.4, 0);
    [-0.25, 0, 0.25].forEach((z, i) => b.add(box(1.7, 0.02, 0.25), { m: tm.clone().multiply(M(0, 0, z)), color: i % 2 ? WHITE : col }));
    // 沙滩球
    if (ui % 2 === 0) {
      const pal = [COLS[(u.color + 1) % 4], WHITE, COLS[(u.color + 2) % 4]];
      b.add(new THREE.SphereGeometry(0.2, 12, 8), {
        m: M(u.x + Math.cos(u.rot + 1.4) * 1.5, u.y + 0.22, u.z + Math.sin(u.rot + 1.4) * 1.5),
        color: (p) => pal[Math.floor(((Math.atan2(p.z, p.x) + Math.PI) / TAU) * 6) % 3],
      });
    }
  });
  return b.build();
}

// ---------------------------------------------------------------- 船
/** 船体放样：x 从船尾到船头；y = 0 为吃水线 */
function addHull(b, L, BEAM, DEPTH, FREE, stripe) {
  const HULL = C('#f6f2e8'), DECK = C('#c9a878');
  const NS = 12, NA = 8;
  const sec = (t) => {
    const w = (BEAM / 2) * (t < 0.4 ? lerp(0.74, 1, smoothstep(0, 0.4, t)) : Math.pow(Math.cos(((t - 0.4) / 0.6) * Math.PI * 0.5), 0.75));
    const d = DEPTH * (1 - 0.55 * Math.pow(t, 3));
    const y = FREE * (1 + 0.3 * Math.pow(2 * t - 1, 2)) + 0.1 * t * t * t;
    return { w, d, y };
  };
  const base = b.count;
  const W = 2 * NA + 1;
  for (let i = 0; i <= NS; i++) {
    const t = i / NS;
    const x = (t - 0.5) * L;
    const { w, d, y } = sec(t);
    for (let j = 0; j < W; j++) {
      const a = (j / NA - 1) * Math.PI * 0.5;
      const s = Math.sin(a), c = Math.cos(a);
      const pz = w * Math.sign(s) * Math.pow(Math.abs(s), 0.75);
      const py = y - d * Math.pow(c, 0.85);
      let nx = 0, ny = -c * w, nz = s * d;
      const nl = Math.hypot(ny, nz) || 1;
      ny /= nl;
      nz /= nl;
      if (t > 0.9) {
        nx = 0.5 * (t - 0.9) * 10;
        const l2 = Math.hypot(nx, ny, nz);
        nx /= l2;
        ny /= l2;
        nz /= l2;
      }
      b.push(x, py, pz, nx, ny, nz, py > y - 0.15 ? stripe : HULL, j / (W - 1), t, 0, 0);
    }
  }
  for (let i = 0; i < NS; i++) {
    for (let j = 0; j < W - 1; j++) {
      const a = base + i * W + j, b2 = a + 1, c = a + W, d2 = c + 1;
      b.tri(a, c, b2);
      b.tri(b2, c, d2);
    }
  }
  // 船尾板
  const s0 = sec(0);
  const cc = b.push(-L / 2, s0.y - s0.d * 0.4, 0, -1, 0, 0, HULL);
  for (let j = 0; j < W - 1; j++) b.tri(cc, base + j, base + j + 1);
  // 甲板
  const db = b.count;
  for (let i = 0; i <= NS; i++) {
    const t = i / NS;
    const x = (t - 0.5) * L;
    const { w, y } = sec(t);
    b.push(x, y, -w, 0, 1, 0, DECK, 0, t, 0, 0);
    b.push(x, y + 0.05, 0, 0, 1, 0, DECK, 0.5, t, 0, 0);
    b.push(x, y, w, 0, 1, 0, DECK, 1, t, 0, 0);
  }
  for (let i = 0; i < NS; i++) {
    for (let j = 0; j < 2; j++) {
      const a = db + i * 3 + j, b2 = a + 1, c = a + 3, d2 = c + 1;
      b.tri(a, b2, c);
      b.tri(b2, d2, c);
    }
  }
  return sec;
}

/** 一面带弧度的三角帆：A 顶，B 帆脚靠桅，C 帆脚外端 */
function addSail(b, A, B, Cc, colTop, belly) {
  const N = 5;
  const SAIL = C('#fbf6ea');
  const base = b.count;
  for (let j = 0; j <= N; j++) {
    const vv = j / N;
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const px = lerp(lerp(B.x, Cc.x, u), A.x, vv);
      const py = lerp(lerp(B.y, Cc.y, u), A.y, vv);
      const pz = belly * Math.sin(Math.PI * u) * (1 - vv * 0.7);
      b.push(px, py, pz, 0, 0, 1, vv > 0.76 ? colTop : SAIL, u, vv, 0, 0);
    }
  }
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const a = base + j * (N + 1) + i, b2 = a + 1, c = a + N + 1, d2 = c + 1;
      b.tri(a, b2, c);
      b.tri(b2, d2, c);
    }
  }
}

function buildBoat(stripe) {
  const b = new GeoBuilder();
  const L = 6.4;
  const sec = addHull(b, L, 2.1, 0.8, 0.55, stripe);
  const MAST = C('#8a6a48'), CABIN = C('#f6f2e8'), WIN = C('#51677a');
  const dy = sec(0.45).y;
  b.add(box(1.3, 0.42, 1.0), { m: M(-0.9, dy + 0.2, 0), color: CABIN });
  b.add(box(1.32, 0.15, 1.02), { m: M(-0.9, dy + 0.25, 0), color: WIN });
  const xm = 0.45, mh = 7.6;
  b.add(cyl(0.045, 0.06, mh, 8), { m: M(xm, dy + mh / 2, 0), color: MAST });
  b.add(cyl(0.035, 0.035, 2.9, 6), { m: M(xm - 1.45, dy + 0.95, 0, 0, 0, Math.PI / 2), color: MAST });
  addSail(b, { x: xm - 0.05, y: dy + mh - 0.15 }, { x: xm - 0.08, y: dy + 1.05 }, { x: xm - 2.85, y: dy + 1.1 }, stripe, 0.3);
  addSail(b, { x: xm + 0.12, y: dy + mh - 1.2 }, { x: xm + 0.3, y: dy + 0.8 }, { x: L / 2 - 0.2, y: sec(1).y + 0.15 }, stripe, -0.22);
  return b.build();
}

function buildRowboat() {
  const b = new GeoBuilder();
  const sec = addHull(b, 2.7, 1.1, 0.34, 0.3, C('#3f7fb8'));
  const WOOD = C('#a98458');
  for (const t of [0.3, 0.55]) b.add(box(0.2, 0.035, sec(t).w * 1.8), { m: M((t - 0.5) * 2.7, sec(t).y - 0.03, 0), color: WOOD });
  return b.build();
}

// ---------------------------------------------------------------- 远岛
function addSimplePalm(b, x, y, z, h, rng) {
  const TR = C('#8d7a66'), FA = C('#3f7f2c'), FB = C('#86b53c');
  const lean = 0.15 + rng() * 0.3, dir = rng() * TAU;
  const SEG = 4, SIDES = 5;
  let px = x, py = y - 1.5, pz = z;
  const base = b.count;
  const hl = h + 1.5;
  for (let i = 0; i <= SEG; i++) {
    const t = i / SEG;
    const ang = lean * (1 - t);
    const r = lerp(0.45, 0.25, t);
    for (let k = 0; k < SIDES; k++) {
      const a = (k / SIDES) * TAU;
      b.push(px + Math.cos(a) * r, py, pz + Math.sin(a) * r, Math.cos(a), 0, Math.sin(a), TR);
    }
    px += Math.cos(dir) * Math.sin(ang) * (hl / SEG);
    py += Math.cos(ang) * (hl / SEG);
    pz += Math.sin(dir) * Math.sin(ang) * (hl / SEG);
  }
  for (let i = 0; i < SEG; i++) {
    for (let k = 0; k < SIDES; k++) {
      const a = base + i * SIDES + k, b2 = base + i * SIDES + ((k + 1) % SIDES), c = a + SIDES, d = b2 + SIDES;
      b.tri(a, c, b2);
      b.tri(b2, c, d);
    }
  }
  for (let f = 0; f < 7; f++) {
    const a = (f / 7) * TAU + rng();
    const len = 4.5 + rng() * 1.5;
    const th0 = 0.7 - (f % 3) * 0.45;
    const dx = Math.cos(a), dz = Math.sin(a), sx = -dz, sz = dx;
    let qx = px, qy = py, qz = pz;
    let prev = -1;
    for (let j = 0; j <= 4; j++) {
      const s = j / 4;
      const th = th0 - 1.5 * s * s;
      const w = 0.9 * Math.sin(Math.PI * clamp(0.08 + 0.92 * s, 0, 1)) + 0.05;
      _c.copy(FA).lerp(FB, s);
      const vl = b.push(qx - sx * w, qy, qz - sz * w, 0, 1, 0, _c);
      const vr = b.push(qx + sx * w, qy, qz + sz * w, 0, 1, 0, _c);
      if (j > 0) {
        b.tri(prev, prev + 1, vl);
        b.tri(prev + 1, vr, vl);
      }
      prev = vl;
      qx += dx * Math.cos(th) * (len / 4);
      qy += Math.sin(th) * (len / 4);
      qz += dz * Math.cos(th) * (len / 4);
    }
  }
}

function buildIslets(rng) {
  const b = new GeoBuilder();
  const SAND = C('#f0dfb4'), GREEN = C('#5a9a3a'), GREEN_D = C('#3f7a30'), ROCK = C('#8d867a');
  const defs = [
    { a: 0.6, r: 520, sx: 46, sy: 13, sz: 34 },
    { a: 2.45, r: 720, sx: 60, sy: 17, sz: 42 },
    { a: -1.95, r: 880, sx: 70, sy: 20, sz: 50 },
    { a: -0.55, r: 1180, sx: 95, sy: 26, sz: 70 },
  ];
  const rings = [];
  for (const d of defs) {
    const cx = Math.cos(d.a) * d.r, cz = Math.sin(d.a) * d.r;
    const ry = rng() * TAU;
    const cy = SEA_Y - d.sy * 0.12;
    b.add(blobGeometry(2, 0.22, Math.floor(rng() * 999), 1.1), {
      m: M(cx, cy, cz, 0, ry, 0, d.sx, d.sy, d.sz),
      color: (v, n) => {
        const h = v.y - SEA_Y;
        const k = smoothstep(0.6, 2.6, h + (vnoise3(v.x * 0.08, v.y * 0.08, v.z * 0.08, 3) - 0.5) * 2.5);
        _c.copy(SAND).lerp(ROCK, smoothstep(0.75, 0.45, n.y) * 0.7).lerp(GREEN_D, k);
        return _c.lerp(GREEN, clamp(k * (0.5 + 0.5 * n.y), 0, 1));
      },
    });
    rings.push({ x: cx, z: cz, sx: d.sx, sz: d.sz, ry });
    const np = 2 + Math.floor(rng() * 3);
    for (let i = 0; i < np; i++) {
      const a = rng() * TAU, rr = 0.1 + rng() * 0.4;
      const lx = Math.cos(a) * rr, lz = Math.sin(a) * rr;
      const wx = cx + (lx * Math.cos(ry) + lz * Math.sin(ry)) * d.sx;
      const wz = cz + (-lx * Math.sin(ry) + lz * Math.cos(ry)) * d.sz;
      addSimplePalm(b, wx, cy + d.sy * Math.sqrt(1 - rr * rr) * 0.95, wz, 8 + rng() * 5, rng);
    }
  }
  return { geo: b.build(), rings };
}

// ---------------------------------------------------------------- 组装
const POOL_COLOR = new THREE.Color(1.0, 0.5, 0.18);
const LAMP_LIGHT = new THREE.Color('#ffb866');
const LAMP_CANDELA = 30;
const POOL_LIGHTS = 4;

export function createProps(ctx) {
  const { road, hf, sites, high } = ctx;
  const rng = mulberry32(777);
  const group = new THREE.Group();
  group.name = 'props';
  const clearance = {};
  const note = (type, d) => {
    if (clearance[type] === undefined || d < clearance[type]) clearance[type] = d;
  };
  const stdMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
  const dblMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, side: THREE.DoubleSide });
  const mesh = (geo, mat, name, cast = true, receive = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.castShadow = cast;
    m.receiveShadow = receive;
    return m;
  };

  // ---------- 灯塔 ----------
  const lh = sites.lighthouse;
  const lhData = buildLighthouse();
  const lhGroup = new THREE.Group();
  lhGroup.name = 'lighthouse';
  lhGroup.position.set(lh.x, lh.y, lh.z);
  lhGroup.rotation.y = Math.atan2(-lh.x, -lh.z); // 门朝向岛心
  lhGroup.add(mesh(lhData.geo, stdMat, 'lighthouse-tower'));
  const glassMat = new THREE.MeshStandardMaterial({ color: '#d6e8f0', roughness: 0.15, metalness: 0, emissive: new THREE.Color('#ffd9a0'), emissiveIntensity: 0 });
  const glass = mesh(new THREE.CylinderGeometry(1.16, 1.16, 2.3, 20, 1, true), glassMat, 'lighthouse-glass', false, false);
  glass.position.y = lhData.glassY;
  lhGroup.add(glass);
  const glowTex = makeGlowTexture();
  const beamGeo = new THREE.ConeGeometry(7.5, 115, 28, 1, true);
  beamGeo.translate(0, -57.5, 0);
  beamGeo.rotateZ(Math.PI / 2);
  const beamUniforms = { uColor: { value: new THREE.Color(1.0, 0.92, 0.74) }, uAlpha: { value: 0 } };
  const beamMat = new THREE.ShaderMaterial({
    uniforms: beamUniforms,
    vertexShader: [
      'varying vec2 vUv;',
      'varying vec3 vN;',
      'varying vec3 vV;',
      'void main() {',
      '  vUv = uv;',
      '  vec4 mv = modelViewMatrix * vec4( position, 1.0 );',
      '  vN = normalize( normalMatrix * normal );',
      '  vV = normalize( -mv.xyz );',
      '  gl_Position = projectionMatrix * mv;',
      '}',
    ].join('\n'),
    fragmentShader: [
      'uniform vec3 uColor;',
      'uniform float uAlpha;',
      'varying vec2 vUv;',
      'varying vec3 vN;',
      'varying vec3 vV;',
      'void main() {',
      '  float t = 1.0 - vUv.y;',
      '  float along = smoothstep( 0.0, 0.03, t ) * pow( 1.0 - t, 2.0 );',
      '  float edge = pow( abs( dot( normalize( vN ), normalize( vV ) ) ), 1.6 );',
      '  gl_FragColor = vec4( uColor * along * edge * uAlpha, 1.0 );',
      '  #include <tonemapping_fragment>',
      '  #include <colorspace_fragment>',
      '}',
    ].join('\n'),
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
  const beam = new THREE.Group();
  beam.name = 'lighthouse-beam';
  beam.position.y = lhData.glassY;
  const b1 = new THREE.Mesh(beamGeo, beamMat), b2 = new THREE.Mesh(beamGeo, beamMat);
  b2.rotation.y = Math.PI;
  beam.add(b1, b2);
  beam.rotation.z = 0.03;
  beam.visible = false;
  lhGroup.add(beam);
  const spriteMat = new THREE.SpriteMaterial({ map: glowTex, color: new THREE.Color('#ffd9a0'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false, opacity: 0 });
  const glow = new THREE.Sprite(spriteMat);
  glow.name = 'lighthouse-glow';
  glow.position.y = lhData.glassY;
  glow.scale.setScalar(12);
  glow.visible = false;
  lhGroup.add(glow);
  group.add(lhGroup);

  // ---------- 栈桥 + 小路 + 小划艇 ----------
  const { pier } = sites;
  const pierMesh = mesh(buildPier(sites, hf, rng), stdMat, 'pier');
  pierMesh.position.set(pier.x, 0, pier.z);
  pierMesh.rotation.y = Math.atan2(-pier.dz, pier.dx);
  group.add(pierMesh);
  {
    const { from, to } = sites.path;
    const NP = 28, PW = 1.9;
    const len = Math.hypot(to.x - from.x, to.z - from.z);
    const dx = (to.x - from.x) / len, dz = (to.z - from.z) / len;
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= NP; i++) {
      const t = i / NP;
      const cx = lerp(from.x, to.x, t), cz = lerp(from.z, to.z, t);
      for (const sd of [-1, 1]) {
        const x = cx - dz * sd * PW * 0.5, z = cz + dx * sd * PW * 0.5;
        pos.push(x, hf.heightAt(x, z) + 0.035, z);
        uv.push(sd * 0.5 + 0.5, (t * len) / 2.4);
      }
      if (i < NP) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = mesh(g, new THREE.MeshStandardMaterial({
      map: makePathTexture(ctx.maxAniso), roughness: 0.95, metalness: 0, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
    }), 'footpath', false, true);
    m.renderOrder = 2;
    group.add(m);
  }
  const rowboat = mesh(buildRowboat(), dblMat, 'rowboat', false, false);
  const rowAnchor = { x: pier.x + pier.dx * (pier.length * 0.55) - pier.dz * 3.0, z: pier.z + pier.dz * (pier.length * 0.55) + pier.dx * 3.0 };
  rowboat.rotation.y = Math.atan2(-pier.dz, pier.dx) + 0.25;
  group.add(rowboat);

  // ---------- 风车 ----------
  const wm = sites.windmill;
  const wmGroup = new THREE.Group();
  wmGroup.name = 'windmill';
  wmGroup.position.set(wm.x, wm.y - 0.15, wm.z);
  wmGroup.rotation.y = Math.atan2(0.62, 0.78); // 叶片朝向东南方的公路
  wmGroup.add(mesh(buildWindmill(), stdMat, 'windmill-tower'));
  const blades = mesh(buildBlades(), stdMat, 'windmill-blades');
  blades.position.set(0, 9.35, 2.25);
  wmGroup.add(blades);
  group.add(wmGroup);

  // ---------- 栅栏 / 长椅 / 沙滩伞 ----------
  group.add(mesh(buildFences(sites, rng), stdMat, 'fences'));
  note('fence', FENCE_OFFSET - 0.06);
  group.add(mesh(buildBenches(sites, rng), stdMat, 'benches'));
  note('bench', BENCH_OFFSET - 0.3);
  group.add(mesh(buildUmbrellas(sites, rng), dblMat, 'umbrellas'));

  // ---------- 路灯 ----------
  const lampData = buildLampPost();
  const lampList = [];
  for (const l of sites.lamps) {
    const p = sites.sidePoint(l.s, l.side, LAMP_OFFSET);
    lampList.push({ x: p.x, y: 0, z: p.z, ry: Math.atan2(p.dz, -p.dx), pool: true, d: LAMP_OFFSET });
    note('lamp', road.distanceTo(p.x, p.z));
  }
  // 桥头一盏
  {
    const e = pier.length - 0.9;
    lampList.push({ x: pier.x + pier.dx * e - pier.dz * 1.2, y: pier.y, z: pier.z + pier.dz * e + pier.dx * 1.2, ry: Math.atan2(pier.dx, pier.dz), pool: false, d: 1e9 });
  }
  const lampPosts = instanced(lampData.geo, stdMat, lampList, { cast: true });
  lampPosts.name = 'lamp-posts';
  group.add(lampPosts);
  const lampGlassMat = new THREE.MeshStandardMaterial({ color: '#fff1d2', roughness: 0.3, metalness: 0, emissive: new THREE.Color('#ffb45a'), emissiveIntensity: 0 });
  const lampGlass = instanced(lampData.glass, lampGlassMat, lampList, { cast: false, receive: false });
  lampGlass.name = 'lamp-glass';
  group.add(lampGlass);
  const poolGeo = new THREE.PlaneGeometry(1, 1);
  poolGeo.rotateX(-Math.PI / 2);
  const poolMat = new THREE.MeshBasicMaterial({
    map: glowTex, color: POOL_COLOR, transparent: true, opacity: 0, depthWrite: false, fog: false,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6,
  });
  const pools = instanced(poolGeo, poolMat, lampList.filter((l) => l.pool).map((l) => ({ x: l.x + Math.cos(l.ry) * 0.84, y: 0.06, z: l.z - Math.sin(l.ry) * 0.84, s: 10 })), { cast: false, receive: false });
  pools.name = 'lamp-pools';
  pools.renderOrder = 4;
  pools.visible = false;
  group.add(pools);
  const lampPoints = lampList.map((l) => ({ x: l.x + Math.cos(l.ry) * 0.84, y: l.y + 3.6, z: l.z - Math.sin(l.ry) * 0.84, used: false }));
  const pool = [];
  for (let i = 0; i < POOL_LIGHTS; i++) {
    const light = new THREE.PointLight(LAMP_LIGHT, 0, 17, 2);
    light.name = 'lamp-light-' + i;
    group.add(light);
    pool.push({ light, lamp: lampPoints[i % lampPoints.length] });
  }
  let lampOn = 0;
  let lastAssign = -1;

  // ---------- 帆船 ----------
  const boatDefs = [
    { th: 0.36, rho: 1.5, stripe: C('#d8433a') },
    { th: -2.2, rho: 1.75, stripe: C('#2f7fd0') },
    { th: 1.95, rho: 1.6, stripe: C('#f2c230') },
  ];
  const boats = boatDefs.map((d, i) => {
    const p = sites.polar(d.rho, d.th);
    const m = mesh(buildBoat(d.stripe), dblMat, 'sailboat-' + i, false, false);
    group.add(m);
    return { mesh: m, x: p.x, z: p.z, phase: i * 2.1, heading: d.th + Math.PI * 0.5 + 0.6 };
  });

  // ---------- 远岛 ----------
  const islets = buildIslets(rng);
  const isletMesh = mesh(islets.geo, dblMat, 'islets', false, false);
  group.add(isletMesh);
  {
    const pos = [], idx = [];
    for (const r of islets.rings) {
      const base = pos.length / 3, N = 40;
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * TAU;
        for (const k of [0.9, 1.1]) {
          const lx = Math.cos(a) * r.sx * k, lz = Math.sin(a) * r.sz * k;
          pos.push(r.x + lx * Math.cos(r.ry) + lz * Math.sin(r.ry), SEA_Y + 0.05, r.z - lx * Math.sin(r.ry) + lz * Math.cos(r.ry));
        }
        if (i < N) {
          const q = base + i * 2;
          idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    const m = mesh(g, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }), 'islet-foam', false, false);
    m.renderOrder = 1;
    group.add(m);
  }

  return {
    group,
    clearance,
    lampPoints,
    apply(s) {
      const lamp = s.lamp;
      lampOn = lamp;
      glassMat.emissiveIntensity = 0.1 + 5.5 * lamp;
      spriteMat.opacity = 0.85 * lamp;
      beamUniforms.uAlpha.value = 0.1 * lamp;
      beam.visible = lamp > 0.02;
      glow.visible = lamp > 0.02;
      lampGlassMat.emissiveIntensity = 4.4 * lamp;
      poolMat.opacity = 0.42 * lamp;
      pools.visible = lamp > 0.02;
    },
    update(dt, time, focus) {
      blades.rotation.z = -time * 0.55;
      beam.rotation.y = time * 0.45;
      // 船：随波起伏、绕锚点慢慢摆动
      for (const bt of boats) {
        const a = bt.heading + Math.sin(time * 0.07 + bt.phase) * 0.35;
        const x = bt.x + Math.cos(a) * 5, z = bt.z + Math.sin(a) * 5;
        const h = waveHeight(x, z, time);
        const sx = (waveHeight(x + 1.2, z, time) - waveHeight(x - 1.2, z, time)) / 2.4;
        const sz = (waveHeight(x, z + 1.2, time) - waveHeight(x, z - 1.2, time)) / 2.4;
        bt.mesh.position.set(x, SEA_Y + h - 0.06, z);
        bt.mesh.rotation.set(0, -a - Math.PI / 2, 0);
        bt.mesh.rotateZ(clamp(sx * Math.sin(a) - sz * Math.cos(a), -0.2, 0.2) * 1.6 + Math.sin(time * 0.8 + bt.phase) * 0.03);
        bt.mesh.rotateX(clamp(sx * Math.cos(a) + sz * Math.sin(a), -0.2, 0.2) * -1.2 + Math.sin(time * 0.63 + bt.phase * 2) * 0.025);
      }
      const rh = waveHeight(rowAnchor.x, rowAnchor.z, time);
      rowboat.position.set(rowAnchor.x, SEA_Y + rh - 0.02, rowAnchor.z);
      rowboat.rotation.z = Math.sin(time * 0.9) * 0.06;
      rowboat.rotation.x = Math.sin(time * 0.7 + 1) * 0.04;
      // 路灯点光源：只给离骑行位置最近的几盏分配真实光源，远处用贴地光斑
      if (focus && lampOn > 0.01) {
        if (time - lastAssign > 0.25 || time < lastAssign) {
          lastAssign = time;
          for (const pl of pool) {
            const dx = pl.lamp.x - focus.x, dz = pl.lamp.z - focus.z;
            if (dx * dx + dz * dz > 52 * 52) {
              let best = null, bd = Infinity;
              for (const lp of lampPoints) {
                if (pool.some((q) => q.lamp === lp)) continue;
                const d2 = (lp.x - focus.x) ** 2 + (lp.z - focus.z) ** 2;
                if (d2 < bd) {
                  bd = d2;
                  best = lp;
                }
              }
              if (best) pl.lamp = best;
            }
          }
        }
        for (const pl of pool) {
          const d = Math.hypot(pl.lamp.x - focus.x, pl.lamp.z - focus.z);
          pl.light.position.set(pl.lamp.x, pl.lamp.y, pl.lamp.z);
          pl.light.intensity = LAMP_CANDELA * lampOn * smoothstep(52, 38, d);
        }
      } else {
        for (const pl of pool) pl.light.intensity = 0;
      }
    },
  };
}
