import * as THREE from 'three';
import { clamp } from './util.js';
import { nearestRoad, zoneAt, heightAt, kerbSpot, nearestNode, NODES, ADJ } from './map.js';
import { buildWorld } from './world.js';
import { createSky, WEATHERS } from './sky.js';
import { createLife } from './life.js';
import { createTraffic } from './traffic.js';
import { createPlayer, CAMERAS } from './auto.js';
import { createAudio } from './audio.js';
import { createHud } from './hud.js';
import { createGame } from './game.js';
import { createPost } from './post.js';
import { createStudio } from './studio.js';
import { createTilt } from './tilt.js';

const $ = (id) => document.getElementById(id);

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
} catch (e) {
  $('loading').textContent = 'WebGL is not available in this browser.';
  throw e;
}
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false; // redrawn every other frame in post.js
$('game').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.15, 2000);

const world = buildWorld(scene);
const sky = createSky(scene, camera, renderer);
const post = createPost(renderer, scene, sky);
const life = createLife(scene, world);
const road = createTraffic(scene, world);
const player = createPlayer(scene, world);
const audio = createAudio();
const hud = createHud();
const game = createGame({ scene, player, audio, hud, world, sky, road });
hud.dialog.handler = (i) => game.choose(i);
const studio = createStudio({ scene, player, post, sky, hud, audio });
sky.tune.envLight = sky.tune.sunLight = 1;

// a few real lights that hop to whichever streetlamps are closest
const lampLights = Array.from({ length: 6 }, () => {
  const l = new THREE.PointLight(0xffc36b, 0, 22, 1.4);
  scene.add(l);
  return l;
});
let lampTimer = 0;
function updateLamps(dt, night) {
  lampTimer -= dt;
  if (lampTimer <= 0) {
    lampTimer = 0.4;
    const near = world.lampSpots
      .map((l) => ({ l, d: (l.x - player.s.x) ** 2 + (l.z - player.s.z) ** 2 }))
      .sort((a, b) => a.d - b.d);
    lampLights.forEach((light, i) => light.position.set(near[i].l.x, near[i].l.y - 0.4, near[i].l.z));
  }
  for (const l of lampLights) {
    l.intensity = night * 26;
    l.visible = night > 0.04 && !sky.tune.lite;
  }
}

/* ---------- input ---------- */
const keys = new Set();
const touch = { up: false, down: false, left: false, right: false, brake: false };
const SPEEDS = [1, 6, 0];
let timeSpeed = 0;
let started = false;
let paused = false;
let mapOpen = false;
let journalOpen = false;
let journalTimer = 0;
let shopOpen = false;

const actions = {
  lights() {
    $('lights').hidden = !$('lights').hidden;
  },
  horn() {
    audio.horn(game.state.garage.horn);
    game.honk();
    if (road.honk(player.s.x, player.s.z)) audio.moo();
  },
  act: () => game.interact(),
  camera() {
    player.s.cam = (player.s.cam + 1) % CAMERAS.length;
    hud.toast(`Camera: ${CAMERAS[player.s.cam]}`);
  },
  shop() {
    if (!shopOpen && !game.atGarage()) return hud.toast('Visit a garage (blue square on the map) to change the auto.');
    shopOpen = !shopOpen;
    $('shop').hidden = !shopOpen;
    if (shopOpen) drawShop();
  },
  radio() {
    if (!game.state.garage.owned.includes('radio')) return hud.toast('No music system yet. A garage can fit one.');
    hud.toast(`📻 ${audio.nextStation()}`);
  },
  journal() {
    journalOpen = !journalOpen;
    $('journal').hidden = !journalOpen;
    if (journalOpen) hud.journal(game.journal());
  },
  map() {
    mapOpen = !mapOpen;
    $('mapwrap').hidden = !mapOpen;
  },
  indL() {
    player.s.indicator = player.s.indicator === 1 ? 0 : 1;
  },
  indR() {
    player.s.indicator = player.s.indicator === -1 ? 0 : -1;
  },
  mute() {
    audio.setMuted(!audio.opts.muted);
    $('b-mute').textContent = audio.opts.muted ? '🔇' : '🔊';
  },
  voice() {
    audio.opts.voice = !audio.opts.voice;
    if (!audio.opts.voice) window.speechSynthesis?.cancel();
    $('b-voice').textContent = audio.opts.voice ? '🗣 Voice' : '🤐 Voice';
  },
  ambience() {
    audio.setAmbience(!audio.opts.ambience);
    $('b-amb').textContent = audio.opts.ambience ? '🎐 Amb' : '🚫 Amb';
  },
  weather() {
    const order = ['auto', ...Object.keys(WEATHERS)];
    const cur = sky.state.auto ? 'auto' : sky.state.weather;
    const next = order[(order.indexOf(cur) + 1) % order.length];
    if (next === 'auto') {
      sky.state.auto = true;
      sky.state.timer = 60;
      hud.toast('Weather: natural cycle');
    } else sky.setWeather(next);
  },
  hour() {
    game.state.hour += 1; // game.update handles midnight
  },
  clock() {
    timeSpeed = (timeSpeed + 1) % SPEEDS.length;
    $('b-clock').textContent = ['⏱ 1×', '⏩ 6×', '⏸ Time held'][timeSpeed];
  },
  mode() {
    game.setMode(game.state.mode === 'shift' ? 'roam' : 'shift');
  },
  reset() {
    // tow back to the middle of the nearest road
    const n = nearestNode(player.s.x, player.s.z);
    const { to, e } = ADJ[n][0];
    const [ax, az] = NODES[n];
    const [bx, bz] = NODES[to];
    const d = Math.min(14, e.len / 2) / e.len;
    player.place(ax + (bx - ax) * d + ((bz - az) / e.len) * e.w * 0.2, az + (bz - az) * d - ((bx - ax) / e.len) * e.w * 0.2, Math.atan2(bx - ax, bz - az));
  },
};

function drawShop() {
  hud.shop(game.state, (id) => {
    game.shop(id);
    drawShop();
  });
}

const BINDINGS = {
  KeyH: 'horn', KeyE: 'act', KeyF: 'act', KeyC: 'camera', KeyM: 'map', KeyJ: 'journal', KeyG: 'shop', KeyL: 'lights', KeyB: 'radio', KeyZ: 'indL', KeyX: 'indR', KeyR: 'reset',
  KeyT: 'weather', KeyN: 'mute',
};
window.addEventListener('keydown', (e) => {
  if (!started) return;
  if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  keys.add(e.code);
  if (e.repeat) return;
  if (e.code === 'Escape') return togglePause();
  if (paused) return;
  const digit = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
  if (digit >= 0 && game.offer) game.choose(digit);
  else if (BINDINGS[e.code]) actions[BINDINGS[e.code]]();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => {
  keys.clear();
  for (const k in touch) touch[k] = false;
});

for (const btn of document.querySelectorAll('[data-action]')) {
  btn.addEventListener('click', () => {
    actions[btn.dataset.action]();
    btn.blur(); // so Space keeps braking instead of re-pressing the button
  });
}
for (const btn of document.querySelectorAll('[data-hold]')) {
  const key = btn.dataset.hold;
  const set = (v) => (e) => {
    e.preventDefault();
    touch[key] = v;
    btn.classList.toggle('down', v);
  };
  btn.addEventListener('pointerdown', set(true));
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) btn.addEventListener(ev, set(false));
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
}
if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
$('b-menu').onclick = () => document.body.classList.toggle('menu-open');
$('b-touch').onclick = () => {
  if (!document.body.classList.toggle('touch')) tilt.disable();
};

const tilt = createTilt({
  toast: (text) => hud.toast(text),
  changed: (on) => {
    document.body.classList.toggle('tilting', on);
    $('b-tilt').setAttribute('aria-pressed', String(on));
  },
});
$('b-tilt').onclick = async () => {
  $('b-tilt').blur();
  if (tilt.on) {
    tilt.disable();
    localStorage.removeItem('mp04-tilt');
  } else if (await tilt.enable()) localStorage.setItem('mp04-tilt', '1');
};
$('b-centre').onclick = () => {
  $('b-centre').blur();
  tilt.recentre();
};

function togglePause() {
  paused = !paused;
  $('pause').hidden = !paused;
  keys.clear();
  if (paused) {
    audio.suspend();
    window.speechSynthesis?.cancel();
    game.save();
  } else audio.resume();
}
$('b-pause').onclick = togglePause;
$('b-resume').onclick = togglePause;
document.addEventListener('visibilitychange', () => {
  if (document.hidden && started && !paused) togglePause();
});

function startGame(mode) {
  audio.start();
  // the tap that starts the game also lets an iPhone ask for the motion sensor again
  if (document.body.classList.contains('touch') && localStorage.getItem('mp04-tilt')) tilt.enable();
  window.speechSynthesis?.getVoices();
  started = true;
  $('title').hidden = true;
  document.body.classList.add('playing');
  game.setMode(mode);
}
$('start-shift').onclick = () => startGame('shift');
$('start-roam').onclick = () => startGame('roam');

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  post.resize();
});

/* ---------- main loop ---------- */
let time = 0;
let last = performance.now();
let mapTimer = 0;
let guide = null;
let guideTimer = 0;
let wasJammed = false;

function marketNear(x, z) {
  const spots = ['chowk', 'newmkt', 'budhwara', 'itwara', 'mp2', 'arera2', 'station'];
  let v = 0;
  for (const n of spots) v = Math.max(v, 1 - Math.hypot(NODES[n][0] - x, NODES[n][1] - z) / 90);
  return clamp(v, 0, 1);
}
const proximity = (x, z, px, pz, r) => clamp(1 - Math.hypot(px - x, pz - z) / r, 0, 1);

function step(dt) {
  time += dt;
  const s = player.s;
  const minutes = started && !journalOpen && !shopOpen && !game.offer ? dt * SPEEDS[timeSpeed] : 0; // 1 real second = 1 game minute at 1×
  const frozen = !started || !!game.offer || mapOpen || journalOpen || shopOpen;
  const k = (...codes) => codes.some((c) => keys.has(c));
  const input = frozen
    ? { up: false, down: false, left: false, right: false, brake: true }
    : {
        up: k('KeyW', 'ArrowUp') || touch.up,
        down: k('KeyS', 'ArrowDown') || touch.down,
        left: k('KeyA', 'ArrowLeft') || touch.left,
        right: k('KeyD', 'ArrowRight') || touch.right,
        brake: k('Space') || touch.brake,
        steer: tilt.on ? tilt.value : 0,
      };
  const obstacles = road.obstaclesNear(s.x, s.z);
  for (const t of life.thelas) if (t.moving && Math.abs(t.x - s.x) < 6 && Math.abs(t.z - s.z) < 6) obstacles.push({ x: t.x, z: t.z, rad: 0.8 });
  const roam = game.state.mode === 'roam';
  const events = player.update(dt, input, {
    wet: sky.state.wet, tune: game.state.garage.owned.includes('tune'), shocks: game.state.garage.owned.includes('shocks'), condition: roam ? 1 : game.state.condition, fuel: roam ? 1 : game.state.fuel, obstacles,
  });
  events.forEach((e) => {
    const cow = e.type === 'crash' && road.cows.some((c) => Math.hypot(c.x - s.x, c.z - s.z) < 3.2);
    game.damage({ ...e, cow });
    if (cow) audio.moo();
  });

  game.update(dt, minutes, time);
  game.emote(time);
  const hour = game.state.hour;
  const night = sky.state.night;
  const { wiped } = player.render(dt, time, { night, rain: sky.state.p.rain });
  if (wiped) audio.wiper();

  if (started) player.updateCamera(camera, dt);
  else {
    // title screen: slow orbit over the lakefront
    const a = time * 0.05;
    camera.position.set(-110 + Math.sin(a) * 95, 34, -30 + Math.cos(a) * 95);
    camera.lookAt(-75, 4, -55);
  }
  const focus = started ? player.model.group.position : new THREE.Vector3(-90, 0, -50);
  sky.tune.envLight = studio.settings.envLight;
  sky.tune.sunLight = studio.settings.sunLight;
  sky.update(dt, minutes, hour, focus, world, time);
  updateLamps(dt, sky.state.night);
  const hits = life.update(dt, { time, cam: camera.position, raining: sky.state.weather === 'rain', night: sky.state.night, player: s, speed: s.speed });
  if (started) hits.forEach((h) => game.struck(h));
  road.update(dt, {
    player: s, playerSpeed: s.speed, cam: camera.position, wet: sky.state.wet, hour, time,
    onHonk: (t) => {
      const d = Math.hypot(t.x - s.x, t.z - s.z);
      if (started && d < 45) audio.otherHorn(1 - d / 45, t.type === 'bus');
    },
  });
  const signal = road.watchPlayer(s, Math.abs(s.speed), dt);
  if (signal.jumped && started) game.challan();
  $('signal').hidden = !signal.ahead;
  if (signal.ahead) {
    $('signal').dataset.colour = signal.ahead.colour;
    hud.text('signal', `🚦 ${signal.ahead.colour.toUpperCase()} ${Math.ceil(signal.ahead.left)}s`);
  }
  const jammed = road.jam.level > 0.5 && road.inJam(s.x, s.z);
  if (jammed && !wasJammed && started) {
    hud.toast('Chowk jam! Rush-hour crowd ahead, go gently.');
  }
  wasJammed = jammed;
  // a chorus of horns when stuck in it
  if (started && jammed && Math.random() < dt * 1.6) audio.otherHorn(0.25 + Math.random() * 0.4);

  // ambient traffic horns near busy places
  if (started && Math.random() < dt * 0.35 * marketNear(s.x, s.z)) audio.otherHorn(0.35);
  audio.update(dt, {
    speed: s.speed, throttle: s.throttle, engineOn: started && (roam || game.state.fuel > 0), rain: sky.state.p.rain,
    wind: sky.state.p.wind, hour, marketNear: started ? marketNear(s.x, s.z) : 0, skid: s.skid, indicator: s.indicator,
    templeNear: proximity(s.x, s.z, 118, 92, 140), mosqueNear: Math.max(proximity(s.x, s.z, -122, -228, 220), proximity(s.x, s.z, 72, -125, 200)),
  });

  // HUD
  guideTimer -= dt;
  if (guideTimer <= 0 || (!game.ride && !guide)) {
    guideTimer = 0.5;
    guide = game.guidance();
  }
  hud.watch(hour, game.state.day);
  const here = nearestRoad(s.x, s.z);
  hud.text('area', zoneAt(s.x, s.z));
  hud.text('road', here.off < 3 ? here.edge.name : 'Off road');
  const w = WEATHERS[sky.state.weather];
  hud.text('weather', `${w.icon} ${w.label}${sky.state.auto ? ' · auto' : ''}`);
  const st = game.state;
  const r = game.ride;
  hud.text('cash', `₹${st.cash}`);
  hud.text('mode-label', roam ? 'FREE ROAM' : 'ON SHIFT');
  hud.text('meter', r ? `Meter ₹${Math.min(r.price, Math.round(25 + (r.price - 25) * Math.min(1, r.driven / r.length)))} / ₹${r.price}` : roam ? `Landmarks ${st.seen.length}/${world.landmarks.length}` : `Trips ${st.trips} · today ₹${st.today}`);
  hud.text('dest', guide?.service ? `${guide.service === 'fuel' ? '⛽' : '🔧'} ${guide.name} · ${(guide.dist / 250).toFixed(1)} km` : r && guide ? `${r.name} → ${guide.name} · ${(guide.dist / 250).toFixed(1)} km · ${r.time > r.limit ? 'LATE' : `${Math.ceil(r.limit - r.time)}s`} · mood ${Math.round(r.comfort * 100)}%` : roam ? 'Cruise anywhere at your pace' : 'Look for yellow arrows');
  hud.text('speed', String(Math.round(Math.abs(s.speed) * 3.6)));
  hud.text('gear', s.speed < -0.2 ? 'R' : Math.abs(s.speed) < 0.3 ? 'N' : String(Math.min(4, 1 + Math.floor((Math.abs(s.speed) / 15) * 4))));
  $('fuel').style.width = `${(roam ? 1 : st.fuel) * 100}%`;
  $('cond').style.width = `${(roam ? 1 : st.condition) * 100}%`;
  $('fuel').classList.toggle('low', !roam && st.fuel < 0.2);
  $('cond').classList.toggle('low', !roam && st.condition < 0.4);
  $('ind-l').classList.toggle('on', s.indicator === 1);
  $('ind-r').classList.toggle('on', s.indicator === -1);
  hud.text('rep', `⭐ ${Math.round(Object.values(st.rep).reduce((a, b) => a + b, 0) / 6)} izzat`);
  $('rep').title = Object.entries(st.rep).map(([h, v]) => `${h}: ${Math.round(v)}`).join('\n');

  journalTimer -= dt;
  if (journalOpen && journalTimer <= 0) {
    journalTimer = 0.5;
    hud.journal(game.journal());
  }
  mapTimer -= dt;
  if (mapTimer <= 0) {
    mapTimer = 0.066;
    const data = { x: s.x, z: s.z, heading: s.heading, guide, services: world.services, waiting: game.waiting, jam: road.jam };
    hud.minimap(data);
    if (mapOpen) hud.fullMap(data);
  }
}

function draw() {
  const focus = started ? camera.position.distanceTo(player.model.group.position) : 90;
  post.render(scene, camera, { time, focus: Math.max(focus, 6), sunDir: sky.state.sunDir, sunColor: sky.state.sunColor, sunStrength: sky.state.sunStrength, night: sky.state.night });
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  if (paused) return;
  step(dt);
  draw();
}
requestAnimationFrame(frame);
$('loading').hidden = true;
$('menu').hidden = false;

// keep the player's place if the page is reloaded by a new version
const hot = window.claude?.hot;
const restore = (d) => {
  if (d && Number.isFinite(d.x)) player.place(d.x, d.z, d.heading);
};
hot?.snapshot?.(() => {
  game.save();
  return { x: player.s.x, z: player.s.z, heading: player.s.heading };
});
if (hot?.ready) hot.ready(restore);
else restore(hot?.data);

// handle for debugging from the console
window.__mp04 = { draw, post, studio, game, player, sky, life, road, world, step, renderer, scene, camera, actions, heightAt, kerbSpot };
