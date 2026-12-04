// fish.js — 小鱼：车篮里的战利品，也用于抛接动画。
import * as THREE from 'three';
import { smoothstep, ring, loftGeometry, featherGeometry, mesh } from './util.js';

const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

export function createFish({ length = 0.17, tint = 0x5f8fb3 } = {}) {
  const L = length;
  const H = L * 0.25;
  const W = L * 0.115;
  const N = 12;
  const M = 14;
  const p = Math.log(0.5) / Math.log(0.62);
  const rings = [];
  for (let i = 0; i <= M; i++) {
    const u = i / M;
    const k = Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(u, p))), 0.72);
    rings.push(ring(new THREE.Vector3((u - 0.5) * L * 0.8, 0, 0), Y, Z, Math.max(1e-4, H * k), Math.max(1e-4, W * k), N));
  }
  const body = loftGeometry(rings);
  const nor = body.attributes.normal;
  const col = new Float32Array(nor.count * 3);
  const back = new THREE.Color(tint);
  const belly = new THREE.Color(0xeef2f3);
  const c = new THREE.Color();
  for (let i = 0; i < nor.count; i++) {
    c.copy(belly).lerp(back, smoothstep(-0.3, 0.6, nor.getY(i)));
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  body.setAttribute('color', new THREE.BufferAttribute(col, 3));

  const skin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.35 });
  const finMat = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.5, side: THREE.DoubleSide });
  const group = new THREE.Group();
  group.add(mesh(body, skin));

  const tail = new THREE.Group();
  tail.position.set(-L * 0.39, 0, 0);
  const tg = featherGeometry({ length: L * 0.3, width: L * 0.36, curl: 0, cup: 0, widest: 0.82, tip: 0.4, nu: 6, nv: 3 });
  tg.rotateX(Math.PI / 2);
  tg.rotateY(Math.PI);
  tail.add(mesh(tg, finMat));
  group.add(tail);

  const dg = featherGeometry({ length: L * 0.22, width: L * 0.12, curl: 0, cup: 0, widest: 0.4, tip: 0.6, nu: 5, nv: 2 });
  dg.rotateX(Math.PI / 2);
  dg.rotateY(Math.PI);
  const dorsal = mesh(dg, finMat);
  dorsal.position.set(L * 0.06, H * 0.86, 0);
  group.add(dorsal);

  const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 });
  const black = new THREE.MeshStandardMaterial({ color: 0x101010, roughness: 0.2 });
  for (const s of [-1, 1]) {
    const e = mesh(new THREE.SphereGeometry(L * 0.03, 10, 8), white, { cast: false });
    e.position.set(L * 0.27, L * 0.025, s * W * 0.5);
    const pu = mesh(new THREE.SphereGeometry(L * 0.018, 8, 6), black, { cast: false });
    pu.position.set(L * 0.275, L * 0.025, s * (W * 0.5 + L * 0.017));
    group.add(e, pu);
  }
  return { group, tail, length: L };
}
