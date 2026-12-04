// pelican.js — 鹈鹕：程序化建模 + 骨架 + IK + 二级动画。
// 坐标（rig 空间）：+X 前进，+Y 向上，+Z 右侧；原点在两轮接地点连线中点。
import * as THREE from 'three';
import {
  TAU, rad, lerp, clamp, smoothstep, noise1,
  loftGeometry, superRing, featherGeometry, limbGeometry, canvasTexture, mesh,
  solveTwoBone, orientLimb, Spring, fixSeamNormals,
} from './util.js';

const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
const X = V(1, 0, 0);
const Y = V(0, 1, 0);
const Z = V(0, 0, 1);

const _bx = V(0, 0, 0);
const _by = V(0, 0, 0);
const _bz = V(0, 0, 0);
const _bm = new THREE.Matrix4();

// 由“长度方向 + 法线方向”构造朝向
function basisQuat(dir, normal, out) {
  _bx.copy(dir).normalize();
  _by.copy(normal).addScaledVector(_bx, -normal.dot(_bx)).normalize();
  _bz.crossVectors(_bx, _by);
  _bm.makeBasis(_bx, _by, _bz);
  return out.setFromRotationMatrix(_bm);
}

// 过控制点的 Catmull-Rom 标量样条
function crSpline(pts) {
  return (t) => {
    let i = 0;
    while (i < pts.length - 2 && t > pts[i + 1][0]) i++;
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const u = clamp((t - p1[0]) / (p2[0] - p1[0]), 0, 1);
    const d = p2[0] - p1[0];
    const m1 = ((p2[1] - p0[1]) / (p2[0] - p0[0])) * d;
    const m2 = ((p3[1] - p1[1]) / (p3[0] - p1[0])) * d;
    const u2 = u * u;
    const u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * p1[1] + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * p2[1] + (u3 - u2) * m2;
  };
}

function makeMaterials() {
  // 鳞片状羽毛纹理：羽尖朝 -u（朝尾部），羽根被下一片盖住
  const tiles = (light, mid, dark) => (g, w, h) => {
    g.fillStyle = mid;
    g.fillRect(0, 0, w, h);
    const cols = 6;
    const rows = 8;
    const tl = w / cols;
    const th = h / rows;
    for (let c = -2; c <= cols + 1; c++) {
      for (let r = -1; r <= rows; r++) {
        const bx = (c + 1) * tl;
        const cy = (r + (c % 2 ? 0.5 : 0)) * th + th * 0.5;
        const grd = g.createRadialGradient(bx, cy, 0, bx, cy, tl * 1.5);
        grd.addColorStop(0, light);
        grd.addColorStop(0.62, mid);
        grd.addColorStop(1, dark);
        g.fillStyle = grd;
        g.beginPath();
        g.ellipse(bx, cy, tl * 1.5, th * 0.66, 0, Math.PI / 2, Math.PI * 1.5);
        g.fill();
      }
    }
  };
  const rep = (tex, x, y) => {
    const t = tex.clone();
    t.repeat.set(x, y);
    t.needsUpdate = true;
    return t;
  };
  const bodyMap = canvasTexture(256, 256, tiles('#ffffff', '#fbf9f5', '#f0ebe1'), { repeat: [1, 1] });
  const bodyBump = canvasTexture(256, 256, tiles('#ffffff', '#cfcfcf', '#747474'), { srgb: false, repeat: [1, 1] });

  const flight = (tipDark) => (g, w, h) => {
    g.fillStyle = '#fbfaf6';
    g.fillRect(0, 0, w, h);
    if (tipDark) {
      const grd = g.createLinearGradient(w * 0.46, 0, w * 0.8, 0);
      grd.addColorStop(0, 'rgba(28,28,34,0)');
      grd.addColorStop(1, 'rgba(28,28,34,1)');
      g.fillStyle = grd;
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#1c1c22';
      g.fillRect(w * 0.8, 0, w * 0.2, h);
    }
    const eg = g.createLinearGradient(0, 0, 0, h);
    eg.addColorStop(0, 'rgba(150,140,125,0.16)');
    eg.addColorStop(0.5, 'rgba(150,140,125,0)');
    eg.addColorStop(1, 'rgba(150,140,125,0.16)');
    g.fillStyle = eg;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = tipDark ? 'rgba(190,190,198,0.5)' : 'rgba(255,255,255,0.95)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, h / 2);
    g.lineTo(w, h / 2);
    g.stroke();
  };

  return {
    body: new THREE.MeshStandardMaterial({ map: rep(bodyMap, 2, 4), bumpMap: rep(bodyBump, 2, 4), bumpScale: 0.45, roughness: 0.86 }),
    neck: new THREE.MeshStandardMaterial({ map: rep(bodyMap, 3, 2), bumpMap: rep(bodyBump, 3, 2), bumpScale: 0.3, roughness: 0.86 }),
    head: new THREE.MeshStandardMaterial({ color: 0xf7f4ee, roughness: 0.82 }),
    plain: new THREE.MeshStandardMaterial({ color: 0xf7f4ee, roughness: 0.84 }),
    plainDS: new THREE.MeshStandardMaterial({ color: 0xf7f4ee, roughness: 0.84, side: THREE.DoubleSide }),
    flightWhite: new THREE.MeshStandardMaterial({ map: canvasTexture(256, 64, flight(false)), roughness: 0.8, side: THREE.DoubleSide }),
    flightTip: new THREE.MeshStandardMaterial({ map: canvasTexture(256, 64, flight(true)), roughness: 0.78, side: THREE.DoubleSide }),
    black: new THREE.MeshStandardMaterial({ color: 0x1c1c22, roughness: 0.7, side: THREE.DoubleSide }),
    bill: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.35 }),
    billPlain: new THREE.MeshPhysicalMaterial({ color: 0xf39a2c, roughness: 0.45, clearcoat: 0.3, clearcoatRoughness: 0.4 }),
    pouch: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.5, sheen: 0.6, sheenRoughness: 0.5, sheenColor: 0xffd9a0, side: THREE.DoubleSide }),
    leg: new THREE.MeshStandardMaterial({ color: 0xf08a1c, roughness: 0.6 }),
    web: new THREE.MeshStandardMaterial({ color: 0xf59a2a, roughness: 0.65, side: THREE.DoubleSide }),
    claw: new THREE.MeshStandardMaterial({ color: 0x3a322c, roughness: 0.5 }),
    eyeWhite: new THREE.MeshStandardMaterial({ color: 0xfff6e0, roughness: 0.25 }),
    iris: new THREE.MeshPhysicalMaterial({ color: 0x1b120a, roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.05 }),
    glint: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    lid: new THREE.MeshStandardMaterial({ color: 0xf2c69c, roughness: 0.7 }),
    skin: new THREE.MeshStandardMaterial({ color: 0xf4c7a6, roughness: 0.75 }),
    mouth: new THREE.MeshStandardMaterial({ color: 0x8a2f2a, roughness: 0.7, side: THREE.DoubleSide }),
  };
}

// 可逐帧更新的圆管（颈）
class DynTube {
  constructor(M, N, mat) {
    this.M = M;
    this.N = N;
    this.cols = N + 1;
    this.pos = new Float32Array(M * this.cols * 3);
    const uv = new Float32Array(M * this.cols * 2);
    const idx = [];
    for (let i = 0; i < M; i++) {
      for (let j = 0; j < this.cols; j++) {
        uv[(i * this.cols + j) * 2] = i / (M - 1);
        uv[(i * this.cols + j) * 2 + 1] = j / (this.cols - 1);
      }
    }
    for (let i = 0; i < M - 1; i++) {
      for (let j = 0; j < this.cols - 1; j++) {
        const a = i * this.cols + j;
        const b = a + 1;
        const c = a + this.cols;
        const d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    this.geometry = g;
    this.mesh = mesh(g, mat);
    this.mesh.frustumCulled = false;
  }
  set(i, j, p) {
    const k = (i * this.cols + j) * 3;
    this.pos[k] = p.x;
    this.pos[k + 1] = p.y;
    this.pos[k + 2] = p.z;
  }
  commit() {
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.computeVertexNormals();
    fixSeamNormals(this.geometry, this.M, this.cols);
  }
}

function buildTorso() {
  const M = 30;
  const N = 30;
  const w = crSpline([[0, 0], [0.035, 0.075], [0.13, 0.142], [0.29, 0.196], [0.47, 0.222], [0.63, 0.226], [0.77, 0.208], [0.88, 0.172], [0.955, 0.128], [1, 0.075]]);
  const rings = [];
  for (let i = 0; i <= M; i++) {
    const t = 0.5 - 0.5 * Math.cos((Math.PI * i) / M);
    const x = lerp(-0.3, 0.33, t);
    const ww = Math.max(1e-4, w(t));
    const cy = -0.014 * Math.sin(Math.PI * t);
    const pts = [];
    for (let j = 0; j < N; j++) {
      const a = (j / N) * TAU;
      const c = Math.cos(a);
      const s = Math.sin(a);
      pts.push(V(x, cy + c * ww * (c > 0 ? 0.92 : 1.08), s * ww));
    }
    rings.push(pts);
  }
  rings.push(Array.from({ length: N }, () => V(0.336, 0, 0)));
  return loftGeometry(rings);
}

function buildUpperBill() {
  const M = 22;
  const N = 14;
  const rings = [];
  const cols = [];
  const c0 = new THREE.Color(0xf2c7a0);
  const c1 = new THREE.Color(0xf8b33a);
  const c2 = new THREE.Color(0xf0861f);
  const c3 = new THREE.Color(0xdb4a26);
  const c = new THREE.Color();
  for (let i = 0; i <= M; i++) {
    const u = i / M;
    const x = 0.02 + 0.37 * u;
    let w = lerp(0.033, 0.0145, Math.pow(u, 1.25));
    let h = lerp(0.03, 0.011, Math.pow(u, 0.85));
    let y0 = -0.012 - 0.014 * u * u;
    if (u > 0.9) {
      const k = (u - 0.9) / 0.1;
      y0 -= 0.014 * k * k;
      h += 0.004 * Math.sin(Math.PI * Math.min(1, k * 1.2));
      w *= 1 - 0.75 * k * k * k;
    }
    if (i === M) {
      w = 1e-4;
      h = 1e-4;
    }
    rings.push(superRing(V(x, y0 + h / 2, 0), Y, Z, h / 2, w, N, 2.3));
    if (u < 0.35) c.copy(c0).lerp(c1, u / 0.35);
    else if (u < 0.8) c.copy(c1).lerp(c2, (u - 0.35) / 0.45);
    else c.copy(c2).lerp(c3, clamp((u - 0.86) / 0.1, 0, 1));
    for (let j = 0; j <= N; j++) cols.push(c.r, c.g, c.b);
  }
  const g = loftGeometry(rings);
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  return g;
}

function buildFoot(mats, side) {
  const g = new THREE.Group();
  const heel = V(0, 0, 0);
  const tips = [rad(-25), 0, rad(25)].map((a, i) => V(Math.cos(a) * (i === 1 ? 0.148 : 0.128), 0, Math.sin(a) * (i === 1 ? 0.148 : 0.128)));
  const m12 = tips[0].clone().add(tips[1]).multiplyScalar(0.5).multiplyScalar(0.86);
  const m23 = tips[1].clone().add(tips[2]).multiplyScalar(0.5).multiplyScalar(0.86);
  const back = V(-0.024, 0, 0);
  const outline = [tips[0], m12, tips[1], m23, tips[2], back];
  const pos = [];
  const ny = -0.029;
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i];
    const b = outline[(i + 1) % outline.length];
    pos.push(heel.x, ny, heel.z, a.x, ny, a.z, b.x, ny, b.z);
  }
  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  wg.computeVertexNormals();
  g.add(mesh(wg, mats.web));
  const up = V(0, 1, 0);
  const mk = (a, b, r1, r2, mat) => {
    const d = b.clone().sub(a);
    const len = d.length();
    const m = mesh(new THREE.CylinderGeometry(r2, r1, len, 8), mat);
    m.position.copy(a).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(up, d.normalize());
    g.add(m);
  };
  for (const t of tips) {
    mk(V(0, -0.019, 0), V(t.x, -0.024, t.z), 0.0115, 0.006, mats.leg);
    const dir = t.clone().normalize();
    mk(V(t.x, -0.024, t.z), V(t.x + dir.x * 0.012, -0.029, t.z + dir.z * 0.012), 0.0055, 0.001, mats.claw);
  }
  mk(V(0, -0.02, 0), V(-0.034, -0.027, -side * 0.014), 0.008, 0.004, mats.leg);
  const ball = mesh(new THREE.SphereGeometry(0.019, 12, 10), mats.leg);
  g.add(ball);
  return g;
}

// 握住车把的“手指”：绕握把一圈的黑色初级飞羽
function buildFingers(mats, side) {
  const g = new THREE.Group();
  const band = (x0, a0, a1, w0, w1) => {
    const n = 12;
    const pos = [];
    const idx = [];
    const r = 0.0145 + 0.0045;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const a = lerp(a0, a1, t);
      const hw = lerp(w0, w1, t) / 2;
      const y = Math.cos(a) * r;
      const z = Math.sin(a) * r * side;
      pos.push(x0 - hw, y, z, x0 + hw, y, z);
      if (i < n) {
        const k = i * 2;
        idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    bg.setIndex(idx);
    bg.computeVertexNormals();
    return mesh(bg, mats.black);
  };
  for (let i = 0; i < 4; i++) band(-0.03 + i * 0.02, rad(-40), rad(205), 0.021, 0.013);
  band(0.0, rad(-40), rad(-150), 0.03, 0.014);
  return g;
}

export function createPelican(bike) {
  const mats = makeMaterials();
  const root = new THREE.Group();
  root.name = 'pelican';

  // ---- 尺寸 ----
  const pitch0 = rad(36);
  const contactLocal = V(-0.11, -0.2, 0);
  const neckBaseL = V(0.28, 0.07, 0);
  const shoulderL = V(0.2, 0.1, 0.155);
  const hipL = V(-0.09, -0.18, 0.105);
  const L1 = 0.3;
  const L2 = 0.34;
  const T1 = 0.29;
  const T2 = 0.31;
  const headHome = V(0.09, 1.36, 0);
  const ankleOff = V(-0.035, 0.0375, 0);
  const neckR = (t) => lerp(0.08, 0.04, Math.pow(t, 0.7)) + 0.014 * Math.exp(-Math.pow(t / 0.18, 2));

  // ---- 躯干 ----
  const body = new THREE.Group();
  body.rotation.order = 'YXZ';
  root.add(body);
  body.add(mesh(buildTorso(), mats.body));

  // 尾羽
  const tail = new THREE.Group();
  tail.position.set(-0.265, 0.005, 0);
  body.add(tail);
  for (let i = -3; i <= 3; i++) {
    const f = mesh(featherGeometry({ length: 0.175 - Math.abs(i) * 0.01, width: 0.062, curl: 0.1, cup: 0.22 }), mats.flightWhite);
    basisQuat(V(-1, 0.42, i * 0.17), V(0.42, 1, 0), f.quaternion);
    f.position.set(0, 0, i * 0.008);
    f.rotateX(i * 0.07);
    tail.add(f);
  }

  // ---- 颈 ----
  const neck = new DynTube(22, 18, mats.neck);
  root.add(neck.mesh);

  // ---- 围巾：颈圈 + 两条随风飘带（verlet）----
  const scarfTex = canvasTexture(256, 64, (g, w, h) => {
    g.fillStyle = '#cf2a26';
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,0.10)';
    for (let x = 0; x < w; x += 4) g.fillRect(x, 0, 1, h);
    g.fillStyle = '#f3e7c8';
    g.fillRect(w * 0.78, 0, w * 0.05, h);
    g.fillRect(w * 0.88, 0, w * 0.05, h);
  });
  const bandTex = canvasTexture(64, 64, (g, w, h) => {
    g.fillStyle = '#cf2a26';
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,0.10)';
    for (let y = 0; y < h; y += 6) g.fillRect(0, y, w, 2);
  });
  const scarfMat = new THREE.MeshStandardMaterial({ map: scarfTex, roughness: 0.9, side: THREE.DoubleSide });
  const bandMat = new THREE.MeshStandardMaterial({ map: bandTex, roughness: 0.9 });
  const bandRings = [];
  for (let k = 0; k <= 28; k++) {
    const a = (k / 28) * TAU;
    const rdir = V(Math.cos(a), 0, Math.sin(a));
    bandRings.push(superRing(rdir.clone().multiplyScalar(1.05), rdir, Y, 0.1, 0.27, 8, 2.6));
  }
  const band = mesh(loftGeometry(bandRings), bandMat);
  const knot = mesh(new THREE.SphereGeometry(0.025, 12, 10), bandMat);
  knot.scale.set(1, 0.9, 1.25);
  root.add(band, knot);
  const NT = 12;
  const SEG = 0.042;
  const TW = 0.05;
  const tails = [];
  for (let k = 0; k < 2; k++) {
    const pos = new Float32Array(NT * 2 * 3);
    const uv = new Float32Array(NT * 2 * 2);
    const idx = [];
    for (let i = 0; i < NT; i++) {
      uv[i * 4] = i / (NT - 1);
      uv[i * 4 + 1] = 0;
      uv[i * 4 + 2] = i / (NT - 1);
      uv[i * 4 + 3] = 1;
      if (i < NT - 1) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    const m = mesh(g, scarfMat);
    m.frustumCulled = false;
    root.add(m);
    tails.push({ pos, g, k, nodes: Array.from({ length: NT }, () => V(0, 0, 0)), prev: Array.from({ length: NT }, () => V(0, 0, 0)), init: false });
  }

  // ---- 头 ----
  const head = new THREE.Group();
  head.rotation.order = 'YZX';
  head.scale.setScalar(1.08);
  root.add(head);
  const skullGeo = new THREE.SphereGeometry(0.06, 28, 20);
  skullGeo.scale(1.18, 1.0, 0.98);
  const skull = mesh(skullGeo, mats.head);
  skull.userData.povHide = true; // 第一人称时隐藏（见 main.js）
  head.add(skull);
  head.add(mesh(buildUpperBill(), mats.bill));
  const palate = mesh(new THREE.PlaneGeometry(0.33, 0.036), mats.mouth, { cast: false });
  palate.rotation.x = Math.PI / 2;
  palate.position.set(0.2, -0.0185, 0);
  head.add(palate);

  // 冠羽
  const crest = new THREE.Group();
  crest.position.set(-0.03, 0.042, 0);
  crest.userData.povHide = true;
  head.add(crest);
  for (let i = 0; i < 5; i++) {
    const k = i - 2;
    const f = mesh(featherGeometry({ length: 0.085 - Math.abs(k) * 0.01, width: 0.034, curl: 0.3, cup: 0.15, widest: 0.5 }), mats.plainDS, { cast: false });
    basisQuat(V(-0.85, 0.55 - Math.abs(k) * 0.06, k * 0.16), V(0.5, 0.85, 0), f.quaternion);
    crest.add(f);
  }

  // 眼睛
  const lids = [];
  for (const s of [1, -1]) {
    const eg = new THREE.Group();
    eg.position.set(0.03, 0.014, s * 0.047);
    eg.userData.povHide = true;
    head.add(eg);
    const out = V(0.22, 0.08, s).normalize();
    const patch = mesh(new THREE.SphereGeometry(0.027, 16, 12), mats.skin, { cast: false });
    patch.scale.set(1.25, 1, 0.42);
    patch.position.copy(out).multiplyScalar(-0.006);
    patch.rotation.y = s * 0.2;
    eg.add(patch);
    eg.add(mesh(new THREE.SphereGeometry(0.0155, 18, 14), mats.eyeWhite, { cast: false }));
    const iris = mesh(new THREE.SphereGeometry(0.0102, 16, 12), mats.iris, { cast: false, receive: false });
    iris.position.copy(out).multiplyScalar(0.0082);
    eg.add(iris);
    const glint = mesh(new THREE.SphereGeometry(0.003, 8, 6), mats.glint, { cast: false, receive: false });
    glint.position.copy(out).multiplyScalar(0.0176).add(V(0.0045, 0.0045, 0));
    eg.add(glint);
    const lid = mesh(new THREE.SphereGeometry(0.0168, 18, 10, 0, TAU, 0, Math.PI * 0.52), mats.lid, { cast: false });
    eg.add(lid);
    lids.push({ lid, s });
  }

  // 下颌 + 喉囊
  const jaw = new THREE.Group();
  jaw.position.set(0.03, -0.02, 0);
  head.add(jaw);
  const Lb = 0.35;
  const wr = (u) => lerp(0.031, 0.006, Math.pow(u, 1.15));
  const yr = (u) => 0.002 - 0.012 * u * u;
  for (const s of [-1, 1]) {
    const pts = [];
    for (let k = 0; k <= 12; k++) {
      const u = (k / 12) * 0.985;
      pts.push(V(Lb * u, yr(u), s * wr(u)));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    jaw.add(mesh(new THREE.TubeGeometry(curve, 24, 0.0048, 8), mats.billPlain));
  }
  const PM = 24;
  const PN = 15;
  const pouchPos = new Float32Array(PM * PN * 3);
  const pouchCol = new Float32Array(PM * PN * 3);
  const pouchUv = new Float32Array(PM * PN * 2);
  const pouchIdx = [];
  const cRim = new THREE.Color(0xffb53a);
  const cDeep = new THREE.Color(0xf2861a);
  const cc = new THREE.Color();
  for (let i = 0; i < PM; i++) {
    for (let j = 0; j < PN; j++) {
      const k = i * PN + j;
      pouchUv[k * 2] = i / (PM - 1);
      pouchUv[k * 2 + 1] = j / (PN - 1);
      cc.copy(cRim).lerp(cDeep, Math.pow(Math.sin((Math.PI * j) / (PN - 1)), 1.5));
      pouchCol[k * 3] = cc.r;
      pouchCol[k * 3 + 1] = cc.g;
      pouchCol[k * 3 + 2] = cc.b;
      if (i < PM - 1 && j < PN - 1) {
        const a = k;
        const b = k + 1;
        const c = k + PN;
        const d = c + 1;
        pouchIdx.push(a, c, b, b, c, d);
      }
    }
  }
  const pouchGeo = new THREE.BufferGeometry();
  pouchGeo.setAttribute('position', new THREE.BufferAttribute(pouchPos, 3));
  pouchGeo.setAttribute('color', new THREE.BufferAttribute(pouchCol, 3));
  pouchGeo.setAttribute('uv', new THREE.BufferAttribute(pouchUv, 2));
  pouchGeo.setIndex(pouchIdx);
  const pouch = mesh(pouchGeo, mats.pouch);
  pouch.frustumCulled = false;
  jaw.add(pouch);

  function updatePouch(sag, sway, fishU, fishAmp) {
    for (let i = 0; i < PM; i++) {
      const u = i / (PM - 1);
      const w = wr(u);
      const y = yr(u);
      const fb = fishAmp * Math.exp(-Math.pow((u - fishU) / 0.16, 2));
      const d = 0.005 + sag * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.7)), 0.85) + fb;
      for (let j = 0; j < PN; j++) {
        const th = (Math.PI * j) / (PN - 1);
        const sn = Math.sin(th);
        const cs = Math.cos(th);
        const ww = w * (1 + 0.3 * sn * (0.4 + fb * 5));
        const k = (i * PN + j) * 3;
        pouchPos[k] = Lb * u;
        pouchPos[k + 1] = y - sn * d;
        pouchPos[k + 2] = -cs * ww + sway * sn * d * 1.4;
      }
    }
    pouchGeo.attributes.position.needsUpdate = true;
    pouchGeo.computeVertexNormals();
  }

  // ---- 翅膀（当手臂用）----
  const unitFeather = featherGeometry({ length: 1, width: 1, curl: 0.1, cup: 0.1, nu: 8, nv: 3, widest: 0.62 });
  const feathers = [];
  const arms = [];
  for (const s of [1, -1]) {
    const upper = mesh(limbGeometry(L1, 0.04, 0.036, { flat: 1.25 }), mats.plain);
    const fore = mesh(limbGeometry(L2, 0.036, 0.026, { flat: 1.3 }), mats.plain);
    const hand = new THREE.Group();
    const wrist = mesh(new THREE.SphereGeometry(0.025, 14, 10), mats.plain);
    wrist.scale.set(1.6, 0.8, 1.0);
    wrist.position.set(-0.014, 0.018, 0);
    hand.add(wrist);
    hand.add(buildFingers(mats, s));
    root.add(upper, fore, hand);
    const list = [];
    for (let i = 0; i < 6; i++) list.push({ bone: 0, kind: 0, t: 0.06 + i * 0.185, len: 0.26 + i * 0.01, wid: 0.09, mesh: 'white', ph: i * 1.3 + s });
    for (let i = 0; i < 10; i++) list.push({ bone: 1, kind: 0, t: i * 0.105, len: 0.31 - i * 0.006, wid: 0.085, mesh: i >= 5 ? 'tip' : 'white', ph: i * 0.9 + s * 2 });
    for (let i = 0; i < 6; i++) list.push({ bone: 0, kind: 1, t: 0.04 + i * 0.17, len: 0.13 + ((i * 7) % 3) * 0.012, wid: 0.085, mesh: 'cov', ph: i * 0.7 + s });
    for (let i = 0; i < 9; i++) list.push({ bone: 1, kind: 1, t: 0.03 + i * 0.115, len: 0.115 + ((i * 5) % 3) * 0.012, wid: 0.082, mesh: 'cov', ph: i * 0.5 + s * 3 });
    for (let i = 0; i < 4; i++) list.push({ bone: 0, kind: 2, t: i / 3, len: 0.17 - i * 0.012, wid: 0.09, mesh: 'cov', ph: i * 1.1 + s });
    for (const f of list) feathers.push({ ...f, s });
    arms.push({ s, upper, fore, hand });
  }
  const inst = {
    white: new THREE.InstancedMesh(unitFeather, mats.flightWhite, feathers.filter((f) => f.mesh === 'white').length),
    tip: new THREE.InstancedMesh(unitFeather, mats.flightTip, feathers.filter((f) => f.mesh === 'tip').length),
    cov: new THREE.InstancedMesh(unitFeather, mats.plainDS, feathers.filter((f) => f.mesh === 'cov').length),
  };
  for (const im of Object.values(inst)) {
    im.castShadow = true;
    im.receiveShadow = true;
    im.frustumCulled = false;
    root.add(im);
  }
  const slotN = { white: 0, tip: 0, cov: 0 };
  for (const f of feathers) f.slot = slotN[f.mesh]++;

  // ---- 腿 ----
  const legs = [];
  for (const s of [1, -1]) {
    const thigh = mesh(limbGeometry(T1, 0.08, 0.038), mats.plain);
    const shin = mesh(limbGeometry(T2, 0.021, 0.015), mats.leg);
    const knee = mesh(new THREE.SphereGeometry(0.0245, 12, 10), mats.leg);
    const foot = buildFoot(mats, s);
    root.add(thigh, shin, knee, foot);
    legs.push({ s, thigh, shin, knee, foot });
  }

  // ---- 状态 ----
  const sp = {
    pouch: new Spring(160, 6.5, 0.04),
    sway: new Spring(120, 7, 0),
    tail: new Spring(90, 6, 0),
    headX: new Spring(60, 11, 0),
    headY: new Spring(60, 11, 0),
  };
  const st = { blinkT: 2, blink: 0, blink2: 0, lastPh: 0 };
  const _c = V(0, 0, 0);
  const _a = V(0, 0, 0);
  const _b = V(0, 0, 0);
  const _m = V(0, 0, 0);
  const _e = V(0, 0, 0);
  const _t = V(0, 0, 0);
  const _pole = V(0, 0, 0);
  const _w = V(0, 0, 0);
  const _p = V(0, 0, 0);
  const _n = V(0, 0, 0);
  const _d = V(0, 0, 0);
  const _q = new THREE.Quaternion();
  const _s = V(0, 0, 0);
  const _mat = new THREE.Matrix4();
  const bodyInv = new THREE.Matrix4();
  const P0 = V(0, 0, 0);
  const P1 = V(0, 0, 0);
  const P2 = V(0, 0, 0);
  const P3 = V(0, 0, 0);
  const headO = V(0, 0, 0);
  const bodyAxis = V(1, 0, 0);

  const toRig = (x, y, z, out) => out.set(x, y, z).applyMatrix4(body.matrix);

  function update(dt, time, env = {}) {
    const crank = env.crankAngle || 0;
    const speed = env.speed ?? 4.6;
    const ph = -crank;
    const amp = clamp(speed / 4.6, 0.25, 1.7);
    const wind = clamp(speed / 6, 0, 1.6);

    // 躯干：随踏频左右摆动 + 轻微起伏
    const rock = 0.034 * Math.cos(ph) * amp + (env.rollAdd || 0);
    const yaw = 0.02 * Math.sin(ph) * amp;
    const pitch = pitch0 + 0.012 * Math.sin(ph * 2) * amp + (env.pitchAdd || 0);
    body.rotation.set(rock, yaw, pitch);
    _c.copy(contactLocal).applyEuler(body.rotation);
    body.position.copy(bike.P.saddleTop).sub(_c);
    body.position.y += 0.004 * Math.sin(ph * 2 + 0.6) * amp + (env.lift || 0);
    body.updateMatrix();
    bodyAxis.setFromMatrixColumn(body.matrix, 0);

    tail.rotation.z = sp.tail.step(dt, 0) + 0.05 * Math.sin(time * 3.1) * wind;
    tail.rotation.y = 0.04 * Math.sin(time * 2.3) * wind;

    // 头：位置稳定（鸟类特性），只做小幅点动
    headO.set(headHome.x, headHome.y, headHome.z);
    const hx = sp.headX.step(dt, 0.014 * Math.sin(ph * 2 + 0.8) * amp + (env.headX || 0));
    const hy = sp.headY.step(dt, 0.006 * Math.sin(ph * 2) * amp + (env.headY || 0));
    head.position.set(headO.x + hx, headO.y + hy, headO.z + (env.headZ || 0));
    const lookYaw = (env.lookYaw || 0) + 0.07 * noise1(time * 0.31) + 0.03 * noise1(time * 0.9 + 7);
    const lookPitch = (env.lookPitch || 0) + 0.03 * noise1(time * 0.43 + 3);
    head.rotation.set(0.03 * Math.sin(ph) * amp, lookYaw, -rad(11) + lookPitch + 0.02 * Math.sin(ph * 2 + 1.4) * amp);
    head.updateMatrix();

    // 颈：三次贝塞尔
    toRig(neckBaseL.x, neckBaseL.y, neckBaseL.z, P0);
    P3.set(-0.022, -0.026, 0).applyMatrix4(head.matrix);
    P1.copy(P0).addScaledVector(bodyAxis, 0.1).add(V(0, 0.1, 0));
    P2.copy(P3).add(V(-0.13, -0.09, 0));
    const bulgeU = env.gulpU ?? -1;
    const bulgeA = env.gulpA || 0;
    for (let i = 0; i < neck.M; i++) {
      const t = i / (neck.M - 1);
      const u = 1 - t;
      const a = u * u * u;
      const b = 3 * u * u * t;
      const c = 3 * u * t * t;
      const d = t * t * t;
      _p.set(
        a * P0.x + b * P1.x + c * P2.x + d * P3.x,
        a * P0.y + b * P1.y + c * P2.y + d * P3.y,
        a * P0.z + b * P1.z + c * P2.z + d * P3.z
      );
      _d.set(
        3 * u * u * (P1.x - P0.x) + 6 * u * t * (P2.x - P1.x) + 3 * t * t * (P3.x - P2.x),
        3 * u * u * (P1.y - P0.y) + 6 * u * t * (P2.y - P1.y) + 3 * t * t * (P3.y - P2.y),
        3 * u * u * (P1.z - P0.z) + 6 * u * t * (P2.z - P1.z) + 3 * t * t * (P3.z - P2.z)
      ).normalize();
      _n.crossVectors(Z, _d).normalize(); // 颈的“前”方向
      _b.crossVectors(_d, _n); // 颈的“右”方向
      let r = neckR(t);
      // 吞咽鼓包：偏向前侧（喉部），更像一条鱼沿脖子往下滑
      const lump = bulgeA > 0 ? bulgeA * Math.exp(-Math.pow((t - bulgeU) / 0.105, 2)) : 0;
      for (let j = 0; j <= neck.N; j++) {
        const an = (j / neck.N) * TAU;
        const ca = Math.cos(an);
        const rr = r + lump * (0.88 + 0.42 * ca);
        const cs = ca * rr;
        const sn = Math.sin(an) * rr;
        _t.set(_p.x + _n.x * cs + _b.x * sn, _p.y + _n.y * cs + _b.y * sn, _p.z + _n.z * cs + _b.z * sn);
        neck.set(i, j, _t);
      }
    }
    neck.commit();

    // 围巾：颈圈贴合颈部，飘带做 verlet 模拟
    bodyInv.copy(body.matrix).invert();
    {
      const t = 0.2;
      const u = 1 - t;
      const a = u * u * u;
      const b = 3 * u * u * t;
      const c = 3 * u * t * t;
      const d = t * t * t;
      _p.set(
        a * P0.x + b * P1.x + c * P2.x + d * P3.x,
        a * P0.y + b * P1.y + c * P2.y + d * P3.y,
        a * P0.z + b * P1.z + c * P2.z + d * P3.z
      );
      _d.set(
        3 * u * u * (P1.x - P0.x) + 6 * u * t * (P2.x - P1.x) + 3 * t * t * (P3.x - P2.x),
        3 * u * u * (P1.y - P0.y) + 6 * u * t * (P2.y - P1.y) + 3 * t * t * (P3.y - P2.y),
        3 * u * u * (P1.z - P0.z) + 6 * u * t * (P2.z - P1.z) + 3 * t * t * (P3.z - P2.z)
      ).normalize();
      _n.crossVectors(Z, _d).normalize();
      _b.crossVectors(_d, _n);
      const rr = neckR(t);
      _mat.makeBasis(_b, _d, _n);
      band.quaternion.setFromRotationMatrix(_mat);
      band.position.copy(_p);
      band.scale.setScalar(rr);
      knot.position.copy(_p).addScaledVector(_n, rr * 1.05 + 0.014);
      knot.quaternion.copy(band.quaternion);
    }
    const accY = env.accY || 0;
    for (const tail of tails) {
      const n = tail.nodes;
      const q = tail.prev;
      const side = tail.k ? 1 : -1;
      if (!tail.init) {
        for (let i = 0; i < NT; i++) {
          n[i].copy(knot.position).add(V(-i * SEG * 0.6, -i * SEG * 0.75, side * i * 0.004));
          q[i].copy(n[i]);
        }
        tail.init = true;
      }
      const sub = Math.max(1, Math.ceil(dt / (1 / 120)));
      const h = dt / sub;
      const kd = 9;
      for (let s = 0; s < sub; s++) {
        const tt = time + s * h;
        n[0].copy(knot.position);
        for (let i = 1; i < NT; i++) {
          const p = n[i];
          const o = q[i];
          const vx = p.x - o.x;
          const vy = p.y - o.y;
          const vz = p.z - o.z;
          o.copy(p);
          const w = i / (NT - 1);
          const ay = 2.6 * Math.sin(tt * 8.3 - i * 0.8) * wind * w;
          const az = 2.8 * Math.sin(tt * 6.1 - i * 0.6 + 1 + tail.k * 2.2) * wind * w + side * 0.9 * w;
          p.x += vx * (1 - kd * h) + kd * (-speed * 0.95) * h * h;
          p.y += vy * (1 - kd * h) + (kd * ay - 9.8 - accY) * h * h;
          p.z += vz * (1 - kd * h) + kd * az * h * h;
        }
        for (let it = 0; it < 3; it++) {
          for (let i = 1; i < NT; i++) {
            _t.subVectors(n[i], n[i - 1]);
            const L = _t.length() || 1e-6;
            n[i].copy(n[i - 1]).addScaledVector(_t, SEG / L);
          }
        }
        // 与身体的简单碰撞（椭球近似）
        for (let i = 1; i < NT; i++) {
          _c.copy(n[i]).applyMatrix4(bodyInv);
          const ex = (_c.x - 0.02) / 0.37;
          const ey = _c.y / 0.27;
          const ez = _c.z / 0.27;
          const k = ex * ex + ey * ey + ez * ez;
          if (k < 1 && k > 1e-6) {
            const sc = 1 / Math.sqrt(k);
            _c.set(0.02 + (_c.x - 0.02) * sc, _c.y * sc, _c.z * sc);
            n[i].copy(_c).applyMatrix4(body.matrix);
          }
        }
      }
      const pos = tail.pos;
      for (let i = 0; i < NT; i++) {
        _d.subVectors(n[Math.min(NT - 1, i + 1)], n[Math.max(0, i - 1)]).normalize();
        _t.crossVectors(_d, Y);
        if (_t.lengthSq() < 1e-4) _t.set(0, 0, 1);
        _t.normalize();
        _w.crossVectors(_t, _d);
        const tw = 0.55 * Math.sin(time * 6 + i * 0.7 + tail.k * 2) * wind;
        _w.multiplyScalar(Math.cos(tw)).addScaledVector(_t, Math.sin(tw));
        const hw = (TW / 2) * (i === 0 ? 0.6 : 1);
        const o = i * 6;
        pos[o] = n[i].x - _w.x * hw;
        pos[o + 1] = n[i].y - _w.y * hw;
        pos[o + 2] = n[i].z - _w.z * hw;
        pos[o + 3] = n[i].x + _w.x * hw;
        pos[o + 4] = n[i].y + _w.y * hw;
        pos[o + 5] = n[i].z + _w.z * hw;
      }
      tail.g.attributes.position.needsUpdate = true;
      tail.g.computeVertexNormals();
    }

    // 喉囊：弹簧下垂 + 侧向晃动
    const sagT = 0.052 + 0.012 * amp + (env.sagAdd || 0);
    sp.pouch.kick(-(hy - (st.lastHy || 0)) * 30);
    st.lastHy = hy;
    const sag = clamp(sp.pouch.step(dt, sagT), 0.008, 0.2);
    const sway = sp.sway.step(dt, -rock * 0.5) + 0.05 * Math.sin(time * 5.3) * amp;
    updatePouch(sag, sway, env.fishU ?? 0.35, env.fishA || 0);
    jaw.rotation.z = -(env.mouth || 0) * rad(26);

    // 眨眼
    st.blinkT -= dt;
    if (st.blinkT <= 0) {
      st.blinkT = 2.2 + Math.random() * 3.2;
      st.blink = 1;
      st.blink2 = Math.random() < 0.25 ? 0.22 : 0;
    }
    st.blink = Math.max(0, st.blink - dt * 7.5);
    let lidK = Math.sin(Math.min(1, st.blink) * Math.PI);
    if (st.blink2 > 0) {
      st.blink2 -= dt;
      lidK = Math.max(lidK, Math.sin(clamp((0.22 - st.blink2) / 0.22, 0, 1) * Math.PI) * 0.9);
    }
    lidK = Math.max(lidK, env.blink || 0);
    for (const l of lids) l.lid.rotation.x = l.s * (rad(-40) + lidK * rad(125));

    crest.rotation.z = 0.1 * Math.sin(time * 9.0) * wind + 0.05 * Math.sin(time * 14.3) * wind;

    // 腿：髋 → 踝（踏板上方）两段 IK
    for (const leg of legs) {
      const s = leg.s;
      toRig(hipL.x, hipL.y, s * hipL.z, _a);
      bike.pedalPos(s, _t);
      const pp = bike.pedalPitch(s);
      _b.copy(ankleOff).applyAxisAngle(Z, pp).add(_t);
      _pole.set(1, 0.22, s * 0.2);
      solveTwoBone(_a, _b, T1, T2, _pole, _m, _e);
      orientLimb(leg.thigh, _a, _m, Z);
      orientLimb(leg.shin, _m, _e, Z);
      leg.knee.position.copy(_m);
      leg.foot.position.copy(_e);
      leg.foot.rotation.z = pp;
    }

    // 翅膀：肩 → 腕（握把）两段 IK
    for (const arm of arms) {
      const s = arm.s;
      toRig(shoulderL.x, shoulderL.y, s * shoulderL.z, _a);
      bike.gripPos(s, _w);
      _w.x -= 0.028;
      _w.y += 0.03;
      _pole.set(-1, -0.35, s * 0.3);
      solveTwoBone(_a, _w, L1, L2, _pole, _m, _e);
      orientLimb(arm.upper, _a, _m, Z);
      orientLimb(arm.fore, _m, _e, Z);
      bike.gripAxis(_d);
      _d.negate();
      basisQuat(_d, Y, arm.hand.quaternion);
      arm.hand.position.copy(_w).add(V(0.028, -0.03, 0));

      for (const f of feathers) {
        if (f.s !== s) continue;
        const A = f.bone === 0 ? _a : _m;
        const B = f.bone === 0 ? _m : _e;
        _p.lerpVectors(A, B, f.t);
        const rad = f.bone === 0 ? lerp(0.04, 0.036, f.t) : lerp(0.036, 0.026, f.t);
        _p.z += s * (rad + (f.kind === 1 ? 0.009 : 0.003));
        if (f.kind === 2) {
          // 肩羽：盖住肩关节
          _p.copy(_a);
          _p.z += s * 0.045;
          _p.y += 0.03 - f.t * 0.035;
          _d.set(-0.85, -0.12 - f.t * 0.5, -s * 0.04).normalize();
        } else if (f.kind === 1) {
          // 覆羽：贴着臂骨指向肘部
          _d.subVectors(B, A).normalize();
          _d.y -= 0.28;
          _d.z += s * 0.03;
          _d.normalize();
        } else {
          // 飞羽：朝尾部展开成扇面
          const fan = (f.t - 0.5) * 0.5;
          if (f.bone === 0) _d.set(-0.8, -0.6, -s * 0.12);
          else _d.set(-0.95, -0.3, -s * 0.14);
          const c = Math.cos(fan);
          const sn = Math.sin(fan) * s;
          const x = _d.x * c - _d.y * sn;
          const y = _d.x * sn + _d.y * c;
          _d.x = x;
          _d.y = y;
          _d.normalize();
        }
        _n.set(0.1, 0.22, s);
        const fl = Math.sin(time * 10 + f.ph) * 0.045 * wind + Math.sin(time * 3.3 + f.ph * 2) * 0.025;
        _t.crossVectors(_n, _d).normalize();
        _d.addScaledVector(_t, fl).normalize();
        // 侧倾：相邻羽片像瓦片一样叠放，避免共面闪烁
        const tilt = f.kind === 0 ? 0.22 : 0.14;
        _t.crossVectors(_d, _n).normalize();
        _n.multiplyScalar(Math.cos(tilt)).addScaledVector(_t, Math.sin(tilt) * s).normalize();
        basisQuat(_d, _n, _q);
        _s.set(f.len, f.len, f.wid);
        _mat.compose(_p, _q, _s);
        inst[f.mesh].setMatrixAt(f.slot, _mat);
      }
    }
    for (const im of Object.values(inst)) im.instanceMatrix.needsUpdate = true;
  }

  return {
    root,
    body,
    head,
    jaw,
    mats,
    update,
    // 嘴部/喉囊在世界中的位置（抛鱼用）
    mouthPos(out) {
      return out.set(0.2, -0.02, 0).applyMatrix4(head.matrix);
    },
    headPos(out) {
      return out.copy(head.position);
    },
  };
}
