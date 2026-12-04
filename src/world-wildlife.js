// 野生生物：盘旋滑翔的海鸥、偶尔跃出水面的小鱼（带水花）、花丛边的蝴蝶。
import * as THREE from 'three';
import { TAU, C, clamp, lerp, smoothstep, mulberry32, GeoBuilder, M } from './world-util.js';
import { SEA_Y, waveHeight } from './world-terrain.js';

const _c = new THREE.Color();
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _v = new THREE.Vector3();

export function createWildlife(ctx) {
  const { hf, sites, vegetation, high } = ctx;
  const rng = mulberry32(4242);
  const group = new THREE.Group();
  group.name = 'wildlife';
  const std = (o) => new THREE.MeshStandardMaterial(Object.assign({ vertexColors: true, roughness: 0.7, metalness: 0 }, o));

  // ---------- 海鸥 ----------
  const WHITE = C('#fbfbf8'), GREY = C('#9aa3ad'), DARKG = C('#5c646e'), BEAK = C('#f2b23a');
  const gb = new GeoBuilder();
  gb.add(new THREE.SphereGeometry(1, 12, 8), {
    m: M(0, 0, 0, 0, 0, 0, 0.105, 0.095, 0.3),
    color: (v, n) => _c.copy(WHITE).lerp(GREY, clamp(smoothstep(0.1, 0.5, -n.y) * 0.4 + smoothstep(0.55, 0.95, n.y) * 0.4, 0, 1)),
  });
  gb.add(new THREE.SphereGeometry(0.065, 8, 6), { m: M(0, 0.035, 0.27), color: WHITE });
  gb.add(new THREE.ConeGeometry(0.022, 0.1, 6), { m: M(0, 0.025, 0.36, Math.PI / 2, 0, 0), color: BEAK });
  gb.add(new THREE.BoxGeometry(0.11, 0.012, 0.17), { m: M(0, 0.012, -0.33), color: GREY });
  const gullBody = new THREE.InstancedMesh(gb.build(), std({ roughness: 0.6 }), GULLS);
  const wb = new GeoBuilder();
  {
    const P = (x, y, z, c) => wb.push(x, y, z, 0, 1, 0, c);
    const rl = P(0, 0, 0.1, WHITE), rt = P(0, 0, -0.1, WHITE);
    const ml = P(0.32, 0.025, 0.085, GREY), mt = P(0.32, 0.025, -0.085, GREY);
    const tl = P(0.68, 0, -0.02, DARKG), tt = P(0.68, 0, -0.075, DARKG);
    wb.tri(rl, rt, ml);
    wb.tri(rt, mt, ml);
    wb.tri(ml, mt, tt);
    wb.tri(ml, tt, tl);
  }
  const gullWing = new THREE.InstancedMesh(wb.build(), std({ roughness: 0.6, side: THREE.DoubleSide }), GULLS * 2);
  for (const m of [gullBody, gullWing]) {
    m.castShadow = true;
    m.frustumCulled = false;
    group.add(m);
  }
  gullBody.name = 'gulls';
  gullWing.name = 'gull-wings';
  const gullDefs = [
    { x: sites.lighthouse.x, z: sites.lighthouse.z, r: 20, alt: 25, dir: 1 },
    { x: sites.pier.x + sites.pier.dx * sites.pier.length, z: sites.pier.z + sites.pier.dz * sites.pier.length, r: 15, alt: 8, dir: -1 },
    { x: sites.polar(1.15, 0.75).x, z: sites.polar(1.15, 0.75).z, r: 30, alt: 14, dir: 1 },
    { x: sites.polar(1.45, 0.36).x, z: sites.polar(1.45, 0.36).z, r: 24, alt: 11, dir: -1 },
    { x: sites.polar(1.1, 2.9).x, z: sites.polar(1.1, 2.9).z, r: 34, alt: 18, dir: 1 },
    { x: sites.polar(1.12, 1.7).x, z: sites.polar(1.12, 1.7).z, r: 28, alt: 15, dir: -1 },
    { x: sites.polar(1.3, -1.2).x, z: sites.polar(1.3, -1.2).z, r: 42, alt: 30, dir: 1 },
  ];
  const gulls = gullDefs.map((d, i) => ({ ...d, th: rng() * TAU, speed: 9 + rng() * 3, ph: rng() * TAU, ph2: rng() * TAU, ph3: rng() * TAU, scale: 1.0 + rng() * 0.35 }));
  const gullPos = (g, t, out) => {
    const th = g.th + g.dir * (g.speed / g.r) * t;
    const R = g.r * (1 + 0.22 * Math.sin(t * 0.11 + g.ph3));
    out.set(
      g.x + Math.sin(t * 0.05 + g.ph) * 10 + Math.cos(th) * R,
      g.alt + 2.2 * Math.sin(t * 0.31 + g.ph2),
      g.z + Math.cos(t * 0.043 + g.ph2) * 10 + Math.sin(th) * R
    );
    return out;
  };

  // ---------- 小鱼 ----------
  const fb = new GeoBuilder();
  const BACK = C('#4f7fa6'), BELLY = C('#eef3f6'), FIN = C('#7fa6c4');
  fb.add(new THREE.SphereGeometry(1, 12, 8), { m: M(0, 0, 0, 0, 0, 0, 0.085, 0.15, 0.36), color: (v, n) => _c.copy(BELLY).lerp(BACK, smoothstep(-0.2, 0.5, n.y)) });
  {
    const P = (y, z) => fb.push(0, y, z, 1, 0, 0, FIN);
    const a = P(0, -0.3), b = P(0.18, -0.54), c = P(0, -0.41), d = P(-0.18, -0.54);
    fb.tri(a, b, c);
    fb.tri(a, c, d);
    const e = P(0.13, 0.06), f = P(0.27, -0.08), g = P(0.12, -0.15);
    fb.tri(e, f, g);
  }
  const fish = new THREE.Mesh(fb.build(), std({ roughness: 0.35, metalness: 0.25, side: THREE.DoubleSide }));
  fish.name = 'fish';
  fish.visible = false;
  fish.castShadow = true;
  group.add(fish);
  const DROPS = 14;
  const drops = new THREE.InstancedMesh(new THREE.SphereGeometry(0.04, 6, 4), new THREE.MeshStandardMaterial({ color: '#eaf6ff', roughness: 0.2, emissive: new THREE.Color('#9fc8e8'), emissiveIntensity: 0.25 }), DROPS);
  drops.name = 'splash-drops';
  drops.frustumCulled = false;
  drops.visible = false;
  group.add(drops);
  const dropState = [];
  for (let i = 0; i < DROPS; i++) dropState.push({ x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0, life: 0 });
  const ringGeo = new THREE.RingGeometry(0.72, 1.0, 36);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, fog: false });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.name = 'splash-ring';
  ring.visible = false;
  ring.renderOrder = 5;
  group.add(ring);
  const jump = { t: -1, next: 2.5, x: 0, z: 0, dx: 1, dz: 0, ringT: 9, rx: 0, rz: 0 };
  function splash(x, z, time, strength) {
    const y = SEA_Y + waveHeight(x, z, time);
    for (let i = 0; i < DROPS; i++) {
      const d = dropState[i];
      if (d.life > 0.15) continue;
      const a = rng() * TAU, sp = (0.5 + rng() * 1.3) * strength;
      d.x = x;
      d.y = y;
      d.z = z;
      d.vx = Math.cos(a) * sp;
      d.vz = Math.sin(a) * sp;
      d.vy = (2.0 + rng() * 2.0) * strength;
      d.life = 0.55 + rng() * 0.35;
    }
    jump.ringT = 0;
    jump.rx = x;
    jump.rz = z;
    drops.visible = true;
  }

  // ---------- 蝴蝶 ----------
  const BT = high ? 10 : 6;
  const wg = new THREE.BufferGeometry();
  {
    // 单侧翅膀：前翅 + 后翅共四片三角；外加一枚深色身体（位于拍动轴上，左右翅两个实例完全重合）
    const pos = [], nor = [], col = [], idx = [];
    const P = [[0, 0, 0.05], [0.085, 0, 0.06], [0.095, 0, 0.0], [0, 0, -0.045], [0.07, 0, -0.06], [0.025, 0, -0.085]];
    for (const p of P) {
      pos.push(p[0], p[1], p[2]);
      nor.push(0, 1, 0);
      col.push(1, 1, 1);
    }
    idx.push(0, 2, 1, 0, 3, 2, 3, 4, 2, 3, 5, 4);
    const b = 6, bw = 0.007, bh = 0.007, bl = 0.04;
    for (const [x, y, z] of [[-bw, -bh, -bl], [bw, -bh, -bl], [bw, bh, -bl], [-bw, bh, -bl], [-bw, -bh, bl], [bw, -bh, bl], [bw, bh, bl], [-bw, bh, bl]]) {
      pos.push(x, y, z);
      nor.push(0, 1, 0);
      col.push(0.12, 0.1, 0.09);
    }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3, b + 4, b + 6, b + 5, b + 4, b + 7, b + 6, b, b + 4, b + 5, b, b + 5, b + 1, b + 3, b + 2, b + 6, b + 3, b + 6, b + 7, b, b + 3, b + 7, b, b + 7, b + 4, b + 1, b + 5, b + 6, b + 1, b + 6, b + 2);
    wg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    wg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    wg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    wg.setIndex(idx);
  }
  const bflies = new THREE.InstancedMesh(wg, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.7, side: THREE.DoubleSide, vertexColors: true }), BT * 2);
  bflies.name = 'butterflies';
  bflies.frustumCulled = false;
  const BT_COLS = ['#ff9a2e', '#ffffff', '#ffd84a', '#7fc4ff', '#ff8fb4'].map((h) => new THREE.Color(h));
  const patches = vegetation.flowerPatches;
  const flies = [];
  for (let i = 0; i < BT; i++) {
    const p = patches[i % patches.length];
    const a = rng() * TAU, r = rng() * p.r * 0.7;
    const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
    flies.push({ x, z, y: hf.heightAt(x, z), a: rng() * TAU, b: rng() * TAU, c: rng() * TAU, d: rng() * TAU, e: rng() * TAU, f: rng() * TAU });
    const col = BT_COLS[i % BT_COLS.length];
    bflies.setColorAt(i * 2, col);
    bflies.setColorAt(i * 2 + 1, col);
  }
  bflies.instanceColor.needsUpdate = true;
  group.add(bflies);
  const flyPos = (f, t, out) =>
    out.set(
      f.x + 1.7 * Math.sin(t * 0.7 + f.a) + 0.7 * Math.sin(t * 1.9 + f.b),
      f.y + 0.6 + 0.28 * Math.sin(t * 1.3 + f.e) + 0.08 * Math.sin(t * 4.1 + f.c),
      f.z + 1.7 * Math.cos(t * 0.55 + f.c) + 0.7 * Math.sin(t * 2.3 + f.d)
    );

  const o = { pos: new THREE.Vector3(), tangent: new THREE.Vector3(), right: new THREE.Vector3(), curvature: 0 };
  const bodyM = new THREE.Matrix4();

  return {
    group,
    /** 调试：立刻在指定位置让鱼跃出 */
    triggerJump(x, z, time) {
      jump.x = x;
      jump.z = z;
      jump.dx = 1;
      jump.dz = 0;
      jump.t = 0;
      splash(x, z, time, 0.8);
    },
    update(dt, time, focus, camera) {
      // 海鸥
      for (let i = 0; i < GULLS; i++) {
        const g = gulls[i];
        gullPos(g, time, _p);
        gullPos(g, time + 0.08, _v).sub(_p);
        const yaw = Math.atan2(_v.x, _v.z);
        const pitch = clamp(-Math.atan2(_v.y, Math.hypot(_v.x, _v.z)), -0.5, 0.5);
        const cyc = (time + g.ph * 3) % 7.5;
        const flapping = cyc < 2.6;
        const amp = flapping ? 0.8 : 0.1 + 0.05 * Math.sin(time * 1.3 + g.ph);
        const flap = flapping ? Math.sin(time * 19 + g.ph) * amp : amp;
        _e.set(pitch, yaw, -g.dir * 0.38, 'YXZ');
        _q.setFromEuler(_e);
        bodyM.compose(_p, _q, _s.setScalar(g.scale));
        gullBody.setMatrixAt(i, bodyM);
        // 右翼
        _m2.makeRotationZ(flap).setPosition(0.07, 0.035, 0.02);
        gullWing.setMatrixAt(i * 2, _m.multiplyMatrices(bodyM, _m2));
        // 左翼：先绕 y 翻转 180°，再反向拍动
        _m2.makeRotationY(Math.PI).multiply(_m.makeRotationZ(-flap)).setPosition(-0.07, 0.035, 0.02);
        gullWing.setMatrixAt(i * 2 + 1, _m.multiplyMatrices(bodyM, _m2));
      }
      gullBody.instanceMatrix.needsUpdate = true;
      gullWing.instanceMatrix.needsUpdate = true;

      // 小鱼跃出
      if (jump.t < 0) {
        if (time > jump.next && focus) {
          ctx.road.sample(ctx.road.lastS, o);
          let found = false;
          for (let k = 0; k < 8 && !found; k++) {
            const out = 26 + rng() * 30, along = (rng() - 0.5) * 60;
            const x = focus.x + o.right.x * out + o.tangent.x * along, z = focus.z + o.right.z * out + o.tangent.z * along;
            if (hf.heightAt(x, z, true) < -1.6) {
              jump.x = x;
              jump.z = z;
              found = true;
            }
          }
          if (found) {
            const a = rng() * TAU;
            jump.dx = Math.cos(a);
            jump.dz = Math.sin(a);
            jump.t = 0;
            splash(jump.x, jump.z, time, 0.8);
          } else jump.next = time + 2;
        }
      } else {
        jump.t += dt;
        const DUR = 0.95;
        const u = jump.t / DUR;
        if (u >= 1) {
          jump.t = -1;
          jump.next = time + 5 + rng() * 7;
          fish.visible = false;
          splash(jump.x + jump.dx * 2.6, jump.z + jump.dz * 2.6, time, 1);
        } else {
          const x = jump.x + jump.dx * 2.6 * u, z = jump.z + jump.dz * 2.6 * u;
          const y = SEA_Y - 0.35 + 5.0 * u * (1 - u);
          const vy = 5.0 * (1 - 2 * u);
          fish.visible = true;
          fish.position.set(x, y, z);
          fish.rotation.set(-Math.atan2(vy, 2.6), Math.atan2(jump.dx, jump.dz), 0, 'YXZ');
          fish.scale.setScalar(1.5);
        }
      }
      let anyDrop = false;
      for (let i = 0; i < DROPS; i++) {
        const d = dropState[i];
        if (d.life > 0) {
          d.life -= dt;
          d.vy -= 9.8 * dt;
          d.x += d.vx * dt;
          d.y += d.vy * dt;
          d.z += d.vz * dt;
          anyDrop = true;
          _m.makeScale(1 + d.life, 1 + d.life, 1 + d.life).setPosition(d.x, d.y, d.z);
        } else _m.makeScale(0, 0, 0).setPosition(0, -50, 0);
        drops.setMatrixAt(i, _m);
      }
      if (anyDrop || drops.visible) {
        drops.instanceMatrix.needsUpdate = true;
        drops.visible = anyDrop;
      }
      if (jump.ringT < 1) {
        jump.ringT += dt / 0.9;
        const k = jump.ringT;
        ring.visible = k < 1;
        ring.position.set(jump.rx, SEA_Y + waveHeight(jump.rx, jump.rz, time) + 0.04, jump.rz);
        ring.scale.setScalar(0.25 + 1.7 * k);
        ringMat.opacity = 0.5 * (1 - k);
      } else ring.visible = false;

      // 蝴蝶
      for (let i = 0; i < BT; i++) {
        const f = flies[i];
        flyPos(f, time, _p);
        flyPos(f, time + 0.05, _v).sub(_p);
        _e.set(0, Math.atan2(_v.x, _v.z), 0, 'YXZ');
        _q.setFromEuler(_e);
        // 贴近镜头时缩小，避免蝴蝶糊在镜头上
        const near = camera ? clamp((_p.distanceTo(camera.position) - 0.7) / 1.3, 0, 1) : 1;
        bodyM.compose(_p, _q, _s.setScalar(1.7 * near));
        const flap = 0.15 + 1.1 * Math.abs(Math.sin(time * 53 + f.f));
        _m2.makeRotationZ(flap);
        bflies.setMatrixAt(i * 2, _m.multiplyMatrices(bodyM, _m2));
        _m2.makeRotationY(Math.PI).multiply(_m.makeRotationZ(-flap));
        bflies.setMatrixAt(i * 2 + 1, _m.multiplyMatrices(bodyM, _m2));
      }
      bflies.instanceMatrix.needsUpdate = true;
    },
  };
}
const GULLS = 7;
