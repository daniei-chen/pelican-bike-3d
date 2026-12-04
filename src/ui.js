// ui.js — 悬浮控制面板：镜头、速度、时间、互动按钮。
export const CAMS = [
  ['orbit', '环绕'],
  ['chase', '跟拍'],
  ['side', '侧面'],
  ['front', '正面'],
  ['top', '俯视'],
  ['pov', '视角'],
  ['cine', '电影'],
];

export function createUI(state, actions) {
  const el = document.getElementById('ui');
  el.innerHTML =
    '<div class="title"><h1>鹈鹕骑单车</h1><p>PELICAN ON A BICYCLE · 3D</p></div>' +
    '<div class="bottom"><div class="hint" id="hint">拖动旋转 · 滚轮缩放 · 空格 跳跃 · B 响铃 · F 喂鱼 · C 镜头 · P 暂停 · M 静音 · H 隐藏界面</div><div class="dock" id="dock">' +
    '<div class="seg" id="cams">' +
    CAMS.map(([k, n]) => '<button data-cam="' + k + '">' + n + '</button>').join('') +
    '</div>' +
    '<div class="ctl"><span class="lab">速度</span><input id="speed" type="range" min="0" max="11" step="0.1"><span class="val" id="speedVal"></span></div>' +
    '<div class="ctl"><span class="lab">时间</span><input id="hour" type="range" min="0" max="24" step="0.02"><span class="val" id="hourVal"></span></div>' +
    '<div class="seg">' +
    '<button id="btnBell">响铃</button><button id="btnFeed">喂鱼</button><button id="btnHop">跳跃</button>' +
    '<button id="btnCycle">昼夜</button><button id="btnPause">暂停</button><button id="btnSound">声音</button>' +
    '</div></div></div>';

  const $ = (id) => document.getElementById(id);
  const speed = $('speed');
  const hour = $('hour');
  const speedVal = $('speedVal');
  const hourVal = $('hourVal');
  const camBtns = [...el.querySelectorAll('[data-cam]')];
  const fmtHour = (h) => {
    const hh = Math.floor(h) % 24;
    const mm = Math.floor((h - Math.floor(h)) * 60);
    return String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
  };
  const setHour = (h) => {
    hour.value = h;
    hourVal.textContent = fmtHour(h);
  };
  const setSpeed = (v) => {
    speed.value = v;
    speedVal.textContent = Math.round(v * 3.6) + ' km/h';
  };
  const setCam = (m) => camBtns.forEach((b) => b.classList.toggle('on', b.dataset.cam === m));
  const setPaused = (p) => {
    $('btnPause').textContent = p ? '继续' : '暂停';
    $('btnPause').classList.toggle('on', p);
  };
  const setSound = (on) => {
    $('btnSound').textContent = on ? '声音：开' : '声音：关';
  };
  const setCycle = (on) => $('btnCycle').classList.toggle('on', on);

  camBtns.forEach((b) => b.addEventListener('click', () => actions.setCam(b.dataset.cam)));
  speed.addEventListener('input', () => actions.setSpeed(parseFloat(speed.value)));
  hour.addEventListener('input', () => actions.setHour(parseFloat(hour.value)));
  $('btnBell').addEventListener('click', () => actions.bell());
  $('btnFeed').addEventListener('click', () => actions.feed());
  $('btnHop').addEventListener('click', () => actions.hop());
  $('btnCycle').addEventListener('click', () => actions.cycle());
  $('btnPause').addEventListener('click', () => actions.pause());
  $('btnSound').addEventListener('click', () => actions.sound());
  el.querySelectorAll('button, input').forEach((n) => n.addEventListener('pointerdown', () => actions.gesture()));

  setHour(state.hour);
  setSpeed(state.targetSpeed);
  setCam(state.camMode);
  setSound(true);
  setCycle(state.cycle);

  return {
    setHour,
    setSpeed,
    setCam,
    setPaused,
    setSound,
    setCycle,
    setHidden(h) {
      el.classList.toggle('hidden', h);
    },
  };
}
