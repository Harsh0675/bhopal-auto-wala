// HUD: watch, meters, prompts, dialog, minimap and full map.
import { BOUNDS, EDGES, NODES, LAKES, PLACES } from './map.js';
import { fitText } from './util.js';
import { CATALOG, SLOGANS, owns } from './custom.js';

const $ = (id) => document.getElementById(id);

export function timeLabel(h) {
  if (h >= 5 && h < 7) return 'Dawn';
  if (h >= 7 && h < 11) return 'Morning Rush';
  if (h >= 11 && h < 12) return 'Late Morning';
  if (h >= 12 && h < 16.5) return 'Afternoon Heat';
  if (h >= 16.5 && h < 18.75) return 'Golden Hour';
  if (h >= 18.75 && h < 22) return 'Evening Bazaar';
  return 'Late Night';
}

export function createHud() {
  const cache = {};
  const text = (id, v) => {
    if (cache[id] !== v) {
      cache[id] = v;
      $(id).textContent = v;
    }
  };
  const dial = $('dial').getContext('2d');
  let toastTimer;
  let subTimer;

  function watch(hour, day) {
    const hh = Math.floor(hour);
    const mm = Math.floor((hour - hh) * 60);
    const pad = (n) => String(n).padStart(2, '0');
    text('t24', `${pad(hh)}:${pad(mm)}`);
    text('t12', `${((hh + 11) % 12) + 1}:${pad(mm)} ${hh < 12 ? 'AM' : 'PM'}`);
    text('tday', `Day ${day} · ${timeLabel(hour)}`);
    const g = dial;
    g.clearRect(0, 0, 120, 120);
    g.save();
    g.translate(60, 60);
    g.fillStyle = hour >= 6 && hour < 18.5 ? '#f8f1dc' : '#12213f';
    g.strokeStyle = '#d4a017';
    g.lineWidth = 6;
    g.beginPath();
    g.arc(0, 0, 54, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    const ink = hour >= 6 && hour < 18.5 ? '#1c1917' : '#e2e8f0';
    g.strokeStyle = ink;
    for (let i = 0; i < 12; i++) {
      g.save();
      g.rotate((i * Math.PI) / 6);
      g.lineWidth = i % 3 ? 1.5 : 4;
      g.beginPath();
      g.moveTo(0, -47);
      g.lineTo(0, i % 3 ? -42 : -39);
      g.stroke();
      g.restore();
    }
    const hand = (turn, len, w, col) => {
      g.save();
      g.rotate(turn * Math.PI * 2);
      g.strokeStyle = col;
      g.lineWidth = w;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(0, 6);
      g.lineTo(0, -len);
      g.stroke();
      g.restore();
    };
    hand((hour % 12) / 12, 25, 5, ink);
    hand((hour % 1), 38, 3, ink);
    hand((performance.now() / 60000) % 1, 42, 1.2, '#dc2626');
    g.restore();
  }

  /* ---- maps ---- */
  const mini = $('mini').getContext('2d');
  const big = $('bigmap').getContext('2d');
  const W = BOUNDS.maxX - BOUNDS.minX;
  const H = BOUNDS.maxZ - BOUNDS.minZ;
  const base = document.createElement('canvas');
  const SC = 1.5;
  base.width = W * SC;
  base.height = H * SC;
  const P = (x, z) => [(x - BOUNDS.minX) * SC, (z - BOUNDS.minZ) * SC];
  {
    const g = base.getContext('2d');
    g.fillStyle = '#2b3326';
    g.fillRect(0, 0, base.width, base.height);
    g.fillStyle = '#1d5a78';
    for (const poly of LAKES) {
      g.beginPath();
      poly.forEach(([x, z], i) => (i ? g.lineTo(...P(x, z)) : g.moveTo(...P(x, z))));
      g.fill();
    }
    g.lineCap = 'round';
    for (const e of EDGES) {
      g.strokeStyle = e.type === 'vip' ? '#f4d35e' : e.type === 'main' ? '#e8e4da' : e.type === 'gali' ? '#b59a7a' : '#c9c5bb';
      g.lineWidth = Math.max(3, e.w * SC * 0.8);
      g.beginPath();
      g.moveTo(...P(e.ax, e.az));
      g.lineTo(...P(e.bx, e.bz));
      g.stroke();
    }
  }

  function drawMarks(g, toScreen, data, big_) {
    const dot = (x, z, r, col, shape) => {
      const [sx, sy] = toScreen(x, z);
      g.fillStyle = col;
      g.strokeStyle = '#000';
      g.lineWidth = 1.5;
      g.beginPath();
      if (shape === 'sq') g.rect(sx - r, sy - r, r * 2, r * 2);
      else g.arc(sx, sy, r, 0, 7);
      g.fill();
      g.stroke();
    };
    if (data.guide) {
      g.strokeStyle = data.guide.service ? '#fb923c' : '#22d3ee';
      g.lineWidth = big_ ? 4 : 3;
      g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(...toScreen(data.x, data.z));
      for (const n of data.guide.path.slice(1)) g.lineTo(...toScreen(...NODES[n]));
      g.lineTo(...toScreen(data.guide.x, data.guide.z));
      g.stroke();
    }
    if (data.jam.level > 0.5) {
      const [sx, sy] = toScreen(data.jam.x, data.jam.z);
      const [ex] = toScreen(data.jam.x + data.jam.r, data.jam.z);
      const [ox, oy] = toScreen(data.jam.x, data.jam.z + data.jam.r);
      g.fillStyle = 'rgba(239,68,68,.28)';
      g.beginPath();
      g.arc(sx, sy, Math.hypot(ox - sx, oy - sy) || Math.abs(ex - sx), 0, 7);
      g.fill();
    }
    for (const s of data.services) {
      const [sx, sy] = toScreen(s.x, s.z);
      const fuel = s.type === 'fuel';
      const r = big_ ? 10 : 8;
      g.fillStyle = fuel ? '#16a34a' : '#2563eb';
      g.strokeStyle = '#fff';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(sx, sy, r, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#fff';
      g.font = `${big_ ? 12 : 10}px "Segoe UI Emoji", sans-serif`;
      g.fillText(fuel ? '⛽' : '🔧', sx, sy + 1);
      if (big_) {
        g.font = 'bold 11px "Nirmala UI", "Segoe UI", sans-serif';
        g.lineWidth = 3;
        g.strokeStyle = '#000';
        g.strokeText(fuel ? 'CNG' : 'GARAGE', sx, sy + r + 8);
        g.fillText(fuel ? 'CNG' : 'GARAGE', sx, sy + r + 8);
      }
    }
    for (const w of data.waiting) dot(w.x, w.z, w.story ? 6.5 : 4.5, w.story ? '#e879f9' : '#fbbf24');
    if (data.guide && !data.guide.service) dot(data.guide.x, data.guide.z, 6, '#22d3ee');
  }
  function arrow(g, sx, sy, angle, size) {
    g.save();
    g.translate(sx, sy);
    g.rotate(angle);
    g.fillStyle = '#ef4444';
    g.strokeStyle = '#fff';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, -size);
    g.lineTo(size * 0.7, size * 0.8);
    g.lineTo(0, size * 0.35);
    g.lineTo(-size * 0.7, size * 0.8);
    g.closePath();
    g.stroke();
    g.fill();
    g.restore();
  }

  // minimap rotates with the auto (heading up)
  function minimap(data) {
    const g = mini;
    const S = 180;
    const zoom = 1.15;
    const rot = data.heading - Math.PI;
    g.save();
    g.clearRect(0, 0, S, S);
    g.beginPath();
    g.arc(S / 2, S / 2, S / 2 - 2, 0, 7);
    g.clip();
    g.fillStyle = '#2b3326';
    g.fillRect(0, 0, S, S);
    g.translate(S / 2, S / 2 + 20);
    g.rotate(rot);
    g.scale(zoom / SC, zoom / SC);
    const [px, pz] = P(data.x, data.z);
    g.drawImage(base, -px, -pz);
    g.restore();
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const toScreen = (x, z) => {
      const dx = (x - data.x) * zoom;
      const dz = (z - data.z) * zoom;
      return [S / 2 + dx * c - dz * s, S / 2 + 20 + dx * s + dz * c];
    };
    g.save();
    g.beginPath();
    g.arc(S / 2, S / 2, S / 2 - 2, 0, 7);
    g.clip();
    drawMarks(g, toScreen, data, false);
    g.restore();
    // off-screen destination pointer on the rim
    if (data.guide) {
      const [sx, sy] = toScreen(data.guide.x, data.guide.z);
      const d = Math.hypot(sx - 90, sy - 90);
      if (d > 84) arrow(g, 90 + ((sx - 90) / d) * 78, 90 + ((sy - 90) / d) * 78, Math.atan2(sx - 90, -(sy - 90)), 7);
    }
    arrow(g, S / 2, S / 2 + 20, 0, 9);
    // north marker
    g.fillStyle = '#fff';
    g.font = 'bold 13px sans-serif';
    g.textAlign = 'center';
    g.fillText('N', S / 2 + Math.sin(rot) * 76, S / 2 - Math.cos(rot) * 76 + 5);
  }

  function fullMap(data) {
    const cv = $('bigmap');
    const g = big;
    g.clearRect(0, 0, cv.width, cv.height);
    g.drawImage(base, 0, 0, cv.width, cv.height);
    const k = cv.width / W;
    const toScreen = (x, z) => [(x - BOUNDS.minX) * k, (z - BOUNDS.minZ) * k];
    drawMarks(g, toScreen, data, true);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(0,0,0,.85)';
    const label = (t, x, z, col, size) => {
      const [sx, sy] = toScreen(x, z);
      g.font = `bold ${size}px "Nirmala UI", sans-serif`;
      g.strokeText(t, sx, sy);
      g.fillStyle = col;
      g.fillText(t, sx, sy);
    };
    label('बड़ा तालाब  UPPER LAKE', -310, 30, '#bae6fd', 20);
    label('Lower Lake', 30, 55, '#bae6fd', 13);
    for (const p of PLACES) label(p.name, NODES[p.node][0], NODES[p.node][1] - 11, '#fff', 12);
    label('PURANA SHAHAR', 60, -270, '#fdba74', 18);
    label('SHYAMLA HILLS', -130, 355, '#bbf7d0', 18);
    label('MP NAGAR', 215, 232, '#ddd6fe', 18);
    label('ARERA COLONY', 180, 400, '#ddd6fe', 16);
    const [sx, sy] = toScreen(data.x, data.z);
    arrow(g, sx, sy, Math.PI - data.heading, 11);
  }

  function dialog(d, onChoose) {
    const el = $('dialog');
    if (!d) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    $('dlg-title').textContent = d.title;
    $('dlg-sub').textContent = d.sub;
    const box = $('dlg-choices');
    box.textContent = '';
    d.choices.forEach((c, i) => {
      const b = document.createElement('button');
      b.textContent = `${i + 1}. ${c}`;
      b.onclick = () => dialog.handler(i);
      box.appendChild(b);
    });
  }

  function journal(j) {
    const body = $('j-body');
    body.textContent = '';
    const add = (tag, textContent, cls = '') => body.appendChild(Object.assign(document.createElement(tag), { textContent, className: cls }));
    add('h3', `Day ${j.day} targets`);
    for (const q of j.goals) add('p', `${q.done ? '✅' : '⬜'} ${q.label}  (${q.have}/${q.need}) · ₹${q.reward}`, q.done ? 'done' : '');
    add('h3', 'Auto rent');
    add('p', `₹${j.rent} to Seth ji at midnight${j.debt ? ` · overdue ₹${j.debt}` : ''}`, j.debt ? 'owe' : '');
    add('h3', 'Regulars');
    for (const s of j.stories) {
      add('b', `${s.title} · ${s.name} (${s.ch}/${s.total})`);
      add('p', s.status);
    }
  }

  function shop(state, buy) {
    const body = $('s-body');
    body.textContent = '';
    const add = (parent, tag, textContent, cls = '') => parent.appendChild(Object.assign(document.createElement(tag), { textContent, className: cls }));
    const roam = state.mode === 'roam';
    add(body, 'p', roam ? 'Free Roam: try anything. Borrowed parts go back when you start a shift.' : `Cash ₹${state.cash}`);
    const g = state.garage;
    for (const group of CATALOG) {
      add(body, 'h3', group.group);
      const grid = add(body, 'div', '', 'grid');
      for (const item of group.items) {
        const have = owns(g, item.id);
        const on = group.slot ? g[group.slot] === item.id : have;
        const b = add(grid, 'button', `${item.name}${on ? ' ✓' : have ? '' : roam ? '' : ` · ₹${item.price}`}`, on ? 'on' : '');
        if (item.body !== undefined) b.style.borderLeft = `10px solid #${item.body.toString(16).padStart(6, '0')}`;
        b.onclick = () => buy(item.id);
      }
    }
    add(body, 'h3', 'Slogan on the back');
    add(body, 'button', `${SLOGANS[g.slogan]}  ↻`).onclick = () => buy('slogan');
  }

  return {
    shop, journal, text, watch, minimap, fullMap, dialog,
    toast(msg) {
      const el = $('toast');
      el.textContent = msg;
      el.classList.add('show');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => el.classList.remove('show'), 4200);
    },
    subtitle(who, msg) {
      const el = $('subtitle');
      el.textContent = `${who}: “${msg}”`;
      el.classList.add('show');
      clearTimeout(subTimer);
      subTimer = setTimeout(() => el.classList.remove('show'), 3800);
    },
    discover(l, n, total) {
      const el = $('discover');
      el.textContent = '';
      const h = document.createElement('b');
      fitTitle(h, `📍 ${l.name}  (${n}/${total})`);
      const p = document.createElement('span');
      p.textContent = l.note;
      el.append(h, p);
      el.classList.add('show');
      clearTimeout(el._t);
      el._t = setTimeout(() => el.classList.remove('show'), 6000);
    },
    prompt(msg, kind) {
      text('prompt', msg);
      $('prompt').hidden = !msg;
      $('btn-act').classList.toggle('ready', !!kind);
    },
  };
  function fitTitle(el, t) {
    el.textContent = t;
  }
}
