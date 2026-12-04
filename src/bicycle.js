// bicycle.js — 复古自行车：车轮、车架、挡泥板、鞍座、曲柄牙盘、链条、车把、前叉、车篮、车灯。
// 坐标：+X 前进方向，+Y 向上，+Z 骑行者右侧；原点在两轮接地点连线的中点（y=0 为路面）。
import * as THREE from 'three';
import { TAU, rad, lerp, smoothstep, cyl, mesh, loftGeometry, canvasTexture, Batch, superRing } from './util.js';
import { createFish } from './fish.js';

const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
const X = V(1, 0, 0);
const Y = V(0, 1, 0);
const Z = V(0, 0, 1);

function makeMaterials() {
  const tireTex = canvasTexture(256, 64, (g, w, h) => {
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      const v = 1 - (y + 0.5) / h;
      const side = Math.min(Math.abs(v - 0.25), Math.abs(v - 0.75));
      const tan = 1 - smoothstep(0.1, 0.13, side);
      const tread = Math.min(v, 1 - v) < 0.09 ? 1 : 0;
      for (let x = 0; x < w; x++) {
        const blk = ((x >> 3) & 1) ? 1 : 0.72;
        const k = (y * w + x) * 4;
        const base = tread ? 30 * blk : 34;
        img.data[k] = lerp(base, 208, tan);
        img.data[k + 1] = lerp(base, 178, tan);
        img.data[k + 2] = lerp(base + 2, 132, tan);
        img.data[k + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  }, { repeat: [6, 1] });

  // 藤编：横向的藤条（沿篮身高度方向交替压在经条上下）
  const wicker = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#4f3416';
    g.fillRect(0, 0, w, h);
    const nW = 16;
    const wW = w / nW;
    const nS = 8;
    const sH = h / nS;
    const strip = (x0, x1, y0, y1, c0, c1, c2) => {
      const grd = g.createLinearGradient(x0, 0, x1, 0);
      grd.addColorStop(0, c0);
      grd.addColorStop(0.5, c1);
      grd.addColorStop(1, c2);
      g.fillStyle = grd;
      g.fillRect(x0, y0, x1 - x0, y1 - y0);
    };
    for (let k = 0; k < nW; k++) strip(k * wW + 1, (k + 1) * wW - 1, 0, h, '#8f6630', '#e3c084', '#8f6630');
    for (let k = 0; k < nW; k++) {
      for (let j = 0; j < nS; j++) {
        if ((k + j) % 2 === 0) strip(k * wW + 1, (k + 1) * wW - 1, j * sH + 2, (j + 1) * sH - 2, '#9a6f36', '#f4dba2', '#9a6f36');
        else {
          g.fillStyle = '#6e4b20';
          g.fillRect(k * wW + 1, j * sH + sH / 2 - 3.5, wW - 2, 7);
        }
      }
    }
  }, { repeat: [1, 5] });

  return {
    paint: new THREE.MeshPhysicalMaterial({ color: 0xc2342a, roughness: 0.32, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.1 }),
    cream: new THREE.MeshPhysicalMaterial({ color: 0xefe2c0, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.25, side: THREE.DoubleSide }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xf2f2f4, metalness: 1, roughness: 0.13 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xc9cdd3, metalness: 0.95, roughness: 0.3 }),
    tire: new THREE.MeshStandardMaterial({ map: tireTex, roughness: 0.88 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x1c1c1e, roughness: 0.9 }),
    leather: new THREE.MeshStandardMaterial({ color: 0x6e4023, roughness: 0.52 }),
    black: new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.5 }),
    amber: new THREE.MeshStandardMaterial({ color: 0xff9a1f, roughness: 0.3, emissive: 0xff7a00, emissiveIntensity: 0.25 }),
    lens: new THREE.MeshStandardMaterial({ color: 0xfff3d6, roughness: 0.2, emissive: 0xffe2a0, emissiveIntensity: 0.0 }),
    tail: new THREE.MeshStandardMaterial({ color: 0xd01818, roughness: 0.3, emissive: 0xff1a1a, emissiveIntensity: 0.3 }),
    wicker: new THREE.MeshStandardMaterial({ map: wicker, roughness: 0.8, side: THREE.DoubleSide }),
  };
}

class Helix extends THREE.Curve {
  constructor(r, h, turns) {
    super();
    this.r = r;
    this.h = h;
    this.turns = turns;
  }
  getPoint(t, target = new THREE.Vector3()) {
    const a = t * this.turns * TAU;
    return target.set(Math.cos(a) * this.r, t * this.h, Math.sin(a) * this.r);
  }
}

function fenderGeometry(radius, a0, a1, { half = 0.034, rho = 0.042, thick = 0.003, segs = 30, n = 6 } = {}) {
  const rings = [];
  const phiMax = Math.asin(Math.min(0.999, half / rho));
  for (let i = 0; i <= segs; i++) {
    const a = lerp(a0, a1, i / segs);
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const pts = [];
    for (let j = 0; j <= n; j++) {
      const ph = lerp(-phiMax, phiMax, j / n);
      const rr = radius - rho + rho * Math.cos(ph);
      pts.push(V(rr * ca, rr * sa, rho * Math.sin(ph)));
    }
    for (let j = n; j >= 0; j--) {
      const ph = lerp(-phiMax, phiMax, j / n);
      const rr = radius - thick - rho + rho * Math.cos(ph);
      pts.push(V(rr * ca, rr * sa, rho * Math.sin(ph) * 0.96));
    }
    rings.push(pts);
  }
  return loftGeometry(rings, { closed: true, flip: true });
}

function gearGeometry(r, teeth, depth, holeR = 0, holes = 0, holeAt = 0) {
  const s = new THREE.Shape();
  const step = TAU / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    const pts = [
      [0.0, r - 0.0032],
      [0.3, r + 0.0032],
      [0.55, r + 0.0032],
      [0.85, r - 0.0032],
    ];
    for (const [f, rr] of pts) {
      const x = Math.cos(a + f * step) * rr;
      const y = Math.sin(a + f * step) * rr;
      if (i === 0 && f === 0) s.moveTo(x, y);
      else s.lineTo(x, y);
    }
  }
  s.closePath();
  if (holeR > 0) {
    for (let k = 0; k < holes; k++) {
      const a = (k / holes) * TAU + 0.3;
      const h = new THREE.Path();
      h.absarc(Math.cos(a) * holeAt, Math.sin(a) * holeAt, holeR, 0, TAU, true);
      s.holes.push(h);
    }
  }
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 10 });
  g.translate(0, 0, -depth / 2);
  return g;
}

function buildWheel(mats, P) {
  const g = new THREE.Group();
  const Rmaj = P.R - P.tireR;
  g.add(mesh(new THREE.TorusGeometry(Rmaj, P.tireR, 16, 84), mats.tire));
  const rimR = Rmaj - P.tireR - 0.006;
  const rimGeo = new THREE.TorusGeometry(rimR, 0.0105, 10, 84);
  rimGeo.scale(1, 1, 1.25);
  g.add(mesh(rimGeo, mats.chrome));

  // 辐条：两侧法兰交替，交叉编法
  const N = 28;
  const per = N / 2;
  const spokes = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0016, 0.0016, 1, 5, 1, true), mats.steel, N);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const a = V(0, 0, 0);
  const b = V(0, 0, 0);
  const mid = V(0, 0, 0);
  const dir = V(0, 0, 0);
  const sc = V(0, 0, 0);
  let k = 0;
  for (let s = -1; s <= 1; s += 2) {
    for (let i = 0; i < per; i++) {
      const th = ((i + (s > 0 ? 0 : 0.5)) / per) * TAU;
      const thHub = th + ((i % 2 ? 1 : -1) * 1.65 / per) * TAU * 0.5;
      a.set(Math.cos(thHub) * 0.021, Math.sin(thHub) * 0.021, s * 0.026);
      b.set(Math.cos(th) * (rimR - 0.004), Math.sin(th) * (rimR - 0.004), 0);
      dir.subVectors(b, a);
      const len = dir.length();
      q.setFromUnitVectors(Y, dir.normalize());
      mid.addVectors(a, b).multiplyScalar(0.5);
      sc.set(1, len, 1);
      m.compose(mid, q, sc);
      spokes.setMatrixAt(k++, m);
    }
  }
  spokes.castShadow = false;
  g.add(spokes);

  // 花鼓
  const hub = new THREE.CylinderGeometry(0.014, 0.014, 0.074, 14);
  hub.rotateX(Math.PI / 2);
  g.add(mesh(hub, mats.chrome));
  for (const s of [-1, 1]) {
    const fl = new THREE.CylinderGeometry(0.026, 0.026, 0.004, 18);
    fl.rotateX(Math.PI / 2);
    fl.translate(0, 0, s * 0.026);
    g.add(mesh(fl, mats.chrome));
    const nut = new THREE.CylinderGeometry(0.008, 0.008, 0.012, 6);
    nut.rotateX(Math.PI / 2);
    nut.translate(0, 0, s * 0.058);
    g.add(mesh(nut, mats.steel));
  }
  // 气门嘴
  const va = rad(205);
  const valve = cyl(V(Math.cos(va) * (rimR - 0.006), Math.sin(va) * (rimR - 0.006), 0), V(Math.cos(va) * (rimR - 0.04), Math.sin(va) * (rimR - 0.04), 0), 0.003, 0.0028, mats.black, 6);
  valve.castShadow = false;
  g.add(valve);
  // 辐条反光片
  for (const ang of [rad(80), rad(260)]) {
    const rf = mesh(new THREE.BoxGeometry(0.016, 0.05, 0.007), mats.amber, { cast: false });
    rf.position.set(Math.cos(ang) * (rimR - 0.055), Math.sin(ang) * (rimR - 0.055), 0);
    rf.rotation.z = ang - Math.PI / 2;
    g.add(rf);
  }
  return g;
}

function buildSaddle(mats) {
  const g = new THREE.Group();
  const rings = [];
  const M = 14;
  const N = 16;
  for (let i = 0; i <= M; i++) {
    const u = i / M;
    const x = lerp(-0.125, 0.135, u);
    let w = lerp(0.078, 0.019, smoothstep(0.22, 0.95, u));
    if (u < 0.14) w *= Math.sqrt(Math.max(0, 1 - Math.pow((0.14 - u) / 0.14, 2)));
    if (u > 0.96) w *= Math.sqrt(Math.max(0, 1 - Math.pow((u - 0.96) / 0.04, 2)));
    const t = lerp(0.017, 0.0095, smoothstep(0.3, 1, u));
    const cy = 0.04 + 0.014 * (1 - smoothstep(0, 0.35, u)) - 0.005 * smoothstep(0.7, 1, u);
    rings.push(superRing(V(x, cy, 0), Y, Z, Math.max(1e-4, t), Math.max(1e-4, w), N, 2.5));
  }
  g.add(mesh(loftGeometry(rings), mats.leather));
  const sb = new Batch();
  for (const s of [-1, 1]) {
    const sp = mesh(new THREE.TubeGeometry(new Helix(0.011, 0.03, 4.5), 60, 0.0021, 6), mats.chrome, { cast: false });
    sp.position.set(-0.085, 0.0, s * 0.046);
    sb.addMesh(sp);
    sb.addMesh(cyl(V(-0.085, 0.03, s * 0.046), V(-0.06, 0.034, s * 0.03), 0.003, 0.003, mats.chrome, 6));
    sb.addMesh(cyl(V(-0.06, 0.034, s * 0.03), V(0.07, 0.03, s * 0.012), 0.003, 0.003, mats.chrome, 6));
    sb.addMesh(cyl(V(-0.085, 0.0, s * 0.046), V(-0.02, 0.0, s * 0.02), 0.003, 0.003, mats.chrome, 6));
  }
  sb.addMesh(cyl(V(-0.03, -0.004, -0.03), V(-0.03, -0.004, 0.03), 0.008, 0.008, mats.chrome, 10));
  g.add(sb.build({ cast: false }));
  return g;
}

function buildBasket(mats) {
  const g = new THREE.Group();
  const N = 28;
  const levels = 6;
  const cx = 0.17;
  const y0 = 0.03;
  const hgt = 0.185;
  const rings = [Array.from({ length: N }, () => V(cx, y0 + 0.004, 0))];
  let top = null;
  for (let i = 0; i <= levels; i++) {
    const t = i / levels;
    const a = lerp(0.098, 0.118, t);
    const b = lerp(0.13, 0.158, t);
    const r = superRing(V(cx, y0 + t * hgt, 0), Z, X, b, a, N, 4.2);
    rings.push(r);
    top = r;
  }
  g.add(mesh(loftGeometry(rings), mats.wicker));
  const rimCurve = new THREE.CatmullRomCurve3(top, true, 'catmullrom', 0.5);
  g.add(mesh(new THREE.TubeGeometry(rimCurve, 84, 0.0065, 8, true), mats.wicker));
  const baseCurve = new THREE.CatmullRomCurve3(rings[1].map((p) => p.clone().setY(y0 + 0.003)), true, 'catmullrom', 0.5);
  g.add(mesh(new THREE.TubeGeometry(baseCurve, 84, 0.0045, 6, true), mats.wicker));

  // 篮里的鱼
  const fish = [];
  const spots = [
    [cx - 0.035, y0 + 0.135, 0.055, rad(-78), rad(18), 0.17],
    [cx + 0.03, y0 + 0.125, -0.045, rad(-96), rad(-24), 0.155],
    [cx + 0.0, y0 + 0.12, 0.0, rad(-68), rad(160), 0.145],
  ];
  for (const [x, y, z, rz, ry, len] of spots) {
    const f = createFish({ length: len });
    f.group.position.set(x, y, z);
    f.group.rotation.set(0, ry, rz);
    f.home = f.group.position.clone();
    f.rz = rz;
    g.add(f.group);
    fish.push(f);
  }
  return { group: g, fish };
}

function makeChainPath(P) {
  const C1 = [P.bb.x, P.bb.y];
  const C2 = [P.rearX, P.axleY];
  const r1 = P.r1;
  const r2 = P.r2;
  const dx = C2[0] - C1[0];
  const dy = C2[1] - C1[1];
  const d = Math.hypot(dx, dy);
  const ux = dx / d;
  const uy = dy / d;
  const nx = uy;
  const ny = -ux;
  const al = Math.asin((r1 - r2) / d);
  const ca = Math.cos(al);
  const sa = Math.sin(al);
  const mU = [ca * nx + sa * ux, ca * ny + sa * uy];
  const mL = [-ca * nx + sa * ux, -ca * ny + sa * uy];
  const T1u = [C1[0] + r1 * mU[0], C1[1] + r1 * mU[1]];
  const T2u = [C2[0] + r2 * mU[0], C2[1] + r2 * mU[1]];
  const T1l = [C1[0] + r1 * mL[0], C1[1] + r1 * mL[1]];
  const T2l = [C2[0] + r2 * mL[0], C2[1] + r2 * mL[1]];
  const La = Math.sqrt(d * d - (r1 - r2) * (r1 - r2));
  const Lb = r2 * (Math.PI - 2 * al);
  const Ld = r1 * (Math.PI + 2 * al);
  const L = 2 * La + Lb + Ld;
  const bU = Math.atan2(mU[1], mU[0]);
  const bL = Math.atan2(mL[1], mL[0]);
  const n = Math.round(L / 0.019);
  const pitch = L / n;
  return {
    L,
    n,
    pitch,
    at(s, p, t) {
      if (s < La) {
        const k = s / La;
        p.set(T1u[0] + (T2u[0] - T1u[0]) * k, T1u[1] + (T2u[1] - T1u[1]) * k, P.chainZ);
        t.set((T2u[0] - T1u[0]) / La, (T2u[1] - T1u[1]) / La);
        return;
      }
      s -= La;
      if (s < Lb) {
        const an = bU + s / r2;
        p.set(C2[0] + r2 * Math.cos(an), C2[1] + r2 * Math.sin(an), P.chainZ);
        t.set(-Math.sin(an), Math.cos(an));
        return;
      }
      s -= Lb;
      if (s < La) {
        const k = s / La;
        p.set(T2l[0] + (T1l[0] - T2l[0]) * k, T2l[1] + (T1l[1] - T2l[1]) * k, P.chainZ);
        t.set((T1l[0] - T2l[0]) / La, (T1l[1] - T2l[1]) / La);
        return;
      }
      s -= La;
      const an = bL + s / r1;
      p.set(C1[0] + r1 * Math.cos(an), C1[1] + r1 * Math.sin(an), P.chainZ);
      t.set(-Math.sin(an), Math.cos(an));
    },
  };
}

export function createBicycle() {
  const P = {
    R: 0.28,
    tireR: 0.024,
    rearX: -0.42,
    frontX: 0.46,
    axleY: 0.28,
    bb: V(-0.06, 0.25, 0),
    crank: 0.11,
    pedalZ: 0.115,
    chainZ: 0.04,
    r1: 0.07,
    r2: 0.031,
    seatDir: V(-Math.cos(rad(72)), Math.sin(rad(72)), 0),
    seatLen: 0.3,
    headTilt: rad(20),
    forkLen: 0.29,
    rake: 0.045,
    headLen: 0.1,
  };
  P.gear = P.r1 / P.r2;
  P.wheelbase = P.frontX - P.rearX;

  const mats = makeMaterials();
  const group = new THREE.Group();
  group.name = 'bicycle';

  // ---- 车架几何关键点 ----
  const axis = V(-Math.sin(P.headTilt), Math.cos(P.headTilt), 0);
  const axisBase = V(P.frontX - P.rake, P.axleY);
  const crown = axisBase.clone().addScaledVector(axis, P.forkLen);
  const headBottom = crown.clone().addScaledVector(axis, 0.012);
  const headTop = headBottom.clone().addScaledVector(axis, P.headLen);
  const headCenter = headBottom.clone().addScaledVector(axis, P.headLen / 2);
  const seatCluster = P.bb.clone().addScaledVector(P.seatDir, P.seatLen);
  const seatTop = P.bb.clone().addScaledVector(P.seatDir, P.seatLen + 0.075);
  const rearAxle = V(P.rearX, P.axleY);
  const frontAxle = V(P.frontX, P.axleY);
  P.saddleTop = seatTop.clone().add(V(-0.02, 0.052, 0));

  // ---- 车架 ----
  const fb = new Batch();
  const T = (a, b, r1, r2, mat, radial = 12) => fb.addMesh(cyl(a, b, r1, r2, mat, radial));
  T(P.bb, seatCluster, 0.0135, 0.0135, mats.paint);
  T(seatCluster.clone().addScaledVector(P.seatDir, -0.012), headTop.clone().addScaledVector(axis, -0.03), 0.0125, 0.0125, mats.paint);
  T(P.bb, headBottom.clone().addScaledVector(axis, 0.022), 0.0145, 0.0145, mats.paint);
  T(headBottom.clone().addScaledVector(axis, -0.006), headTop.clone().addScaledVector(axis, 0.006), 0.0175, 0.0175, mats.paint, 16);
  T(V(P.bb.x, P.bb.y, -0.034), V(P.bb.x, P.bb.y, 0.034), 0.021, 0.021, mats.paint, 16);
  for (const s of [-1, 1]) {
    T(V(P.bb.x - 0.015, P.bb.y, s * 0.024), V(P.rearX, P.axleY, s * 0.052), 0.0085, 0.007, mats.paint, 10);
    T(V(seatCluster.x - 0.004, seatCluster.y - 0.012, s * 0.013), V(P.rearX, P.axleY, s * 0.052), 0.0068, 0.006, mats.paint, 10);
    fb.add(new THREE.SphereGeometry(0.011, 10, 8), mats.paint, new THREE.Matrix4().makeTranslation(P.rearX, P.axleY, s * 0.052));
  }
  const lug = (p, r) => fb.add(new THREE.SphereGeometry(r, 12, 10), mats.paint, new THREE.Matrix4().makeTranslation(p.x, p.y, p.z));
  lug(seatCluster, 0.0175);
  lug(headTop.clone().addScaledVector(axis, -0.03), 0.0185);
  lug(headBottom.clone().addScaledVector(axis, 0.022), 0.019);
  T(seatCluster.clone().addScaledVector(P.seatDir, -0.01), seatTop, 0.0095, 0.0095, mats.chrome, 12);
  // 后挡泥板 + 尾灯
  const rf = fenderGeometry(P.R + 0.016, rad(28), rad(196));
  rf.translate(P.rearX, P.axleY, 0);
  fb.add(rf, mats.cream);
  const ta = rad(172);
  const tail = mesh(new THREE.BoxGeometry(0.012, 0.03, 0.036), mats.tail, { cast: false });
  tail.position.set(P.rearX + Math.cos(ta) * (P.R + 0.03), P.axleY + Math.sin(ta) * (P.R + 0.03), 0);
  tail.rotation.z = ta - Math.PI / 2;
  group.add(tail);
  // 后挡泥板支杆
  for (const s of [-1, 1]) {
    const a = rad(150);
    T(V(P.rearX, P.axleY, s * 0.056), V(P.rearX + Math.cos(a) * (P.R + 0.012), P.axleY + Math.sin(a) * (P.R + 0.012), s * 0.036), 0.0022, 0.0022, mats.steel, 5);
  }
  group.add(fb.build());

  const saddle = buildSaddle(mats);
  saddle.position.copy(seatTop);
  group.add(saddle);

  // ---- 车轮 ----
  const rearWheel = buildWheel(mats, P);
  rearWheel.position.copy(rearAxle);
  rearWheel.add(mesh(gearGeometry(P.r2, 14, 0.004), mats.steel));
  rearWheel.children[rearWheel.children.length - 1].position.z = P.chainZ;
  group.add(rearWheel);

  // ---- 曲柄牙盘 ----
  const crank = new THREE.Group();
  crank.position.copy(P.bb);
  group.add(crank);
  const cb = new Batch();
  cb.add(gearGeometry(P.r1, 40, 0.004, 0.017, 5, 0.044), mats.steel, new THREE.Matrix4().makeTranslation(0, 0, P.chainZ));
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * TAU + 0.3 + Math.PI / 5;
    const arm = new THREE.BoxGeometry(0.056, 0.011, 0.004);
    arm.translate(0.03, 0, 0);
    arm.rotateZ(a);
    cb.add(arm, mats.chrome, new THREE.Matrix4().makeTranslation(0, 0, P.chainZ + 0.004));
  }
  cb.addMesh(cyl(V(0, 0, -0.064), V(0, 0, 0.064), 0.008, 0.008, mats.chrome, 10));
  for (const s of [1, -1]) {
    const arm = new THREE.BoxGeometry(P.crank + 0.02, 0.017, 0.009);
    arm.translate((s * P.crank) / 2, 0, 0);
    cb.add(arm, mats.chrome, new THREE.Matrix4().makeTranslation(0, 0, s * 0.058));
    cb.addMesh(cyl(V(0, 0, s * 0.053), V(0, 0, s * 0.064), 0.014, 0.014, mats.chrome, 12));
    cb.addMesh(cyl(V(s * P.crank, 0, s * 0.053), V(s * P.crank, 0, s * 0.064), 0.011, 0.011, mats.chrome, 12));
    cb.addMesh(cyl(V(s * P.crank, 0, s * 0.062), V(s * P.crank, 0, s * 0.078), 0.005, 0.005, mats.steel, 8));
  }
  crank.add(cb.build());

  // ---- 脚踏 ----
  const pedals = [];
  for (const s of [1, -1]) {
    const pg = new THREE.Group();
    const pb = new Batch();
    pb.add(new THREE.BoxGeometry(0.07, 0.015, 0.08), mats.rubber);
    for (const e of [-1, 1]) {
      pb.add(new THREE.BoxGeometry(0.076, 0.019, 0.004), mats.chrome, new THREE.Matrix4().makeTranslation(0, 0, e * 0.041));
      pb.add(new THREE.BoxGeometry(0.004, 0.011, 0.05), mats.amber, new THREE.Matrix4().makeTranslation(e * 0.037, 0, 0));
    }
    pg.add(pb.build());
    pg.userData.side = s;
    group.add(pg);
    pedals.push(pg);
  }

  // ---- 链条 ----
  const chain = makeChainPath(P);
  const links = new THREE.InstancedMesh(new THREE.BoxGeometry(chain.pitch * 1.08, 0.0078, 0.0075), mats.steel, chain.n);
  links.castShadow = false;
  links.frustumCulled = false;
  group.add(links);

  // ---- 转向组件（前叉、前轮、车把、车篮、车灯）----
  const steerPivot = new THREE.Group();
  steerPivot.position.copy(headCenter);
  steerPivot.rotation.z = P.headTilt;
  group.add(steerPivot);
  const steer = new THREE.Group();
  steerPivot.add(steer);
  const sc = new THREE.Group();
  sc.rotation.z = -P.headTilt;
  steer.add(sc);
  const Lc = (p) => p.clone().sub(headCenter);
  const crownL = Lc(crown);
  const axleL = Lc(frontAxle);
  const sb = new Batch();
  const S = (a, b, r1, r2, mat, radial = 10) => sb.addMesh(cyl(a, b, r1, r2, mat, radial));
  S(V(crownL.x, crownL.y, -0.05), V(crownL.x, crownL.y, 0.05), 0.0115, 0.0115, mats.paint, 12);
  for (const s of [-1, 1]) {
    const c = new THREE.QuadraticBezierCurve3(V(crownL.x, crownL.y, s * 0.046), V(0, 0, s * 0.048).addScaledVector(axis, -0.25), V(axleL.x, axleL.y, s * 0.05));
    sb.add(new THREE.TubeGeometry(c, 16, 0.0085, 10), mats.paint);
    sb.add(new THREE.SphereGeometry(0.0105, 10, 8), mats.paint, new THREE.Matrix4().makeTranslation(axleL.x, axleL.y, s * 0.05));
    // 前挡泥板支杆、车篮支杆
    const a = rad(118);
    S(V(axleL.x, axleL.y, s * 0.058), V(axleL.x + Math.cos(a) * (P.R + 0.012), axleL.y + Math.sin(a) * (P.R + 0.012), s * 0.036), 0.0022, 0.0022, mats.steel, 5);
    S(V(axleL.x, axleL.y, s * 0.062), V(0.225, 0.034, s * 0.105), 0.003, 0.003, mats.steel, 6);
  }
  const ff = fenderGeometry(P.R + 0.016, rad(30), rad(170));
  ff.translate(axleL.x, axleL.y, 0);
  sb.add(ff, mats.cream);
  // 把立
  const stemTopL = V(0, 0, 0).addScaledVector(axis, P.headLen / 2 + 0.095);
  const clampL = stemTopL.clone().add(V(0.05, 0.012, 0));
  S(V(0, 0, 0).addScaledVector(axis, P.headLen / 2 - 0.01), stemTopL, 0.0105, 0.0105, mats.chrome, 12);
  S(stemTopL, clampL, 0.0095, 0.0095, mats.chrome, 12);
  sb.add(new THREE.SphereGeometry(0.0105, 12, 10), mats.chrome, new THREE.Matrix4().makeTranslation(stemTopL.x, stemTopL.y, 0));
  sb.add(new THREE.SphereGeometry(0.0125, 12, 10), mats.chrome, new THREE.Matrix4().makeTranslation(clampL.x, clampL.y, 0));
  // 车把
  const gp = (z) => [V(-0.185, 0.166, z), V(-0.085, 0.168, z * 0.985), V(-0.025, 0.166, z * 0.8), V(0.018, 0.158, z * 0.36)];
  const barPts = [...gp(-0.262), V(clampL.x, clampL.y, 0), ...gp(0.262).reverse()];
  sb.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(barPts, false, 'catmullrom', 0.5), 56, 0.0095, 10), mats.chrome);
  const gripLocal = [V(-0.135, 0.167, -0.26), V(-0.135, 0.167, 0.26)];
  const gripAxis = V(-1, -0.02, 0).normalize();
  for (const s of [-1, 1]) {
    S(V(-0.085, 0.168, s * 0.258), V(-0.19, 0.166, s * 0.262), 0.0145, 0.0145, mats.leather, 12);
    sb.add(new THREE.SphereGeometry(0.0145, 12, 8), mats.leather, new THREE.Matrix4().makeTranslation(-0.19, 0.166, s * 0.262));
  }
  // 车篮支架
  S(clampL, V(0.075, 0.15, 0), 0.006, 0.006, mats.chrome, 8);
  // 车灯
  const lampPos = V(0.305, -0.008, 0);
  const shell = new THREE.SphereGeometry(0.027, 18, 12);
  shell.scale(1.35, 1, 1);
  sb.add(shell, mats.chrome, new THREE.Matrix4().makeTranslation(lampPos.x, lampPos.y, 0));
  sb.add(new THREE.TorusGeometry(0.024, 0.0035, 8, 24), mats.chrome, new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(lampPos.x + 0.031, lampPos.y, 0));
  S(V(0.25, 0.03, 0), V(lampPos.x - 0.01, lampPos.y + 0.02, 0), 0.004, 0.004, mats.steel, 6);
  sc.add(sb.build());
  const lens = mesh(new THREE.CircleGeometry(0.0235, 24), mats.lens, { cast: false, receive: false });
  lens.position.set(lampPos.x + 0.031, lampPos.y, 0);
  lens.rotation.y = Math.PI / 2;
  sc.add(lens);
  const spot = new THREE.SpotLight(0xffe2a8, 0, 16, rad(34), 0.65, 1.3);
  spot.position.set(lampPos.x + 0.04, lampPos.y, 0);
  spot.target.position.set(lampPos.x + 2.6, lampPos.y - 0.85, 0);
  sc.add(spot, spot.target);
  // 车铃
  const bell = new THREE.Group();
  bell.position.set(-0.03, 0.184, -0.2);
  bell.add(mesh(new THREE.SphereGeometry(0.021, 18, 10, 0, TAU, 0, Math.PI / 2), mats.chrome));
  bell.add(mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.005, 18), mats.black, { cast: false }));
  sc.add(bell);
  // 车篮
  const basket = buildBasket(mats);
  sc.add(basket.group);
  // 前轮
  const frontWheel = buildWheel(mats, P);
  frontWheel.position.copy(axleL);
  sc.add(frontWheel);

  // ---- 状态 ----
  const state = { wheelAngle: 0, crankAngle: 0, steerAngle: 0, bellT: 0, night: 0 };
  const steerM = new THREE.Matrix4();
  const _p = V(0, 0, 0);
  const _t = V(0, 0, 0);
  const _q = new THREE.Quaternion();
  const _s = V(1, 1, 1);
  const _m = new THREE.Matrix4();

  const pedalPhase = (side) => -state.crankAngle + (side > 0 ? 0 : Math.PI);

  function updateChain() {
    const off = (((state.crankAngle * P.r1) % chain.pitch) + chain.pitch) % chain.pitch;
    for (let i = 0; i < chain.n; i++) {
      let s = i * chain.pitch - off;
      s = ((s % chain.L) + chain.L) % chain.L;
      chain.at(s, _p, _t);
      _q.setFromAxisAngle(Z, Math.atan2(_t.y, _t.x));
      _s.set(1, 1, i % 2 ? 1 : 0.62);
      _m.compose(_p, _q, _s);
      links.setMatrixAt(i, _m);
    }
    links.instanceMatrix.needsUpdate = true;
  }

  function setState(wheelAngle, crankAngle, steerAngle) {
    state.wheelAngle = wheelAngle;
    state.crankAngle = crankAngle;
    state.steerAngle = steerAngle;
    rearWheel.rotation.z = -wheelAngle;
    frontWheel.rotation.z = -wheelAngle;
    crank.rotation.z = -crankAngle;
    steer.rotation.y = -steerAngle;
    for (const pg of pedals) {
      const ph = pedalPhase(pg.userData.side);
      pg.position.set(P.bb.x + P.crank * Math.cos(ph), P.bb.y + P.crank * Math.sin(ph), pg.userData.side * P.pedalZ);
      pg.rotation.z = rad(-12) + rad(14) * Math.cos(ph - rad(20));
    }
    updateChain();
    steerPivot.updateMatrix();
    steer.updateMatrix();
    sc.updateMatrix();
    steerM.copy(steerPivot.matrix).multiply(steer.matrix).multiply(sc.matrix);
  }
  setState(0, 0, 0);

  const api = {
    group,
    P,
    mats,
    state,
    basket,
    setState,
    pedalPos(side, out) {
      const ph = pedalPhase(side);
      return out.set(P.bb.x + P.crank * Math.cos(ph), P.bb.y + P.crank * Math.sin(ph), side * P.pedalZ);
    },
    pedalPitch(side) {
      return rad(-12) + rad(14) * Math.cos(pedalPhase(side) - rad(20));
    },
    gripPos(side, out) {
      return out.copy(gripLocal[side > 0 ? 1 : 0]).applyMatrix4(steerM);
    },
    gripAxis(out) {
      return out.copy(gripAxis).transformDirection(steerM);
    },
    basketPos(out) {
      return out.set(0.17, 0.16, 0).applyMatrix4(steerM);
    },
    ringBell() {
      state.bellT = 1;
    },
    setNight(n) {
      state.night = n;
      mats.lens.emissiveIntensity = n * 4;
      mats.tail.emissiveIntensity = 0.3 + n * 3;
      spot.intensity = n * 55;
    },
    update(dt, time) {
      if (state.bellT > 0) {
        state.bellT = Math.max(0, state.bellT - dt * 2.2);
        const k = state.bellT;
        bell.rotation.z = Math.sin(time * 75) * 0.22 * k * k;
        bell.scale.setScalar(1 + 0.06 * k * Math.abs(Math.sin(time * 75)));
      } else {
        bell.rotation.z = 0;
        bell.scale.setScalar(1);
      }
      for (let i = 0; i < basket.fish.length; i++) {
        const f = basket.fish[i];
        f.tail.rotation.y = Math.sin(time * (7 + i * 1.7) + i * 2) * 0.35;
        f.group.position.y = f.home.y + Math.sin(time * (2.3 + i) + i) * 0.0025;
      }
    },
  };
  return api;
}
