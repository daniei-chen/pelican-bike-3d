// 程序化贴图：路面、路肩、地表细节、海面噪声、光晕。全部用 Canvas / DataTexture 生成。
import * as THREE from 'three';
import { hashInt, tnoise2, tfbm2, smoothstep, clamp, lerp } from './world-util.js';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function finishCanvasTexture(cv, { srgb = true, repeatS = false, repeatT = true, aniso = 1 } = {}) {
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = repeatS ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.wrapT = repeatT ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

/** 沥青路面：u 横跨 4 m，v 沿路每 8 m 重复（中心虚线 2 m 线段 + 2 m 间隔），外缘磨损带透明 */
export function makeRoadTexture(aniso) {
  const W = 512, H = 1024;
  const cv = makeCanvas(W, H), ctx = cv.getContext('2d');
  const img = ctx.createImageData(W, H), d = img.data;
  for (let y = 0; y < H; y++) {
    const dash = y % 512 < 256;
    for (let x = 0; x < W; x++) {
      const dm = (x / W - 0.5) * 4.0; // 距中心线（米）
      const dEdge = 2.0 - Math.abs(dm); // 距沥青外缘（米）
      const fine = hashInt(x, y, 9) * 0.55 + tnoise2(x / 2, y / 2, 256, 512, 3) * 0.45;
      const med = tfbm2(x / 16, y / 16, 32, 64, 3, 5);
      const blot = tfbm2(x / 64, y / 64, 8, 16, 2, 21);
      let base = 74 + (fine - 0.5) * 26 + (med - 0.5) * 14 + (blot - 0.5) * 12;
      base += Math.exp(-((Math.abs(dm) - 0.55) ** 2) / 0.07) * 5; // 轮迹略浅
      let r = base + 5, g = base + 1, b = base - 3; // 偏暖的灰，抵消天空环境光带来的蓝
      // 边缘积尘
      const edgeN = tfbm2(x / 8, y / 8, 64, 128, 2, 41);
      const dust = (1 - smoothstep(0.04, 0.42, dEdge)) * (0.45 + edgeN * 0.55);
      r = lerp(r, 126, dust * 0.6);
      g = lerp(g, 118, dust * 0.6);
      b = lerp(b, 104, dust * 0.6);
      let a = smoothstep(0.0, 0.12, dEdge - edgeN * 0.13);
      // 标线
      const wear = 0.5 + 0.5 * smoothstep(0.28, 0.62, tfbm2(x / 4, y / 4, 128, 256, 2, 77));
      const lineEdge = smoothstep(0.0, 0.012, 0.07 - Math.abs(dm));
      const sideLine = smoothstep(0.0, 0.012, 0.065 - Math.abs(dEdge - 0.34));
      let paint = Math.max(dash ? lineEdge : 0, sideLine) * wear * 0.92;
      paint *= smoothstep(0.05, 0.2, dEdge);
      r = lerp(r, 238, paint);
      g = lerp(g, 233, paint);
      b = lerp(b, 220, paint);
      const o = (y * W + x) * 4;
      d[o] = clamp(r, 0, 255);
      d[o + 1] = clamp(g, 0, 255);
      d[o + 2] = clamp(b, 0, 255);
      d[o + 3] = clamp(a * 255, 0, 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return finishCanvasTexture(cv, { srgb: true, repeatS: false, repeatT: true, aniso });
}

/** 路肩（砂砾）：u 横跨 5 m，外侧 0.5 m 渐隐到草地 */
export function makeShoulderTexture(aniso) {
  const W = 256, H = 256;
  const cv = makeCanvas(W, H), ctx = cv.getContext('2d');
  const img = ctx.createImageData(W, H), d = img.data;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dm = (x / W - 0.5) * 5.0;
      const dOut = Math.abs(dm) - 2.0;
      const n = tfbm2(x / 4, y / 4, 64, 64, 3, 13);
      const f = hashInt(x, y, 5);
      const base = 0.82 + (n - 0.5) * 0.3 + (f - 0.5) * 0.16;
      const o = (y * W + x) * 4;
      d[o] = clamp(214 * base, 0, 255);
      d[o + 1] = clamp(198 * base, 0, 255);
      d[o + 2] = clamp(160 * base, 0, 255);
      d[o + 3] = clamp((1 - smoothstep(0.0, 0.5, dOut + (n - 0.5) * 0.14)) * 255, 0, 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return finishCanvasTexture(cv, { srgb: true, repeatS: false, repeatT: true, aniso });
}

/** 通往栈桥的沙土小路：u 横向，两侧渐隐 */
export function makePathTexture(aniso) {
  const W = 64, H = 128;
  const cv = makeCanvas(W, H), ctx = cv.getContext('2d');
  const img = ctx.createImageData(W, H), d = img.data;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const edge = Math.min(x / (W - 1), 1 - x / (W - 1));
      const n = tfbm2(x / 4, y / 4, 16, 32, 3, 19);
      const f = hashInt(x, y, 3);
      const base = 0.9 + (n - 0.5) * 0.22 + (f - 0.5) * 0.1;
      const o = (y * W + x) * 4;
      d[o] = clamp(226 * base, 0, 255);
      d[o + 1] = clamp(208 * base, 0, 255);
      d[o + 2] = clamp(168 * base, 0, 255);
      d[o + 3] = clamp(smoothstep(0.02, 0.3, edge + (n - 0.5) * 0.2) * 255, 0, 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return finishCanvasTexture(cv, { srgb: true, repeatS: false, repeatT: true, aniso });
}

/** 地表细节（灰度，乘在顶点色上） */
export function makeGroundDetailTexture(aniso) {
  const S = 256;
  const cv = makeCanvas(S, S), ctx = cv.getContext('2d');
  const img = ctx.createImageData(S, S), d = img.data;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const n = tfbm2(x / 16, y / 16, 16, 16, 4, 3);
      const f = hashInt(x, y, 17);
      const v = clamp((0.85 + (n - 0.5) * 0.3 + (f - 0.5) * 0.12) * 255, 0, 255);
      const o = (y * S + x) * 4;
      d[o] = d[o + 1] = d[o + 2] = v;
      d[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finishCanvasTexture(cv, { srgb: true, repeatS: true, repeatT: true, aniso });
}

/** 海面细节噪声：R/A 为两张高度，G/B 为第一张高度的梯度（法线用） */
export function makeSeaNoiseTexture() {
  const S = 256;
  const hgt = new Float32Array(S * S), h2 = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      hgt[y * S + x] = tfbm2(x / 32, y / 32, 8, 8, 4, 3);
      h2[y * S + x] = tfbm2(x / 16, y / 16, 16, 16, 3, 29);
    }
  }
  const data = new Uint8Array(S * S * 4);
  const at = (x, y) => hgt[((y + S) % S) * S + ((x + S) % S)];
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const gx = (at(x + 1, y) - at(x - 1, y)) * 0.5;
      const gy = (at(x, y + 1) - at(x, y - 1)) * 0.5;
      const o = (y * S + x) * 4;
      data[o] = clamp(hgt[y * S + x] * 255, 0, 255);
      data[o + 1] = clamp((0.5 + gx * 14) * 255, 0, 255);
      data[o + 2] = clamp((0.5 + gy * 14) * 255, 0, 255);
      data[o + 3] = clamp(h2[y * S + x] * 255, 0, 255);
    }
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

/** 径向光晕：RGB 白色，alpha 为衰减 */
export function makeGlowTexture() {
  const S = 128;
  const cv = makeCanvas(S, S), ctx = cv.getContext('2d');
  const img = ctx.createImageData(S, S), d = img.data;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const r = Math.hypot(x - S / 2 + 0.5, y - S / 2 + 0.5) / (S / 2);
      const a = Math.pow(clamp(1 - r, 0, 1), 2.2);
      const o = (y * S + x) * 4;
      d[o] = d[o + 1] = d[o + 2] = 255;
      d[o + 3] = a * 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}
