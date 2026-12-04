// 地形：岛屿高度函数、草地 / 沙滩顶点色地形网格、岸线高度图、带波浪与浪花的海面。
import * as THREE from 'three';
import { TAU, C, clamp, lerp, smoothstep, fbm2, vnoise3 } from './world-util.js';
import { makeGroundDetailTexture, makeSeaNoiseTexture } from './world-textures.js';
import { SKY_GLSL } from './world-sky.js';

export const SEA_Y = -0.45;
export const MAP_SIZE = 360; // 高度图覆盖的方形边长（米）

const BEACH_START = 0.87; // 归一化半径：草地向沙滩过渡

function coastProfile(rho) {
  if (rho <= BEACH_START) return 0;
  if (rho <= 1.0) return SEA_Y * Math.pow((rho - BEACH_START) / (1 - BEACH_START), 1.15);
  const d = rho - 1;
  return Math.max(SEA_Y - 14 * d - 40 * d * d, -9);
}

/** 高度函数：heightAt(x, z, noRoad) → 米。noRoad=true 时不查公路距离（给海面高度图用） */
export function createHeightFn(road) {
  const hills = [
    { x: -24, z: 24, h: 7.2, r: 19 }, // 风车小丘（西南）
    { x: 23, z: -19, h: 4.4, r: 14 }, // 东北小丘
    { x: 4, z: 2, h: 1.6, r: 16 },
  ];
  function hillsAt(x, z) {
    let hh = 0;
    for (const hl of hills) {
      const dx = x - hl.x, dz = z - hl.z;
      hh += hl.h * Math.exp(-(dx * dx + dz * dz) / (2 * hl.r * hl.r));
    }
    hh += (fbm2(x * 0.03 + 7.1, z * 0.03 - 3.3, 3, 7) - 0.42) * 2.4;
    return Math.max(hh, 0);
  }
  function rhoAt(x, z) {
    return Math.hypot(x, z) / road.shoreRadius(Math.atan2(z, x));
  }
  function heightAt(x, z, noRoad) {
    const rho = rhoAt(x, z);
    let h = coastProfile(rho);
    if (rho < 0.9) {
      let hh = hillsAt(x, z);
      if (noRoad) hh *= smoothstep(0.88, 0.76, rho);
      else hh *= smoothstep(5, 26, road.distanceTo(x, z));
      h += hh;
    }
    return h;
  }
  return { heightAt, rhoAt, hills };
}

const G_DARK = C('#4a9432'), G_LIGHT = C('#7dbb42'), G_DRY = C('#a9b85c');
const SAND = C('#f3e2b6'), SAND_WET = C('#cdb48a'), SAND_DEEP = C('#d2c294');

export function createTerrain(road, hf, maxAniso) {
  const group = new THREE.Group();
  group.name = 'terrain';

  // ---------- 地形网格 ----------
  const SIZE = MAP_SIZE, SEG = 184;
  const cell = SIZE / SEG;
  const V = SEG + 1;
  const pos = new Float32Array(V * V * 3), col = new Float32Array(V * V * 3), uv = new Float32Array(V * V * 2);
  const hts = new Float32Array(V * V);
  const dr = new Float32Array(V * V); // 到公路中心线的距离
  const tmp = new THREE.Color(), g = new THREE.Color();
  for (let j = 0; j < V; j++) {
    for (let i = 0; i < V; i++) {
      const x = -SIZE / 2 + i * cell, z = -SIZE / 2 + j * cell;
      const k = j * V + i;
      const d = road.distanceTo(x, z);
      let h = hf.heightAt(x, z);
      if (d < 2.1) h -= 0.3 * (1 - smoothstep(1.5, 2.1, d)); // 路基槽：避免路面与地面在远处深度冲突
      hts[k] = h;
      dr[k] = d;
      pos[k * 3] = x;
      pos[k * 3 + 1] = h;
      pos[k * 3 + 2] = z;
      uv[k * 2] = x / 6;
      uv[k * 2 + 1] = z / 6;
      // 顶点色
      const rho = hf.rhoAt(x, z);
      const n1 = fbm2(x * 0.028 + 3.1, z * 0.028 + 9.7, 3, 11);
      const n2 = fbm2(x * 0.11, z * 0.11, 2, 23);
      g.lerpColors(G_DARK, G_LIGHT, clamp(n1 * 1.25 - 0.1 + (n2 - 0.5) * 0.15, 0, 1));
      const dry = smoothstep(0.6, 0.9, rho) * 0.55 + smoothstep(0.55, 0.8, n1) * 0.25;
      g.lerp(G_DRY, clamp(dry, 0, 0.7));
      const t = (rho - BEACH_START) / (1 - BEACH_START) + (n2 - 0.5) * 0.1;
      const sandy = smoothstep(0.0, 0.1, t);
      tmp.copy(SAND).lerp(SAND_WET, smoothstep(SEA_Y + 0.2, SEA_Y + 0.02, h));
      tmp.lerp(SAND_DEEP, smoothstep(SEA_Y, -3, h));
      g.lerp(tmp, sandy);
      col[k * 3] = g.r;
      col[k * 3 + 1] = g.g;
      col[k * 3 + 2] = g.b;
    }
  }
  const idx = [];
  for (let j = 0; j < SEG; j++) {
    for (let i = 0; i < SEG; i++) {
      const a = j * V + i, b = a + 1, c = a + V, d = c + 1;
      if (hts[a] < -3.5 && hts[b] < -3.5 && hts[c] < -3.5 && hts[d] < -3.5) continue; // 深水下不可见
      idx.push(a, c, b, b, c, d);
    }
  }
  const tGeo = new THREE.BufferGeometry();
  tGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  tGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  tGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  tGeo.setIndex(idx);
  tGeo.computeVertexNormals();
  // 路基槽的斜面三角形只藏在路肩下面：把公路附近的法线统一朝上，避免透过路肩渐隐带看到折面明暗
  {
    const tn = tGeo.attributes.normal;
    for (let k = 0; k < V * V; k++) if (dr[k] < 4.6) tn.setXYZ(k, 0, 1, 0);
  }
  const detail = makeGroundDetailTexture(maxAniso);
  const tMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: detail, roughness: 0.94, metalness: 0 });
  const terrain = new THREE.Mesh(tGeo, tMat);
  terrain.name = 'terrain';
  terrain.receiveShadow = true;
  terrain.castShadow = true;
  group.add(terrain);

  // ---------- 岸线高度图（海面着色器用） ----------
  const HM = 256;
  const hm = new Uint16Array(HM * HM);
  for (let j = 0; j < HM; j++) {
    for (let i = 0; i < HM; i++) {
      const x = -SIZE / 2 + ((i + 0.5) / HM) * SIZE, z = -SIZE / 2 + ((j + 0.5) / HM) * SIZE;
      hm[j * HM + i] = THREE.DataUtils.toHalfFloat(clamp(hf.heightAt(x, z, true), -9, 2));
    }
  }
  const heightMap = new THREE.DataTexture(hm, HM, HM, THREE.RedFormat, THREE.HalfFloatType);
  heightMap.minFilter = heightMap.magFilter = THREE.LinearFilter;
  heightMap.wrapS = heightMap.wrapT = THREE.ClampToEdgeWrapping;
  heightMap.needsUpdate = true;

  // ---------- 海面 ----------
  const radii = [];
  for (let r = 34; r < 3600; r *= 1.05) radii.push(r);
  radii.push(3600);
  const AS = 180;
  const R = radii.length;
  const sp = new Float32Array(R * (AS + 1) * 3);
  for (let j = 0; j < R; j++) {
    for (let i = 0; i <= AS; i++) {
      const a = (i / AS) * TAU, o = (j * (AS + 1) + i) * 3;
      sp[o] = Math.cos(a) * radii[j];
      sp[o + 1] = 0;
      sp[o + 2] = Math.sin(a) * radii[j];
    }
  }
  const sidx = [];
  for (let j = 0; j < R - 1; j++) {
    for (let i = 0; i < AS; i++) {
      const a = j * (AS + 1) + i, b = a + 1, c = a + AS + 1, d = c + 1;
      sidx.push(a, b, c, b, d, c);
    }
  }
  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  sGeo.setIndex(sidx);
  sGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 3700);

  const seaUniforms = {
    uTime: { value: 0 },
    uSeaY: { value: SEA_Y },
    uHeightMap: { value: heightMap },
    uNoise: { value: makeSeaNoiseTexture() },
    uMapSize: { value: SIZE },
    uFogDensity: { value: 0.001 },
    uShallow: { value: new THREE.Color() },
    uMid: { value: new THREE.Color() },
    uDeep: { value: new THREE.Color() },
    uSand: { value: SAND.clone() },
    uAmbient: { value: new THREE.Color() },
    uLightColor: { value: new THREE.Color() },
    uLightDir: { value: new THREE.Vector3(0, 1, 0) },
    uGlint: { value: 1 },
    uZenith: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uGlowColor: { value: new THREE.Color() },
    uGlowAmt: { value: 0.5 },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  };
  const seaMat = new THREE.ShaderMaterial({
    uniforms: seaUniforms,
    vertexShader: SEA_VERT,
    fragmentShader: SEA_FRAG,
    fog: false,
  });
  const sea = new THREE.Mesh(sGeo, seaMat);
  sea.name = 'sea';
  sea.frustumCulled = false;
  group.add(sea);

  return {
    group,
    seaUniforms,
    heightMap,
    triangles: idx.length / 3 + sidx.length / 3,
    dispose() {
      tGeo.dispose();
      tMat.dispose();
      detail.dispose();
      heightMap.dispose();
      sGeo.dispose();
      seaMat.dispose();
      seaUniforms.uNoise.value.dispose();
    },
  };
}

/** 与顶点着色器一致的波高（船、鱼用） */
export function waveHeight(x, z, t) {
  return 0.2 * Math.sin(x * 0.109 + z * 0.082 + t * 0.85) + 0.11 * Math.sin(-x * 0.128 + z * 0.185 + t * 1.15);
}

const SEA_VERT = [
  'uniform float uTime;',
  'uniform float uSeaY;',
  'uniform sampler2D uHeightMap;',
  'uniform float uMapSize;',
  'varying vec3 vWorld;',
  'void main() {',
  '  vec4 wp = modelMatrix * vec4( position, 1.0 );',
  '  float th = texture2D( uHeightMap, wp.xz / uMapSize + 0.5 ).r;',
  '  float depth = max( uSeaY - th, 0.0 );',
  '  float amp = smoothstep( 0.0, 4.0, depth );',
  '  float w = 0.20 * sin( dot( wp.xz, vec2( 0.109, 0.082 ) ) + uTime * 0.85 ) + 0.11 * sin( dot( wp.xz, vec2( -0.128, 0.185 ) ) + uTime * 1.15 );',
  '  float swash = sin( uTime * 0.75 + wp.x * 0.05 + wp.z * 0.07 ) * 0.045 * ( 1.0 - smoothstep( 0.0, 1.5, depth ) );',
  '  wp.y = uSeaY + w * amp + swash;',
  '  vWorld = wp.xyz;',
  '  gl_Position = projectionMatrix * viewMatrix * wp;',
  '}',
].join('\n');

const SEA_FRAG = [
  'uniform float uTime;',
  'uniform float uSeaY;',
  'uniform sampler2D uHeightMap;',
  'uniform sampler2D uNoise;',
  'uniform float uMapSize;',
  'uniform float uFogDensity;',
  'uniform vec3 uShallow;',
  'uniform vec3 uMid;',
  'uniform vec3 uDeep;',
  'uniform vec3 uSand;',
  'uniform vec3 uAmbient;',
  'uniform vec3 uLightColor;',
  'uniform vec3 uLightDir;',
  'uniform float uGlint;',
  'varying vec3 vWorld;',
  SKY_GLSL,
  'vec2 waveGrad( vec2 p, float t ) {',
  '  vec2 g = vec2( 0.0 );',
  '  g += 0.20 * cos( dot( p, vec2( 0.109, 0.082 ) ) + t * 0.85 ) * vec2( 0.109, 0.082 );',
  '  g += 0.11 * cos( dot( p, vec2( -0.128, 0.185 ) ) + t * 1.15 ) * vec2( -0.128, 0.185 );',
  '  g += 0.055 * cos( dot( p, vec2( 0.33, -0.41 ) ) + t * 1.7 ) * vec2( 0.33, -0.41 );',
  '  g += 0.035 * cos( dot( p, vec2( -0.62, -0.31 ) ) + t * 2.3 ) * vec2( -0.62, -0.31 );',
  '  g += 0.022 * cos( dot( p, vec2( 0.21, 0.95 ) ) + t * 2.9 ) * vec2( 0.21, 0.95 );',
  '  return g;',
  '}',
  'void main() {',
  '  vec2 xz = vWorld.xz;',
  '  float th = texture2D( uHeightMap, xz / uMapSize + 0.5 ).r;',
  '  float depth = vWorld.y - th;',
  '  vec3 toCam = cameraPosition - vWorld;',
  '  float dist = length( toCam );',
  '  vec3 V = toCam / dist;',
  '  float amp = smoothstep( 0.0, 4.0, max( uSeaY - th, 0.0 ) );',
  '  float dfade = 1.0 / ( 1.0 + dist * 0.01 );',
  '  vec2 g = waveGrad( xz, uTime ) * mix( 0.3, 1.0, amp ) * dfade;',
  '  vec2 n1 = texture2D( uNoise, xz * 0.027 + uTime * vec2( 0.008, 0.005 ) ).gb - 0.5;',
  '  vec2 n2 = texture2D( uNoise, xz * 0.079 + uTime * vec2( -0.012, 0.014 ) ).gb - 0.5;',
  '  g += ( n1 * 0.15 + n2 * 0.075 ) * mix( 0.3, 1.0, amp );',
  '  vec3 N = normalize( vec3( -g.x, 1.0, -g.y ) );',
  '  float ndv = max( dot( N, V ), 0.0 );',
  '  float fres = 0.02 + 0.98 * pow( 1.0 - ndv, 5.0 );',
  '  vec3 body = mix( uShallow, uMid, smoothstep( 0.1, 2.0, depth ) );',
  '  body = mix( body, uDeep, smoothstep( 1.5, 7.0, depth ) );',
  '  float ndl = max( dot( N, uLightDir ), 0.0 );',
  '  vec3 light = ( uAmbient + uLightColor * ( 0.3 + 0.7 * ndl ) ) * 0.66;',
  '  vec3 col = body * light;',
  '  col = mix( col, uSand * light, ( 1.0 - smoothstep( 0.0, 0.3, depth ) ) * 0.4 );',
  '  vec3 R = reflect( -V, N );',
  '  R.y = abs( R.y ) + 0.015;',
  '  R = normalize( R );',
  '  vec3 refl = skyGradient( R );',
  '  col = mix( col, refl, fres * 0.72 );',
  '  float rs = max( dot( R, uLightDir ), 0.0 );',
  '  col += uLightColor * ( pow( rs, 420.0 ) * 9.0 + pow( rs, 64.0 ) * 0.12 ) * uGlint;',
  '  float nzA = texture2D( uNoise, xz * 0.085 + uTime * vec2( 0.009, -0.006 ) ).r;',
  '  float nzB = texture2D( uNoise, xz * 0.29 - uTime * vec2( 0.021, 0.012 ) ).a;',
  '  float edge = 1.0 - smoothstep( 0.0, 0.04, depth );',
  '  float foam = edge * ( 0.55 + 0.45 * smoothstep( 0.3, 0.6, nzA ) );',
  '  float l1 = abs( depth - ( 0.2 + 0.09 * sin( uTime * 0.7 + nzA * 6.0 ) ) );',
  '  float l2 = abs( depth - ( 0.52 + 0.13 * sin( uTime * 0.52 + nzB * 5.0 + 1.7 ) ) );',
  '  float band = ( 1.0 - smoothstep( 0.012, 0.04, l1 ) ) + ( 1.0 - smoothstep( 0.016, 0.05, l2 ) ) * 0.7;',
  '  band *= smoothstep( 0.3, 0.55, nzB ) * smoothstep( 0.03, 0.1, depth );',
  '  foam = max( foam, clamp( band, 0.0, 1.0 ) * 0.85 );',
  
  '  vec3 foamCol = vec3( 0.96 ) * ( uAmbient * 1.15 + uLightColor * 0.55 );',
  '  col = mix( col, foamCol, foam );',
  '  float fogF = 1.0 - exp( -uFogDensity * uFogDensity * dist * dist );',
  '  col = mix( col, skyGradient( normalize( vec3( -V.x, 0.02, -V.z ) ) ), fogF );',
  '  gl_FragColor = vec4( col, 1.0 );',
  '  #include <tonemapping_fragment>',
  '  #include <colorspace_fragment>',
  '}',
].join('\n');
