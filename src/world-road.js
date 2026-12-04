// 环岛公路：极坐标平滑闭合曲线 → 等弧长查找表 → sample()；以及路面 / 路肩网格。
import * as THREE from 'three';
import { TAU, angDiff } from './world-util.js';
import { makeRoadTexture, makeShoulderTexture } from './world-textures.js';

export const ROAD_Y = 0.02;
export const ROAD_WIDTH = 4.0;
export const TARGET_LENGTH = 430;
export const CAPE_THETA = -Math.PI / 2; // 灯塔海角方位（正北，-z）
const N = 1024; // 查找表采样数（2 的幂）
const COARSE = 4; // 距离查询用的粗采样步长

function baseRadius(th) {
  return 1 + 0.085 * Math.cos(2 * th - 0.6) + 0.05 * Math.cos(3 * th + 1.1) + 0.028 * Math.cos(5 * th + 2.4);
}
function capeBump(th, amp, width) {
  const d = angDiff(th, CAPE_THETA);
  return amp * Math.exp(-(d * d) / (width * width));
}
/** 海岸线半径（未缩放） */
export function shoreRadiusRaw(th) {
  return 100 * (baseRadius(th) + capeBump(th, 0.2, 0.34));
}
/** 公路中心线半径（未缩放） */
export function roadRadiusRaw(th) {
  return 100 * (0.7 * baseRadius(th) + capeBump(th, 0.15, 0.52) + 0.024 * Math.cos(4 * th + 0.7) - 0.016 * Math.cos(7 * th + 1.9));
}

export function createRoad() {
  // 1) 稠密采样并累计弧长
  const M = 16384;
  const X = new Float64Array(M + 1), Z = new Float64Array(M + 1), cum = new Float64Array(M + 1);
  for (let i = 0; i <= M; i++) {
    const th = (-TAU * i) / M; // 行驶方向：theta 递减（俯视逆时针），海在骑行者的右手边
    const r = roadRadiusRaw(th);
    X[i] = r * Math.cos(th);
    Z[i] = r * Math.sin(th);
    if (i) cum[i] = cum[i - 1] + Math.hypot(X[i] - X[i - 1], Z[i] - Z[i - 1]);
  }
  const rawLength = cum[M];
  const scale = TARGET_LENGTH / rawLength; // 整岛缩放，使环线长度恰为 TARGET_LENGTH
  const length = TARGET_LENGTH;

  // 2) 等弧长重采样
  const px = new Float32Array(N), pz = new Float32Array(N);
  const tx = new Float32Array(N), tz = new Float32Array(N), k = new Float32Array(N);
  let j = 0;
  for (let i = 0; i < N; i++) {
    const target = (i / N) * rawLength;
    while (j < M - 1 && cum[j + 1] < target) j++;
    const f = (target - cum[j]) / (cum[j + 1] - cum[j] || 1);
    px[i] = (X[j] + (X[j + 1] - X[j]) * f) * scale;
    pz[i] = (Z[j] + (Z[j + 1] - Z[j]) * f) * scale;
  }
  const ds = length / N;
  for (let i = 0; i < N; i++) {
    const a = (i + N - 1) % N, b = (i + 1) % N;
    const dx = px[b] - px[a], dz = pz[b] - pz[a];
    const l = Math.hypot(dx, dz);
    tx[i] = dx / l;
    tz[i] = dz / l;
  }
  for (let i = 0; i < N; i++) {
    const a = (i + N - 1) % N, b = (i + 1) % N;
    // right = (-tz, 0, tx)；曲率 = dT/ds · right（+ 表示右转）
    k[i] = ((tx[b] - tx[a]) * -tz[i] + (tz[b] - tz[a]) * tx[i]) / (2 * ds);
  }
  for (let pass = 0; pass < 2; pass++) {
    const src = Float32Array.from(k);
    for (let i = 0; i < N; i++) k[i] = (src[(i + N - 1) % N] + 2 * src[i] + src[(i + 1) % N]) / 4;
  }
  let maxK = 0;
  for (let i = 0; i < N; i++) maxK = Math.max(maxK, Math.abs(k[i]));

  // 3) 粗采样（点到线段距离）
  const K = N / COARSE;
  const cx = new Float32Array(K), cz = new Float32Array(K);
  for (let i = 0; i < K; i++) {
    cx[i] = px[i * COARSE];
    cz[i] = pz[i * COARSE];
  }
  const state = { s: 0 };

  const road = {
    length,
    width: ROAD_WIDTH,
    scale,
    minRadius: 1 / maxK,
    /** s（米，自动回绕）→ out.pos / out.tangent / out.right / out.curvature；不分配内存 */
    sample(s, out) {
      let t = s / length;
      t -= Math.floor(t);
      const f = t * N;
      let i = f | 0;
      if (i >= N) i = N - 1;
      const a = f - i;
      const i1 = (i + 1) & (N - 1);
      out.pos.set(px[i] + (px[i1] - px[i]) * a, ROAD_Y, pz[i] + (pz[i1] - pz[i]) * a);
      const ux = tx[i] + (tx[i1] - tx[i]) * a, uz = tz[i] + (tz[i1] - tz[i]) * a;
      const l = 1 / Math.sqrt(ux * ux + uz * uz);
      out.tangent.set(ux * l, 0, uz * l);
      out.right.set(-uz * l, 0, ux * l);
      out.curvature = k[i] + (k[i1] - k[i]) * a;
      return out;
    },
    /** 点到中心线的最近距离（米）；最近点的弧长写入 road.lastS */
    distanceTo(x, z) {
      let best = Infinity, bestI = 0, bestT = 0;
      for (let i = 0; i < K; i++) {
        const i1 = (i + 1) % K;
        const ax = cx[i], az = cz[i];
        const bx = cx[i1] - ax, bz = cz[i1] - az;
        let t = ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz);
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const dx = x - (ax + bx * t), dz = z - (az + bz * t);
        const d2 = dx * dx + dz * dz;
        if (d2 < best) {
          best = d2;
          bestI = i;
          bestT = t;
        }
      }
      road.lastS = (bestI + bestT) * COARSE * ds;
      return Math.sqrt(best);
    },
    lastS: 0,
    /** 海岸线半径（米） */
    shoreRadius(th) {
      return shoreRadiusRaw(th) * scale;
    },
    /** 中心线半径（米） */
    roadRadius(th) {
      return roadRadiusRaw(th) * scale;
    },
  };
  return road;
}

const _o = { pos: new THREE.Vector3(), tangent: new THREE.Vector3(), right: new THREE.Vector3(), curvature: 0 };

/** 路面（沥青）+ 路肩（砂砾）两条带状网格 */
export function buildRoadMeshes(road, maxAniso) {
  const group = new THREE.Group();
  group.name = 'road';
  const M = 512;
  const tile = road.length / Math.round(road.length / 8); // 贴图沿路周期，整圈无缝

  // 沥青
  {
    const pos = new Float32Array((M + 1) * 2 * 3), uv = new Float32Array((M + 1) * 2 * 2);
    const nor = new Float32Array((M + 1) * 2 * 3);
    const idx = [];
    const hw = road.width / 2;
    for (let i = 0; i <= M; i++) {
      road.sample((i / M) * road.length, _o);
      const o = i * 6;
      pos[o] = _o.pos.x - _o.right.x * hw;
      pos[o + 1] = ROAD_Y;
      pos[o + 2] = _o.pos.z - _o.right.z * hw;
      pos[o + 3] = _o.pos.x + _o.right.x * hw;
      pos[o + 4] = ROAD_Y;
      pos[o + 5] = _o.pos.z + _o.right.z * hw;
      nor[o + 1] = nor[o + 4] = 1;
      const u = i * 4;
      uv[u] = 0;
      uv[u + 1] = (i / M) * road.length / tile;
      uv[u + 2] = 1;
      uv[u + 3] = uv[u + 1];
      if (i < M) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    const mat = new THREE.MeshStandardMaterial({
      map: makeRoadTexture(maxAniso),
      roughness: 0.86,
      metalness: 0,
      transparent: true,
      depthWrite: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    });
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = 'road-asphalt';
    mesh.receiveShadow = true;
    mesh.renderOrder = 2;
    group.add(mesh);
  }

  // 路肩：中间 4 m 在沥青下方（y = 0），外侧 0.5 m 斜入地面以下
  {
    const offs = [-2.5, -2.0, 2.0, 2.5];
    const ys = [-0.12, 0.0, 0.0, -0.12];
    const pos = new Float32Array((M + 1) * 4 * 3), uv = new Float32Array((M + 1) * 4 * 2);
    const nor = new Float32Array((M + 1) * 4 * 3);
    const idx = [];
    for (let i = 0; i <= M; i++) {
      road.sample((i / M) * road.length, _o);
      for (let c = 0; c < 4; c++) {
        const o = (i * 4 + c) * 3;
        pos[o] = _o.pos.x + _o.right.x * offs[c];
        pos[o + 1] = ys[c];
        pos[o + 2] = _o.pos.z + _o.right.z * offs[c];
        nor[o + 1] = 1;
        const u = (i * 4 + c) * 2;
        uv[u] = offs[c] / 5 + 0.5;
        uv[u + 1] = ((i / M) * road.length) / 4;
      }
      if (i < M) {
        const a = i * 4;
        for (let c = 0; c < 3; c++) idx.push(a + c, a + c + 1, a + 4 + c, a + c + 1, a + 5 + c, a + 4 + c);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    const mat = new THREE.MeshStandardMaterial({
      map: makeShoulderTexture(maxAniso),
      roughness: 0.95,
      metalness: 0,
      transparent: true,
      depthWrite: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    });
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = 'road-shoulder';
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    group.add(mesh);
  }
  return group;
}
