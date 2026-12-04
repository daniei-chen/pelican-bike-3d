// 昼夜循环：关键帧插值 → 太阳 / 月亮方位、主光、环境光、雾、天空与海面颜色、路灯开关等状态。
import * as THREE from 'three';
import { C, clamp, lerp, smoothstep, DEG, mod } from './world-util.js';

const COLOR_KEYS = [
  'zenith', 'horizon', 'glow', 'cloudLit', 'cloudShade', 'fog',
  'hemiSky', 'hemiGround', 'seaShallow', 'seaMid', 'seaDeep', 'envGround',
];
const NUM_KEYS = ['glowAmt', 'moon', 'stars', 'fogDensity', 'hemiInt', 'lamp', 'envBoost'];

// 小时 → 颜色（sRGB 十六进制）与数值。hemiInt 已按 three 的 1/π 约定标定。
const KEYS = [
  { h: 0, zenith: '#07102a', horizon: '#16294f', glow: '#3b5b9c', glowAmt: 0.15, moon: 1, stars: 1, cloudLit: '#3d5182', cloudShade: '#141c38', fog: '#16294f', fogDensity: 0.0014, hemiSky: '#4266bc', hemiGround: '#1c2440', hemiInt: 2.1, seaShallow: '#2a8f9c', seaMid: '#17598a', seaDeep: '#0c2f5e', lamp: 1, envGround: '#141c26', envBoost: 3.5 },
  { h: 4.6, zenith: '#081430', horizon: '#1b315c', glow: '#4a64a0', glowAmt: 0.3, moon: 0.9, stars: 0.85, cloudLit: '#44588a', cloudShade: '#161e3c', fog: '#1b315c', fogDensity: 0.0014, hemiSky: '#466abc', hemiGround: '#1e2642', hemiInt: 2.1, seaShallow: '#2c8f9c', seaMid: '#185a8a', seaDeep: '#0c2f5e', lamp: 1, envGround: '#161e28', envBoost: 3.2 },
  { h: 5.5, zenith: '#1d3370', horizon: '#e0907a', glow: '#ff9468', glowAmt: 1.0, moon: 0.55, stars: 0.3, cloudLit: '#f0aa94', cloudShade: '#3d4274', fog: '#8a7a96', fogDensity: 0.0014, hemiSky: '#7088c8', hemiGround: '#3c3a4c', hemiInt: 1.9, seaShallow: '#3a9aa0', seaMid: '#1f5f8e', seaDeep: '#123566', lamp: 0.8, envGround: '#2a2a30', envBoost: 1.6 },
  { h: 6.3, zenith: '#3c6ab6', horizon: '#ffc890', glow: '#ffae5c', glowAmt: 1.35, moon: 0.2, stars: 0, cloudLit: '#ffd8ae', cloudShade: '#7c7198', fog: '#dcbc9e', fogDensity: 0.0013, hemiSky: '#a8c0f0', hemiGround: '#6c6450', hemiInt: 1.1, seaShallow: '#42b8ac', seaMid: '#267fa4', seaDeep: '#154a86', lamp: 0.25, envGround: '#4a4636', envBoost: 1.1 },
  { h: 7.5, zenith: '#3a80d2', horizon: '#bcdff4', glow: '#fff2cc', glowAmt: 0.7, moon: 0, stars: 0, cloudLit: '#ffffff', cloudShade: '#a8bfdc', fog: '#bcdff4', fogDensity: 0.0012, hemiSky: '#c6e0ff', hemiGround: '#7e8c5e', hemiInt: 0.9, seaShallow: '#3fd0c4', seaMid: '#1b98c4', seaDeep: '#0d559c', lamp: 0, envGround: '#5a6040', envBoost: 1 },
  { h: 12, zenith: '#2c78d6', horizon: '#aad8f4', glow: '#fff6e0', glowAmt: 0.5, moon: 0, stars: 0, cloudLit: '#ffffff', cloudShade: '#b2c7e4', fog: '#aad8f4', fogDensity: 0.0011, hemiSky: '#cfe5ff', hemiGround: '#8c9862', hemiInt: 0.9, seaShallow: '#3fd0c4', seaMid: '#1b98c4', seaDeep: '#0d559c', lamp: 0, envGround: '#626a44', envBoost: 1 },
  { h: 16, zenith: '#3076ce', horizon: '#b6daf0', glow: '#fff0cc', glowAmt: 0.6, moon: 0, stars: 0, cloudLit: '#fffaf0', cloudShade: '#aebfdc', fog: '#b6daf0', fogDensity: 0.0011, hemiSky: '#cbe0fb', hemiGround: '#8c9460', hemiInt: 0.9, seaShallow: '#42cbb8', seaMid: '#1f93ba', seaDeep: '#0f5496', lamp: 0, envGround: '#626440', envBoost: 1 },
  { h: 17.5, zenith: '#3f72bc', horizon: '#ffcd94', glow: '#ffb058', glowAmt: 1.4, moon: 0, stars: 0, cloudLit: '#ffe0b4', cloudShade: '#8f88b0', fog: '#f0c8a0', fogDensity: 0.0013, hemiSky: '#c2ccf0', hemiGround: '#96845e', hemiInt: 1.7, seaShallow: '#48bfae', seaMid: '#2888aa', seaDeep: '#174a86', lamp: 0, envGround: '#66583c', envBoost: 1 },
  { h: 18.5, zenith: '#2c4c96', horizon: '#ff9e62', glow: '#ff7c3e', glowAmt: 1.6, moon: 0.3, stars: 0.05, cloudLit: '#ff9c74', cloudShade: '#5c5088', fog: '#cc8c7a', fogDensity: 0.0014, hemiSky: '#9a96d0', hemiGround: '#64524e', hemiInt: 1.9, seaShallow: '#4aa8a6', seaMid: '#2a6c98', seaDeep: '#173f7a', lamp: 0.55, envGround: '#4a3c38', envBoost: 1.2 },
  { h: 19.2, zenith: '#1a2e68', horizon: '#c2767e', glow: '#ff8656', glowAmt: 1.15, moon: 0.8, stars: 0.45, cloudLit: '#c4788a', cloudShade: '#30305f', fog: '#6a5a82', fogDensity: 0.0015, hemiSky: '#5c68b4', hemiGround: '#2c2a42', hemiInt: 1.9, seaShallow: '#3a8c98', seaMid: '#22588a', seaDeep: '#142f66', lamp: 1, envGround: '#24222e', envBoost: 2.2 },
  { h: 20.2, zenith: '#0b1638', horizon: '#2c3c72', glow: '#5a5c9c', glowAmt: 0.25, moon: 1, stars: 0.9, cloudLit: '#4c5c8a', cloudShade: '#1a2342', fog: '#1e2e5a', fogDensity: 0.0015, hemiSky: '#4266bc', hemiGround: '#1c2440', hemiInt: 2.1, seaShallow: '#2a8a98', seaMid: '#18568a', seaDeep: '#0d2f5e', lamp: 1, envGround: '#161c26', envBoost: 3.3 },
  { h: 21.5, zenith: '#07102a', horizon: '#16294f', glow: '#3b5b9c', glowAmt: 0.15, moon: 1, stars: 1, cloudLit: '#3d5182', cloudShade: '#141c38', fog: '#16294f', fogDensity: 0.0014, hemiSky: '#4266bc', hemiGround: '#1c2440', hemiInt: 2.1, seaShallow: '#2a8f9c', seaMid: '#17598a', seaDeep: '#0c2f5e', lamp: 1, envGround: '#141c26', envBoost: 3.5 },
  { h: 24, zenith: '#07102a', horizon: '#16294f', glow: '#3b5b9c', glowAmt: 0.15, moon: 1, stars: 1, cloudLit: '#3d5182', cloudShade: '#141c38', fog: '#16294f', fogDensity: 0.0014, hemiSky: '#4266bc', hemiGround: '#1c2440', hemiInt: 2.1, seaShallow: '#2a8f9c', seaMid: '#17598a', seaDeep: '#0c2f5e', lamp: 1, envGround: '#141c26', envBoost: 3.5 },
];

const K = KEYS.map((k) => {
  const o = { h: k.h };
  for (const c of COLOR_KEYS) o[c] = C(k[c]);
  for (const n of NUM_KEYS) o[n] = k[n];
  return o;
});

export const SUN_INTENSITY = 3.2;
export const MOON_INTENSITY = 1.8;
const MOON_COLOR = C('#a6c2ff');
const SUN_LOW = new THREE.Color(1.0, 0.42, 0.18);
const SUN_MID = new THREE.Color(1.0, 0.7, 0.4);
const SUN_HIGH = new THREE.Color(1.0, 0.95, 0.86);

function dirFrom(az, elevDeg, out) {
  const ce = Math.cos(elevDeg * DEG);
  return out.set(Math.cos(az) * ce, Math.sin(elevDeg * DEG), Math.sin(az) * ce);
}

export function createDayCycle() {
  const state = {
    hour: 12,
    elev: 60,
    sunDir: new THREE.Vector3(0, 1, 0),
    moonDir: new THREE.Vector3(0, -1, 0),
    lightDir: new THREE.Vector3(0, 1, 0),
    lightColor: new THREE.Color(1, 1, 1),
    lightIntensity: 1,
    sunColor: new THREE.Color(1, 1, 1),
    sunDisc: 0,
    night: 0,
    ambient: new THREE.Color(),
    seaLight: new THREE.Color(),
  };
  for (const c of COLOR_KEYS) state[c] = new THREE.Color();
  for (const n of NUM_KEYS) state[n] = 0;

  function evaluate(hour) {
    const h = mod(hour, 24);
    let i = 0;
    while (i < K.length - 2 && K[i + 1].h <= h) i++;
    const a = K[i], b = K[i + 1];
    const t = clamp((h - a.h) / (b.h - a.h), 0, 1);
    for (const c of COLOR_KEYS) state[c].lerpColors(a[c], b[c], t);
    for (const n of NUM_KEYS) state[n] = lerp(a[n], b[n], t);
    state.hour = h;

    // 太阳：6:00 东升，18:30 西落，正午偏南（+z）最高 60°
    let az, elev;
    if (h >= 6 && h <= 18.5) {
      const p = (h - 6) / 12.5;
      az = Math.PI * p;
      elev = 60 * Math.pow(Math.sin(Math.PI * p), 0.85);
    } else {
      const p = (h > 18.5 ? h - 18.5 : h + 5.5) / 11.5;
      az = Math.PI + Math.PI * p;
      elev = -55 * Math.pow(Math.sin(Math.PI * p), 1.5);
    }
    state.elev = elev;
    dirFrom(az, elev, state.sunDir);
    const moonElev = clamp(-elev * 0.95 + 6, -80, 80);
    const moonAz = az + Math.PI + 0.3;
    dirFrom(moonAz, moonElev, state.moonDir);

    state.sunColor.copy(SUN_LOW).lerp(SUN_MID, smoothstep(0, 10, elev)).lerp(SUN_HIGH, smoothstep(10, 30, elev));
    state.sunDisc = 40 * smoothstep(-2.5, 1, elev);

    const sunStr = smoothstep(-1.5, 6, elev) * (0.8 + 0.2 * smoothstep(0, 35, elev));
    const moonStr = smoothstep(-2.5, -9, elev);
    if (moonStr > sunStr) {
      dirFrom(moonAz, Math.max(moonElev, 32), state.lightDir);
      state.lightColor.copy(MOON_COLOR);
      state.lightIntensity = MOON_INTENSITY * moonStr;
    } else {
      dirFrom(az, Math.max(elev, 5), state.lightDir);
      state.lightColor.copy(state.sunColor);
      state.lightIntensity = SUN_INTENSITY * sunStr;
    }
    state.night = smoothstep(3, -8, elev);

    // 海面 / 云等自定义着色器用的环境光与主光（辐亮度单位）
    const k = 0.45;
    state.ambient.copy(state.hemiSky).multiplyScalar(state.hemiInt / Math.PI);
    state.ambient.r += state.zenith.r * k;
    state.ambient.g += state.zenith.g * k;
    state.ambient.b += state.zenith.b * k;
    state.seaLight.copy(state.lightColor).multiplyScalar(state.lightIntensity / Math.PI);
    return state;
  }

  evaluate(12);
  return { state, evaluate };
}
