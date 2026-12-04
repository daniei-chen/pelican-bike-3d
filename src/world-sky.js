// 天空：渐变天穹着色器（太阳 / 月亮 / 光晕）、闪烁星空、立体蓬松云朵；并提供环境贴图用的同款着色器。
import * as THREE from 'three';
import { mulberry32, TAU, blobGeometry, GeoBuilder, M } from './world-util.js';

/** 天空渐变函数：天穹、海面反射、云朵雾化共用，保证地平线无缝 */
export const SKY_GLSL = [
  'uniform vec3 uZenith;',
  'uniform vec3 uHorizon;',
  'uniform vec3 uGlowColor;',
  'uniform vec3 uSunDir;',
  'uniform float uGlowAmt;',
  'vec3 skyGradient( vec3 d ) {',
  '  float y = clamp( d.y, 0.0, 1.0 );',
  '  float t = pow( 1.0 - y, 3.2 );',
  '  vec3 col = mix( uZenith, uHorizon, t );',
  '  vec2 dh = normalize( d.xz + vec2( 1e-5 ) );',
  '  vec2 sh = normalize( uSunDir.xz + vec2( 1e-5 ) );',
  '  float az = max( dot( dh, sh ), 0.0 );',
  '  float band = pow( az, 2.5 ) * pow( 1.0 - y, 6.0 ) * uGlowAmt;',
  '  col = mix( col, uGlowColor, clamp( band * 0.85, 0.0, 1.0 ) );',
  '  float sd = max( dot( d, uSunDir ), 0.0 );',
  '  col += uGlowColor * ( pow( sd, 8.0 ) * 0.22 + pow( sd, 64.0 ) * 0.5 ) * uGlowAmt;',
  '  return col;',
  '}',
].join('\n');

const DOME_VERT = [
  'varying vec3 vDir;',
  'void main() {',
  '  vDir = position;',
  '  vec4 p = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );',
  '  gl_Position = vec4( p.xy, p.w * 0.99999, p.w );',
  '}',
].join('\n');

const DOME_FRAG = [
  'uniform vec3 uSunColor;',
  'uniform float uSunDisc;',
  'uniform vec3 uMoonDir;',
  'uniform float uMoonBright;',
  'uniform vec3 uEnvGround;',
  'uniform float uEnvBoost;',
  'varying vec3 vDir;',
  SKY_GLSL,
  'void main() {',
  '  vec3 d = normalize( vDir );',
  '  vec3 col;',
  '#ifdef ENV',
  '  if ( d.y < 0.0 ) {',
  '    vec3 hd = normalize( vec3( d.x, 0.0, d.z ) );',
  '    col = mix( skyGradient( hd ), uEnvGround, smoothstep( 0.0, -0.22, d.y ) );',
  '  } else {',
  '    col = skyGradient( d );',
  '  }',
  '  gl_FragColor = vec4( col * uEnvBoost, 1.0 );',
  '#else',
  '  if ( d.y >= 0.0 ) {',
  '    col = skyGradient( d );',
  '  } else {',
  '    col = skyGradient( normalize( vec3( d.x, 0.0, d.z ) ) ) * mix( 1.0, 0.88, smoothstep( 0.0, -0.5, d.y ) );',
  '  }',
  '  float sd = dot( d, uSunDir );',
  '  float disc = smoothstep( 0.99952, 0.99972, sd ) * smoothstep( -0.012, 0.012, d.y );',
  '  col += uSunColor * uSunDisc * disc;',
  '  float md = dot( d, uMoonDir );',
  '  if ( md > 0.99 ) {',
  '    vec3 mx = normalize( cross( vec3( 0.0, 1.0, 0.0 ), uMoonDir ) );',
  '    vec3 my = cross( uMoonDir, mx );',
  '    vec2 q = vec2( dot( d, mx ), dot( d, my ) ) / 0.036;',
  '    float r2 = dot( q, q );',
  '    if ( r2 < 1.0 ) {',
  '      float nz = sqrt( 1.0 - r2 );',
  '      vec3 n = vec3( q, nz );',
  '      float lit = smoothstep( -0.15, 0.55, dot( n, normalize( vec3( -0.4, 0.35, 0.85 ) ) ) );',
  '      float crater = 0.5 + 0.5 * sin( q.x * 6.5 + 1.7 ) * sin( q.y * 5.2 - 0.6 );',
  '      crater *= 0.5 + 0.5 * sin( q.x * 13.0 - q.y * 9.0 );',
  '      vec3 mc = vec3( 0.93, 0.95, 1.0 ) * ( 0.35 + 0.65 * lit ) * ( 0.86 + 0.14 * crater );',
  '      float edge = smoothstep( 1.0, 0.9, sqrt( r2 ) );',
  '      col = mix( col, mc * 1.35, edge * uMoonBright * smoothstep( -0.02, 0.04, d.y ) );',
  '    }',
  '  }',
  '  col += vec3( 0.45, 0.6, 1.0 ) * ( pow( max( md, 0.0 ), 900.0 ) * 0.5 + pow( max( md, 0.0 ), 60.0 ) * 0.1 ) * uMoonBright;',
  '  gl_FragColor = vec4( col, 1.0 );',
  '#endif',
  '  #include <tonemapping_fragment>',
  '  #include <colorspace_fragment>',
  '}',
].join('\n');

const STAR_VERT = [
  'attribute float aSize;',
  'attribute float aPhase;',
  'attribute vec3 aColor;',
  'uniform float uTime;',
  'uniform float uAlpha;',
  'uniform float uScale;',
  'varying vec3 vCol;',
  'void main() {',
  '  vec4 p = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );',
  '  gl_Position = vec4( p.xy, p.w * 0.99999, p.w );',
  '  float tw = 0.72 + 0.28 * sin( uTime * ( 1.5 + fract( aPhase * 7.13 ) * 3.0 ) + aPhase * 6.2831 );',
  '  float horizon = smoothstep( 0.02, 0.22, normalize( position ).y );',
  '  vCol = aColor * tw * uAlpha * horizon;',
  '  gl_PointSize = aSize * uScale;',
  '}',
].join('\n');

const STAR_FRAG = [
  'varying vec3 vCol;',
  'void main() {',
  '  float r = length( gl_PointCoord - 0.5 ) * 2.0;',
  '  float a = smoothstep( 1.0, 0.1, r );',
  '  gl_FragColor = vec4( vCol * a, 1.0 );',
  '  #include <tonemapping_fragment>',
  '  #include <colorspace_fragment>',
  '}',
].join('\n');

const CLOUD_VERT = [
  'uniform vec2 uCloudOffset;',
  'uniform float uCloudRange;',
  'varying vec3 vWorld;',
  'varying vec3 vNormal;',
  'void main() {',
  '  vec4 ip = instanceMatrix * vec4( position, 1.0 );',
  '  vec2 origin = instanceMatrix[ 3 ].xz + uCloudOffset;', // 整朵云一起回绕（逐顶点回绕会把云拉成横贯天空的条）
  '  vec2 rel = mod( origin - cameraPosition.xz + uCloudRange, 2.0 * uCloudRange ) - uCloudRange;',
  '  ip.xz += cameraPosition.xz + rel - origin;',
  '  vec4 wp = modelMatrix * ip;',
  '  vWorld = wp.xyz;',
  '  mat3 im = mat3( instanceMatrix );',
  '  vec3 n = normal / vec3( dot( im[ 0 ], im[ 0 ] ), dot( im[ 1 ], im[ 1 ] ), dot( im[ 2 ], im[ 2 ] ) );',
  '  vNormal = normalize( mat3( modelMatrix ) * ( im * n ) );',
  '  gl_Position = projectionMatrix * viewMatrix * wp;',
  '}',
].join('\n');

const CLOUD_FRAG = [
  'uniform vec3 uCloudLit;',
  'uniform vec3 uCloudShade;',
  'uniform vec3 uLightDir;',
  'uniform float uCloudHaze;',
  'varying vec3 vWorld;',
  'varying vec3 vNormal;',
  SKY_GLSL,
  'void main() {',
  '  vec3 n = normalize( vNormal );',
  '  vec3 toFrag = vWorld - cameraPosition;',
  '  float dist = length( toFrag );',
  '  vec3 V = toFrag / dist;',
  '  float ndl = dot( n, uLightDir );',
  '  float wrap = smoothstep( -0.55, 0.85, ndl );',
  '  float up = n.y * 0.5 + 0.5;',
  '  vec3 col = mix( uCloudShade, uCloudLit, clamp( wrap * 0.8 + up * 0.3, 0.0, 1.0 ) );',
  '  float rim = pow( 1.0 - abs( dot( n, V ) ), 2.5 );',
  '  col += uGlowColor * rim * max( dot( V, uSunDir ), 0.0 ) * 0.35 * uGlowAmt;',
  '  vec3 sky = skyGradient( normalize( vec3( V.x, max( V.y, 0.0 ), V.z ) ) );',
  '  col = mix( col, sky, pow( rim, 1.6 ) * 0.55 );',
  '  float haze = 1.0 - exp( -dist * uCloudHaze );',
  '  haze = max( haze, smoothstep( 0.1, 0.02, V.y ) );',
  '  col = mix( col, sky, clamp( haze, 0.0, 1.0 ) );',
  '  gl_FragColor = vec4( col, 1.0 );',
  '  #include <tonemapping_fragment>',
  '  #include <colorspace_fragment>',
  '}',
].join('\n');

function cloudGeometry(rng) {
  const b = new GeoBuilder();
  const n = 5 + Math.floor(rng() * 4);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1) - 0.5;
    const r = (0.55 + rng() * 0.45) * (1 - Math.abs(t) * 0.9);
    const g = blobGeometry(r >= 0.75 ? 2 : 1, 0.1, Math.floor(rng() * 1000), 1.3);
    b.add(g, {
      m: M(t * 2.7 + (rng() - 0.5) * 0.5, r * 0.5 + (rng() - 0.5) * 0.2, (rng() - 0.5) * 0.9, 0, rng() * TAU, 0, r, r * 0.78, r),
    });
  }
  const geo = b.build();
  const p = geo.attributes.position;
  for (let k = 0; k < p.count; k++) {
    const y = p.getY(k);
    if (y < 0.12) p.setY(k, 0.12 + (y - 0.12) * 0.15); // 压平云底
  }
  geo.deleteAttribute('aWind');
  geo.deleteAttribute('color');
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

export function createSky() {
  const group = new THREE.Group();
  group.name = 'sky';
  const uniforms = {
    uZenith: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uGlowColor: { value: new THREE.Color() },
    uGlowAmt: { value: 0.5 },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunColor: { value: new THREE.Color(1, 1, 1) },
    uSunDisc: { value: 0 },
    uMoonDir: { value: new THREE.Vector3(0, -1, 0) },
    uMoonBright: { value: 0 },
    uEnvGround: { value: new THREE.Color() },
    uEnvBoost: { value: 1 },
  };

  // 天穹：不做深度测试、不写深度，永远画在最底层；顶点着色器把深度钉在远平面，相机 far 多小都不会被裁掉
  const domeGeo = new THREE.SphereGeometry(1000, 48, 24);
  const domeMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: DOME_VERT,
    fragmentShader: DOME_FRAG,
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
    fog: false,
  });
  const dome = new THREE.Mesh(domeGeo, domeMat);
  dome.name = 'sky-dome';
  dome.renderOrder = -1000;
  dome.frustumCulled = false;
  group.add(dome);

  // 环境贴图用天穹（ENV 变体：不含日/月圆盘，地平线以下为地面反光色）
  const envMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: DOME_VERT,
    fragmentShader: DOME_FRAG,
    defines: { ENV: 1 },
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
    fog: false,
  });
  const envDome = new THREE.Mesh(domeGeo, envMat);
  envDome.scale.setScalar(0.05);
  envDome.frustumCulled = false;
  const envScene = new THREE.Scene();
  envScene.add(envDome);

  // 星空
  const rng = mulberry32(977);
  const STAR_COUNT = 1500;
  const sp = new Float32Array(STAR_COUNT * 3), sc = new Float32Array(STAR_COUNT * 3);
  const ss = new Float32Array(STAR_COUNT), sph = new Float32Array(STAR_COUNT);
  for (let i = 0; i < STAR_COUNT; i++) {
    const y = rng() * 0.98 + 0.01;
    const a = rng() * TAU;
    const r = Math.sqrt(1 - y * y);
    sp[i * 3] = Math.cos(a) * r * 900;
    sp[i * 3 + 1] = y * 900;
    sp[i * 3 + 2] = Math.sin(a) * r * 900;
    const big = rng();
    ss[i] = big > 0.94 ? 2.6 + rng() * 1.2 : 1.1 + rng() * 1.2;
    sph[i] = rng();
    const warm = rng();
    const br = 0.55 + rng() * 0.75;
    sc[i * 3] = br * (warm > 0.7 ? 1.0 : 0.82);
    sc[i * 3 + 1] = br * 0.9;
    sc[i * 3 + 2] = br * (warm > 0.7 ? 0.8 : 1.0);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  starGeo.setAttribute('aColor', new THREE.BufferAttribute(sc, 3));
  starGeo.setAttribute('aSize', new THREE.BufferAttribute(ss, 1));
  starGeo.setAttribute('aPhase', new THREE.BufferAttribute(sph, 1));
  const starUniforms = { uTime: { value: 0 }, uAlpha: { value: 0 }, uScale: { value: 1 } };
  const stars = new THREE.Points(
    starGeo,
    new THREE.ShaderMaterial({
      uniforms: starUniforms,
      vertexShader: STAR_VERT,
      fragmentShader: STAR_FRAG,
      blending: THREE.AdditiveBlending,
      transparent: false,
      depthTest: false,
      depthWrite: false,
      fog: false,
    })
  );
  stars.name = 'sky-stars';
  stars.renderOrder = -999;
  stars.frustumCulled = false;
  group.add(stars);

  // 云
  const cloudUniforms = {
    uZenith: uniforms.uZenith,
    uHorizon: uniforms.uHorizon,
    uGlowColor: uniforms.uGlowColor,
    uGlowAmt: uniforms.uGlowAmt,
    uSunDir: uniforms.uSunDir,
    uCloudLit: { value: new THREE.Color(1, 1, 1) },
    uCloudShade: { value: new THREE.Color(0.7, 0.8, 0.9) },
    uLightDir: { value: new THREE.Vector3(0, 1, 0) },
    uCloudHaze: { value: 0.0009 },
    uCloudOffset: { value: new THREE.Vector2() },
    uCloudRange: { value: 1500 },
  };
  const cloudMat = new THREE.ShaderMaterial({
    uniforms: cloudUniforms,
    vertexShader: CLOUD_VERT,
    fragmentShader: CLOUD_FRAG,
    fog: false,
  });
  const clouds = new THREE.Group();
  clouds.name = 'sky-clouds';
  const VARIANTS = 3, PER = 10;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3(), scl = new THREE.Vector3();
  for (let v = 0; v < VARIANTS; v++) {
    const mesh = new THREE.InstancedMesh(cloudGeometry(rng), cloudMat, PER);
    for (let i = 0; i < PER; i++) {
      const r = 320 + 1150 * Math.pow(rng(), 0.8);
      const a = rng() * TAU;
      const s = 20 + 24 * rng() + 10 * (r / 1500);
      pos.set(Math.cos(a) * r, 185 + rng() * 150, Math.sin(a) * r);
      q.setFromAxisAngle(up, rng() * TAU);
      scl.set(s, s * (0.8 + rng() * 0.3), s * (0.85 + rng() * 0.3));
      mesh.setMatrixAt(i, m4.compose(pos, q, scl));
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    clouds.add(mesh);
  }
  group.add(clouds);

  return {
    group,
    uniforms,
    starUniforms,
    cloudUniforms,
    envScene,
    update(camera) {
      if (camera) {
        dome.position.copy(camera.position);
        stars.position.copy(camera.position);
      }
    },
    dispose() {
      domeGeo.dispose();
      domeMat.dispose();
      envMat.dispose();
      starGeo.dispose();
      stars.material.dispose();
      cloudMat.dispose();
      clouds.children.forEach((c) => c.geometry.dispose());
    },
  };
}
