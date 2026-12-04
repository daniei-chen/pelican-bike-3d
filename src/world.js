// 鹈鸪骑单车 —— 环境模块：岛屿、海面、公路、天空与昼夜、植被、地标与道具、野生生物。
// 入口：createWorld({ renderer, scene, quality })，返回 { group, road, setTimeOfDay, update, sun, dispose, debug }。
import * as THREE from 'three';
import { createWind, mulberry32 } from './world-util.js';
import { createRoad, buildRoadMeshes } from './world-road.js';
import { createHeightFn, createTerrain } from './world-terrain.js';
import { createSky } from './world-sky.js';
import { createDayCycle } from './world-daycycle.js';
import { planSites } from './world-sites.js';
import { createVegetation } from './world-vegetation.js';
import { createProps } from './world-props.js';
import { createWildlife } from './world-wildlife.js';

// 阴影正交视锥半宽（米），随相机到 focus 的距离分三档（带回滞，避免来回跳档）：
// 近景（跟拍）只覆盖骑手周围；远景相机把整个岛纳入，阴影中心同时移向岛心。
const SHADOW_LEVELS = [45, 90, 135];
const SHADOW_UP = [72, 175];
const SHADOW_DOWN = [56, 140];
const SHADOW_DISTANCE = 200;
const ENV_INTERVAL_MS = 140; // PMREM 重新生成的最小间隔
const UP = new THREE.Vector3(0, 1, 0);

export function createWorld({ renderer, scene, quality = 'high' }) {
  const high = quality !== 'low';
  const group = new THREE.Group();
  group.name = 'world';
  scene.add(group);
  // 记录调用方原有的场景状态，dispose() 时原样恢复
  const prevEnv = scene.environment;
  const prevEnvIntensity = scene.environmentIntensity;
  const prevFog = scene.fog;
  let disposed = false;

  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const wind = createWind();
  const road = createRoad();
  const hf = createHeightFn(road);
  const sky = createSky();
  group.add(sky.group);
  const terrain = createTerrain(road, hf, maxAniso);
  group.add(terrain.group);
  const roadMeshes = buildRoadMeshes(road, maxAniso);
  group.add(roadMeshes);
  const sites = planSites(road, hf);
  const rng = mulberry32(20240611);
  const ctx = { road, hf, sites, wind, rng, high, group, renderer, maxAniso };
  const vegetation = createVegetation(ctx);
  ctx.vegetation = vegetation;
  group.add(vegetation.group);
  const props = createProps(ctx);
  group.add(props.group);
  const wildlife = createWildlife(ctx);
  group.add(wildlife.group);

  // ---------- 灯光 ----------
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.name = 'sun';
  sun.castShadow = true;
  const mapSize = high ? 4096 : 2048;
  sun.shadow.mapSize.set(mapSize, mapSize);
  const sc = sun.shadow.camera;
  sc.near = 1;
  sc.far = SHADOW_DISTANCE * 2;
  sc.updateProjectionMatrix();
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.05;
  sun.shadow.radius = 2.5;
  group.add(sun);
  group.add(sun.target);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1);
  hemi.name = 'hemi';
  group.add(hemi);
  const fog = new THREE.FogExp2(0xffffff, 0.001);
  scene.fog = fog;

  // ---------- 环境贴图（由天空生成 PMREM） ----------
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = null;
  let envDirty = true;
  let envLast = -1e9;
  scene.environmentIntensity = 0.6;
  function regenEnv() {
    const rt = pmrem.fromScene(sky.envScene, 0, 0.1, 100, { size: 256 });
    scene.environment = rt.texture;
    if (envRT) envRT.dispose();
    envRT = rt;
    envDirty = false;
    envLast = performance.now();
  }

  // ---------- 昼夜 ----------
  const cycle = createDayCycle();
  const subsystems = [vegetation, props, wildlife];
  let state = cycle.state;

  function applyState(s) {
    const u = sky.uniforms;
    u.uZenith.value.copy(s.zenith);
    u.uHorizon.value.copy(s.horizon);
    u.uGlowColor.value.copy(s.glow);
    u.uGlowAmt.value = s.glowAmt;
    u.uSunDir.value.copy(s.sunDir);
    u.uSunColor.value.copy(s.sunColor);
    u.uSunDisc.value = s.sunDisc;
    u.uMoonDir.value.copy(s.moonDir);
    u.uMoonBright.value = s.moon;
    u.uEnvGround.value.copy(s.envGround);
    u.uEnvBoost.value = s.envBoost;
    sky.starUniforms.uAlpha.value = s.stars;
    const cu = sky.cloudUniforms;
    cu.uCloudLit.value.copy(s.cloudLit);
    cu.uCloudShade.value.copy(s.cloudShade);
    cu.uLightDir.value.copy(s.lightDir);
    scene.fog.color.copy(s.fog);
    scene.fog.density = s.fogDensity;
    hemi.color.copy(s.hemiSky);
    hemi.groundColor.copy(s.hemiGround);
    hemi.intensity = s.hemiInt;
    sun.color.copy(s.lightColor);
    sun.intensity = s.lightIntensity;
    const su = terrain.seaUniforms;
    su.uShallow.value.copy(s.seaShallow);
    su.uMid.value.copy(s.seaMid);
    su.uDeep.value.copy(s.seaDeep);
    su.uAmbient.value.copy(s.ambient);
    su.uLightColor.value.copy(s.seaLight);
    su.uLightDir.value.copy(s.lightDir);
    su.uFogDensity.value = s.fogDensity;
    su.uZenith.value.copy(s.zenith);
    su.uHorizon.value.copy(s.horizon);
    su.uGlowColor.value.copy(s.glow);
    su.uGlowAmt.value = s.glowAmt;
    su.uSunDir.value.copy(s.sunDir);
    su.uGlint.value = 1 - 0.45 * s.night;
    for (const sub of subsystems) if (sub.apply) sub.apply(s);
  }

  // ---------- 阴影视锥：跟随 focus，并按阴影贴图纹素对齐（移动时不闪烁） ----------
  const _lr = new THREE.Vector3(), _lu = new THREE.Vector3(), _f = new THREE.Vector3();
  const CENTER = new THREE.Vector3(0, 0, 0);
  let shadowLevel = -1;
  function setShadowLevel(level) {
    shadowLevel = level;
    const ext = SHADOW_LEVELS[level];
    sc.left = -ext;
    sc.right = ext;
    sc.top = ext;
    sc.bottom = -ext;
    sc.updateProjectionMatrix();
    vegetation.setShadowFade(ext * 0.58, ext * 1.07);
  }
  function updateShadowFrustum(focus) {
    const dir = state.lightDir;
    _lr.crossVectors(UP, dir).normalize();
    _lu.crossVectors(dir, _lr).normalize();
    const texel = (SHADOW_LEVELS[shadowLevel] * 2) / mapSize;
    const lx = focus.dot(_lr), ly = focus.dot(_lu);
    const sx = Math.round(lx / texel) * texel, sy = Math.round(ly / texel) * texel;
    _f.copy(focus).addScaledVector(_lr, sx - lx).addScaledVector(_lu, sy - ly);
    sun.target.position.copy(_f);
    sun.position.copy(_f).addScaledVector(dir, SHADOW_DISTANCE);
    sun.target.updateMatrixWorld();
    sun.updateMatrixWorld();
  }

  let clock = 0;
  let hour = 12;
  applyState(state);
  setShadowLevel(0);
  updateShadowFrustum(new THREE.Vector3(0, 0, 0));
  regenEnv();

  const api = {
    group,
    road: {
      length: road.length,
      width: road.width,
      sample: road.sample,
    },
    /** 0..24（小时，可为小数）。立即更新天空 / 灯光 / 雾 / 海色；环境贴图在 update() 里限频重建 */
    setTimeOfDay(h) {
      if (disposed) return hour;
      hour = ((h % 24) + 24) % 24;
      state = cycle.evaluate(hour);
      applyState(state);
      envDirty = true;
    },
    /** 每帧动画。focus = 骑行位置（Vector3）；camera 可选（让天穹 / 星空跟随相机） */
    update(dt, time, focus, camera) {
      if (disposed) return;
      if (time === undefined) time = (clock += dt || 0);
      else clock = time;
      wind.uTime.value = time;
      sky.starUniforms.uTime.value = time;
      terrain.seaUniforms.uTime.value = time;
      sky.cloudUniforms.uCloudOffset.value.set(wind.uWindDir.value.x * time * 2.4, wind.uWindDir.value.y * time * 2.4);
      if (camera) {
        sky.update(camera);
        sky.starUniforms.uScale.value = renderer.getPixelRatio();
      }
      if (focus) {
        let lv = shadowLevel;
        if (camera) {
          const d = camera.position.distanceTo(focus);
          if (lv < 2 && d > SHADOW_UP[lv]) lv++;
          else if (lv > 0 && d < SHADOW_DOWN[lv - 1]) lv--;
          if (lv !== shadowLevel) setShadowLevel(lv);
        }
        _f.copy(focus);
        if (shadowLevel === 2) _f.copy(CENTER);
        updateShadowFrustum(_f);
      }
      if (envDirty && performance.now() - envLast > ENV_INTERVAL_MS) regenEnv();
      for (const sub of subsystems) if (sub.update) sub.update(dt, time, focus, camera);
    },
    sun,
    dispose() {
      if (disposed) return;
      disposed = true;
      scene.remove(group);
      const seen = new Set();
      const disposeMat = (m) => {
        if (!m || seen.has(m)) return;
        seen.add(m);
        for (const key in m) {
          const v = m[key];
          if (v && v.isTexture && !seen.has(v)) {
            seen.add(v);
            v.dispose();
          }
        }
        if (m.uniforms) {
          for (const key in m.uniforms) {
            const v = m.uniforms[key] && m.uniforms[key].value;
            if (v && v.isTexture && !seen.has(v)) {
              seen.add(v);
              v.dispose();
            }
          }
        }
        m.dispose();
      };
      group.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          if (Array.isArray(o.material)) o.material.forEach(disposeMat);
          else disposeMat(o.material);
        }
        if (o.customDepthMaterial) disposeMat(o.customDepthMaterial);
        if (o.isInstancedMesh) o.dispose();
      });
      for (const sub of subsystems) if (sub.dispose) sub.dispose();
      sun.dispose(); // 释放阴影贴图
      sky.dispose();
      terrain.dispose();
      pmrem.dispose();
      if (envRT) envRT.dispose();
      if (scene.environment === (envRT && envRT.texture)) scene.environment = prevEnv;
      if (scene.environmentIntensity === 0.6) scene.environmentIntensity = prevEnvIntensity;
      if (scene.fog === fog) scene.fog = prevFog;
    },
    /** 调试信息（不在契约内）：渲染统计、净空检查等 */
    debug: {
      info() {
        const r = renderer.info;
        return {
          calls: r.render.calls,
          triangles: r.render.triangles,
          geometries: r.memory.geometries,
          textures: r.memory.textures,
          programs: r.programs ? r.programs.length : 0,
        };
      },
      road: {
        length: road.length,
        width: road.width,
        minRadius: road.minRadius,
        scale: road.scale,
      },
      clearance: Object.assign({}, vegetation.clearance, props.clearance),
      counts: vegetation.counts,
      landmarks: { lighthouse: sites.lighthouse, pier: new THREE.Vector3(sites.pier.x + sites.pier.dx * sites.pier.length * 0.6, 0, sites.pier.z + sites.pier.dz * sites.pier.length * 0.6), windmill: sites.windmill },
      subsystems,
      flowerPatches: vegetation.flowerPatches,
      jumpFish(x, z, time) {
        wildlife.triggerJump(x, z, time || 0);
      },
      terrainTriangles: terrain.triangles,
      triangles: vegetation.triangles + terrain.triangles,
    },
  };
  return api;
}
