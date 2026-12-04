// fx.js — 互动与特效：抛鱼喂食、风速线。
import * as THREE from 'three';
import { createFish } from './fish.js';
import { clamp, lerp, smoothstep } from './util.js';

export function createFX({ rig, bike, pelican, audio }) {
  const fish = createFish({ length: 0.175 });
  fish.group.visible = false;
  rig.add(fish.group);
  const slot = bike.basket.fish[0];
  slot.pop = 0;
  const feed = { t: -1, caught: false, respawn: 0 };
  const _a = new THREE.Vector3();
  const _b = new THREE.Vector3();

  // 风速线：高速时身边掠过的细线（rig 空间，随车速向后流动）
  const N = 28;
  const linePos = new Float32Array(N * 6);
  const lineCol = new Float32Array(N * 6);
  const streaks = [];
  for (let i = 0; i < N; i++) streaks.push({ x: 0, y: 0, z: 0, life: 0, max: 1 });
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
  lg.setAttribute('color', new THREE.BufferAttribute(lineCol, 3));
  const lines = new THREE.LineSegments(
    lg,
    new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })
  );
  lines.frustumCulled = false;
  rig.add(lines);

  function startFeed() {
    if (feed.t >= 0) return false;
    feed.t = 0;
    feed.caught = false;
    slot.group.visible = false;
    fish.group.visible = true;
    return true;
  }

  function update(dt, time, speed, env) {
    let mouth = 0;
    let lookPitch = 0;
    let headY = 0;
    let fishU = 0.3;
    let fishA = 0;
    let gulpU = -1;
    let gulpA = 0;
    let sagAdd = 0;
    if (feed.t >= 0) {
      feed.t += dt;
      const t = feed.t;
      const u = clamp((t - 0.25) / 0.75, 0, 1);
      mouth = smoothstep(0.05, 0.3, t) * (1 - smoothstep(1.0, 1.14, t));
      lookPitch = 0.42 * smoothstep(0.0, 0.5, t) * (1 - smoothstep(1.05, 1.5, t));
      if (t < 1.0) {
        bike.basketPos(_a);
        _a.y += 0.06;
        pelican.mouthPos(_b);
        const e = u * u * (3 - 2 * u);
        fish.group.position.lerpVectors(_a, _b, e);
        fish.group.position.y += 0.3 * 4 * u * (1 - u);
        fish.group.rotation.set(time * 9, 0.4, lerp(-1.2, -0.2, u) + Math.sin(time * 14) * 0.3);
        fish.tail.rotation.y = Math.sin(time * 30) * 0.6;
      } else {
        fish.group.visible = false;
        if (!feed.caught) {
          feed.caught = true;
          audio.gulp();
        }
      }
      // 鱼先落进喉囊，再沿脖子咽下
      const g = clamp((t - 1.0) / 0.9, 0, 1);
      fishA = 0.05 * (1 - smoothstep(0.0, 0.35, g));
      fishU = lerp(0.3, 0.0, smoothstep(0.0, 0.35, g));
      if (g > 0.2) {
        gulpU = lerp(0.02, 1.0, smoothstep(0.2, 1.0, g));
        gulpA = 0.046 * Math.sqrt(Math.sin(Math.PI * clamp((g - 0.2) / 0.8, 0, 1)));
      }
      headY = -0.03 * Math.sin(Math.PI * clamp((t - 1.1) / 0.5, 0, 1));
      sagAdd = 0.02 * Math.sin(Math.PI * clamp((t - 1.0) / 0.4, 0, 1));
      if (t > 2.1) {
        feed.t = -1;
        feed.respawn = 3.5;
      }
    } else if (feed.respawn > 0) {
      feed.respawn -= dt;
      if (feed.respawn <= 0) {
        slot.group.visible = true;
        slot.pop = 1;
        audio.pop();
      }
    }
    if (slot.pop > 0) {
      slot.pop = Math.max(0, slot.pop - dt * 3);
      slot.group.scale.setScalar(1 - slot.pop * slot.pop);
    }
    env.mouth = mouth;
    env.lookPitch += lookPitch;
    env.headY += headY;
    env.fishU = fishU;
    env.fishA = fishA;
    env.gulpU = gulpU;
    env.gulpA = gulpA;
    env.sagAdd += sagAdd;

    // 风速线
    const k = smoothstep(5.5, 9.5, speed);
    for (let i = 0; i < N; i++) {
      const s = streaks[i];
      if (s.life <= 0) {
        if (k > 0.02 && Math.random() < dt * 14 * k) {
          s.life = s.max = 0.7 + Math.random() * 0.6;
          s.x = 3 + Math.random() * 8;
          s.y = 0.2 + Math.random() * 2.2;
          s.z = (Math.random() < 0.5 ? -1 : 1) * (0.8 + Math.random() * 2.4);
        }
        const o = i * 6;
        lineCol[o] = lineCol[o + 1] = lineCol[o + 2] = lineCol[o + 3] = lineCol[o + 4] = lineCol[o + 5] = 0;
        continue;
      }
      s.life -= dt;
      s.x -= speed * 1.25 * dt;
      const a = Math.sin(Math.PI * clamp(s.life / s.max, 0, 1)) * k * 0.32;
      const len = 0.35 + speed * 0.1;
      const o = i * 6;
      linePos[o] = s.x;
      linePos[o + 1] = s.y;
      linePos[o + 2] = s.z;
      linePos[o + 3] = s.x + len;
      linePos[o + 4] = s.y;
      linePos[o + 5] = s.z;
      lineCol[o] = lineCol[o + 1] = lineCol[o + 2] = 0;
      lineCol[o + 3] = lineCol[o + 4] = lineCol[o + 5] = a;
    }
    lg.attributes.position.needsUpdate = true;
    lg.attributes.color.needsUpdate = true;
  }

  return { startFeed, update, get feeding() { return feed.t >= 0; } };
}
