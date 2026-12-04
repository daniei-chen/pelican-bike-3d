// 地标选址：灯塔、栈桥、风车、沙滩伞、路灯、栅栏、长椅，以及植被避让用的保留区。纯数据，不创建网格。
import { CAPE_THETA } from './world-road.js';
import { TAU, lerp } from './world-util.js';

export const LAMP_OFFSET = 3.5; // 灯杆到中心线的距离（米）
export const FENCE_OFFSET = 3.5;
export const BENCH_OFFSET = 3.35;

export function planSites(road, hf) {
  const polar = (rho, th) => {
    const r = road.shoreRadius(th) * rho;
    return { x: Math.cos(th) * r, z: Math.sin(th) * r };
  };
  const v3 = () => ({ x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } });
  const o = { pos: v3(), tangent: v3(), right: v3(), curvature: 0 };
  const sidePoint = (s, side, off) => {
    road.sample(s, o);
    return { x: o.pos.x + o.right.x * side * off, z: o.pos.z + o.right.z * side * off, dx: o.right.x * side, dz: o.right.z * side, tx: o.tangent.x, tz: o.tangent.z };
  };

  // 灯塔：海角尖端
  const lighthouse = polar(0.9, CAPE_THETA);
  lighthouse.y = hf.heightAt(lighthouse.x, lighthouse.z);

  // 栈桥：东岸，从沙滩伸入海里
  const pierTh = 0.1;
  const pa = polar(0.925, pierTh), pb = polar(1.25, pierTh);
  const plen = Math.hypot(pb.x - pa.x, pb.z - pa.z);
  const pier = {
    x: pa.x, z: pa.z,
    dx: (pb.x - pa.x) / plen, dz: (pb.z - pa.z) / plen,
    length: plen, width: 3.0, y: 0.18,
  };

  // 通往栈桥的沙土小路：从公路外缘到栈桥起点
  const guess = polar(0.7, pierTh);
  road.distanceTo(guess.x, guess.z);
  road.sample(road.lastS, o);
  const path = { from: { x: o.pos.x + o.right.x * 2.2, z: o.pos.z + o.right.z * 2.2 }, to: { x: pa.x, z: pa.z } };

  // 风车：西南小丘顶
  const windmill = { x: hf.hills[0].x, z: hf.hills[0].z };
  windmill.y = hf.heightAt(windmill.x, windmill.z);

  // 沙滩伞
  const umbrellas = [];
  [-0.62, -0.3, 0.42, 0.72, 1.02, 1.42].forEach((th, i) => {
    const p = polar(0.93 + (i % 2) * 0.018, th);
    umbrellas.push({ x: p.x, z: p.z, y: hf.heightAt(p.x, p.z), color: i % 4, rot: i * 1.3 });
  });

  // 路灯：沿环线均匀 14 盏，左右交替（side: +1 靠海一侧，-1 岛内一侧）
  const lamps = [];
  const NL = 14;
  for (let i = 0; i < NL; i++) lamps.push({ s: ((i + 0.5) / NL) * road.length, side: i % 2 ? -1 : 1 });

  // 栅栏：[起始弧长, 长度, 侧]
  const fences = [[268, 48, 1], [332, 44, 1], [388, 28, 1], [54, 46, -1], [176, 48, -1], [356, 40, -1]];
  // 长椅：[弧长, 侧]（都朝向公路 / 大海）
  const benches = [[8, -1], [120, -1], [150, 1], [240, -1], [300, -1], [340, -1], [403, -1]];

  // 保留区（圆）
  const reserved = [];
  reserved.push({ x: lighthouse.x, z: lighthouse.z, r: 9.5 });
  reserved.push({ x: windmill.x, z: windmill.z, r: 7.5 });
  for (let t = 0; t <= 1.001; t += 0.1) reserved.push({ x: lerp(pa.x, pb.x, t), z: lerp(pa.z, pb.z, t), r: 4.4 });
  for (let t = 0; t <= 1.001; t += 0.14) reserved.push({ x: lerp(path.from.x, pa.x, t), z: lerp(path.from.z, pa.z, t), r: 2.7 });
  for (const u of umbrellas) reserved.push({ x: u.x, z: u.z, r: 3.3 });
  for (const l of lamps) {
    const p = sidePoint(l.s, l.side, LAMP_OFFSET);
    reserved.push({ x: p.x, z: p.z, r: 1.3 });
  }
  for (const [s0, len, side] of fences) {
    const n = Math.round(len / 2.2);
    for (let i = 0; i <= n; i++) {
      const p = sidePoint(s0 + (i / n) * len, side, FENCE_OFFSET);
      reserved.push({ x: p.x, z: p.z, r: 1.1 });
    }
  }
  for (const [s, side] of benches) {
    const p = sidePoint(s, side, BENCH_OFFSET);
    reserved.push({ x: p.x, z: p.z, r: 2.6 });
  }

  function isReserved(x, z, pad = 0) {
    for (const c of reserved) {
      const dx = x - c.x, dz = z - c.z, rr = c.r + pad;
      if (dx * dx + dz * dz < rr * rr) return true;
    }
    return false;
  }

  return { lighthouse, pier, path, windmill, umbrellas, lamps, fences, benches, reserved, isReserved, polar, sidePoint };
}
