// Small geometry that makes the city feel lived in. Everything is batched, so it adds few draw calls.
import { pick } from './util.js';
import { EDGES, NODES, ADJ, heightAt } from './map.js';

const BRIGHT = [0xff4d6d, 0xffd166, 0x4ade80, 0x60a5fa, 0xf472b6, 0xfb923c];

/**
 * Depth and clutter on one building front.
 * b: {x,y,z,yaw,w,d,h,floors,fx,fz,gali,old,residential,setback}
 */
export function dressBuilding(batch, rng, b) {
  const tx = Math.cos(b.yaw);
  const tz = -Math.sin(b.yaw);
  // box in the facade's own frame: u along the wall, v up, out away from it
  const put = (u, v, out, su, sv, so, color) =>
    batch.box(b.x + tx * u + b.fx * (b.d / 2 + out), b.y + v, b.z + tz * u + b.fz * (b.d / 2 + out), su, sv, so, color, b.yaw);
  const trim = b.old ? pick(rng, [0xf3e9d2, 0x8d5b3a, 0x2f7a67]) : 0xe5e7eb;

  // floor bands, corner pilasters, window sills and shades
  for (let f = 0; f < b.floors; f++) {
    const base = 3.4 + f * 3;
    put(0, base, 0.09, b.w, 0.16, 0.2, trim);
    for (const k of [-1, 0, 1]) {
      const u = k * b.w * 0.3;
      put(u, base + 0.68, 0.14, b.w * 0.2, 0.09, 0.26, trim);
      if (rng() < 0.6) put(u, base + 2.45, 0.2, b.w * 0.22, 0.07, 0.42, b.old ? 0x6b4f2e : 0x94a3b8);
    }
    if (rng() < (b.old ? 0.18 : 0.35)) put((rng() - 0.5) * b.w * 0.7, base + 1.2, 0.24, 0.8, 0.5, 0.38, 0xd1d5db); // AC or cooler
  }
  for (const side of [-1, 1]) put(side * (b.w / 2 - 0.12), b.h / 2, 0.09, 0.22, b.h, 0.2, trim);
  // parapet with little posts
  put(0, b.h + 0.85, -0.05, b.w, 0.12, 0.12, trim);
  for (let u = -b.w / 2 + 0.3; u < b.w / 2; u += 0.9) put(u, b.h + 0.65, -0.05, 0.12, 0.4, 0.12, trim);

  // washing on a line
  if (b.floors && rng() < (b.old || b.residential ? 0.3 : 0.05)) {
    put(0, 5.25, 0.55, b.w * 0.7, 0.025, 0.025, 0x27272a);
    for (let k = -2; k <= 2; k++) put(k * b.w * 0.13, 4.9, 0.55, 0.45, 0.65, 0.04, pick(rng, BRIGHT));
  }
  if (b.residential) return;

  // shop front: step, side posts, half-rolled shutter
  put(0, 0.1, 0.28, b.w * 0.94, 0.22, 0.55, 0x9b8f80);
  for (const side of [-1, 1]) put(side * b.w * 0.47, 1.7, 0.16, 0.18, 3.4, 0.3, 0x57534e);
  if (rng() < 0.3) put(0, 2.2, 0.1, b.w * 0.82, 0.3, 0.14, 0x78716c);
  // vertical signboard sticking out into the street
  if (rng() < 0.3) {
    const u = (rng() < 0.5 ? -1 : 1) * b.w * 0.45;
    const color = pick(rng, BRIGHT);
    put(u, 3.6, 0.35, 0.09, 1.5, 0.55, color);
    for (let k = 0; k < 4; k++) put(u, 3.1 + k * 0.34, 0.35, 0.11, 0.1, 0.4, 0xfffbeb);
  }
  // goods stacked outside, only where the pavement has room
  const room = b.setback - 0.35;
  if (room > 0.5 && rng() < 0.55) {
    const u = (rng() - 0.5) * b.w * 0.6;
    for (let k = 0; k < 3; k++) {
      const s = 0.42 - k * 0.06;
      put(u + (k % 2) * 0.1, 0.22 + k * 0.36, Math.min(room, 0.55), s + 0.15, 0.34, s, pick(rng, [0x8b5a2b, 0xa16207, 0x1d4ed8, 0x15803d]));
    }
    for (let k = 1; k < 4; k++) put(u + k * 0.42, 0.45, Math.min(room, 0.55), 0.3, 0.5, 0.3, pick(rng, BRIGHT));
  }
}

/** Parked scooters, power lines, festive lights and dustbins. */
export function streetDetail(batch, colliders, rng, clear) {
  for (const e of EDGES) {
    const yaw = Math.atan2(e.dx, e.dz);
    const at = (s, o) => [e.ax + e.dx * s + e.dz * o, e.az + e.dz * s - e.dx * o];
    // scooters parked along the kerb
    if (e.type !== 'gali' && e.type !== 'vip') {
      for (let s = 18; s < e.len - 18; s += 9 + rng() * 22) {
        const side = rng() < 0.5 ? 1 : -1;
        const [x, z] = at(s, side * (e.w / 2 + 0.75));
        if (!clear(x, z, 0.7)) continue;
        const y = heightAt(x, z);
        const color = pick(rng, [0x111827, 0xb91c1c, 0x1d4ed8, 0xd1d5db, 0x0f766e]);
        const lean = yaw + 0.9 * side;
        const fx = Math.sin(lean);
        const fz = Math.cos(lean);
        for (const k of [-0.5, 0.5]) batch.add('cyl', x + fx * k, y + 0.27, z + fz * k, 0.52, 0.12, 0.52, 0x111111, lean, 'solid', 0, Math.PI / 2);
        batch.box(x, y + 0.5, z, 0.3, 0.3, 0.95, color, lean);
        batch.box(x - fx * 0.2, y + 0.72, z - fz * 0.2, 0.28, 0.1, 0.55, 0x18181b, lean);
        batch.box(x + fx * 0.45, y + 0.8, z + fz * 0.45, 0.14, 0.55, 0.14, color, lean);
        batch.box(x + fx * 0.45, y + 1.08, z + fz * 0.45, 0.6, 0.05, 0.05, 0x27272a, lean);
        colliders.circle(x, z, 0.35);
      }
    }
    // power poles with sagging wires
    if (e.type === 'street' && e.len > 30) {
      let last = null;
      for (let s = 9; s < e.len - 8; s += 24) {
        const [x, z] = at(s, -(e.w / 2 + 0.55));
        if (!clear(x, z, 0.2)) {
          last = null;
          continue;
        }
        const y = heightAt(x, z);
        batch.box(x, y + 3.6, z, 0.2, 7.2, 0.2, 0x8a817c);
        batch.box(x, y + 6.9, z, 1.2, 0.1, 0.1, 0x57534e, yaw);
        colliders.circle(x, z, 0.16);
        if (last) {
          for (const off of [-0.45, 0.45]) {
            const mx = (x + last.x) / 2 + e.dz * off;
            const mz = (z + last.z) / 2 - e.dx * off;
            batch.box(mx, (y + last.y) / 2 + 6.75, mz, 0.025, 0.025, Math.hypot(x - last.x, z - last.z), 0x18181b, yaw);
          }
        }
        last = { x, y, z };
      }
    }
    // strings of coloured bulbs across the bazaar
    const bazaar = ['chowk', 'g1', 'g2', 'g6', 'newmkt'];
    if (bazaar.includes(e.a) || bazaar.includes(e.b)) {
      for (let s = 8; s < e.len - 6; s += 9) {
        const n = Math.ceil(e.w / 0.55);
        for (let i = 0; i <= n; i++) {
          const t = i / n;
          const [x, z] = at(s, (t - 0.5) * (e.w + 0.8));
          const y = heightAt(x, z) + 5 - Math.sin(t * Math.PI) * 0.45;
          batch.add('ball', x, y, z, 0.16, 0.2, 0.16, BRIGHT[i % BRIGHT.length], 0, 'glow');
        }
      }
    }
  }
  // dustbins near junctions
  for (const [id, [nx, nz]] of Object.entries(NODES)) {
    const e = ADJ[id][0].e;
    const x = nx + e.dz * (e.w / 2 + 1.2);
    const z = nz - e.dx * (e.w / 2 + 1.2);
    if (rng() < 0.5 && clear(x, z, 0.5)) {
      batch.add('cyl', x, heightAt(x, z) + 0.45, z, 0.7, 0.9, 0.7, 0x15803d);
      colliders.circle(x, z, 0.4);
    }
  }
}

/** A bazaar gateway spanning a road: pillars stand clear of the carriageway. */
export function gateway(batch, colliders, a, b, t, color) {
  const e = EDGES.find((q) => q.a === a && q.b === b);
  const s = e.len * t;
  const x = e.ax + e.dx * s;
  const z = e.az + e.dz * s;
  const y = heightAt(x, z);
  const yaw = Math.atan2(e.dx, e.dz);
  const half = e.w / 2 + 0.55;
  for (const side of [-1, 1]) {
    const px = x + e.dz * side * half;
    const pz = z - e.dx * side * half;
    batch.box(px, y + 3.2, pz, 0.9, 6.4, 1.2, color, yaw);
    batch.add('dome', px, y + 7.9, pz, 1.1, 1.3, 1.1, 0xf8fafc);
    colliders.box(px, pz, 0.45, 0.6, yaw);
  }
  batch.box(x, y + 6.6, z, half * 2 + 0.9, 1.3, 1, color, yaw);
  batch.box(x, y + 7.35, z, half * 2 + 1.1, 0.2, 1.2, 0xf3e9d2, yaw);
  for (let k = -3; k <= 3; k++) batch.add('dome', x + e.dz * k * (half / 3.6), y + 7.45, z - e.dx * k * (half / 3.6), 0.5, 0.6, 0.5, 0xf3e9d2);
  return { x, y, z, yaw, width: half * 2 };
}

/** Extra architecture on the existing landmarks plus two new ones. */
export function landmarkDetail({ batch, colliders, plot, landmarks }) {
  // Taj-ul-Masajid: courtyard walls, arched gate, rooftop chhatris and the ablution tank
  {
    const x = -122;
    const z = -228;
    const y = heightAt(x, z);
    for (const side of [-1, 1]) {
      batch.box(x + side * 22.5, y + 2.4, z, 1, 3.6, 34, 0xc9785f);
      colliders.box(x + side * 22.5, z, 0.5, 17, 0);
      for (let k = -15; k <= 15; k += 3) batch.add('dome', x + side * 22.5, y + 4.2, z + k, 1.1, 1.4, 1.1, 0xf7f3ee);
      batch.box(x + side * 13, y + 2.4, z + 17.5, 18, 3.6, 1, 0xc9785f);
      colliders.box(x + side * 13, z + 17.5, 9, 0.5, 0);
    }
    batch.box(x, y + 5.6, z + 17.5, 9, 1.4, 1.4, 0xc9785f);
    for (const side of [-1, 1]) batch.box(x + side * 4, y + 3.4, z + 17.5, 1.2, 5, 1.4, 0xb8694f);
    batch.box(x, y + 1.35, z + 8, 9, 0.3, 6, 0x5ba4b8);
    for (let k = -4; k <= 4; k++) {
      batch.add('cyl', x + k * 4, y + 13.6, z, 0.3, 1.2, 0.3, 0xf1e3d6);
      batch.add('dome', x + k * 4, y + 14.2, z, 1.2, 1.4, 1.2, 0xf7f3ee);
    }
  }
  // Bhopal Junction: clock tower and platform roof
  {
    batch.box(270, 17, -272, 6, 8, 6, 0xd97757);
    batch.add('dome', 270, 21, -272, 6.5, 6, 6.5, 0xf1e3d6);
    batch.add('cyl', 270, 18, -268.8, 3.4, 0.2, 3.4, 0xfffbeb, 0, 'solid', Math.PI / 2);
    batch.box(270, 18.5, -268.6, 0.15, 1.2, 0.1, 0x111111);
    batch.box(270.45, 18, -268.6, 0.9, 0.15, 0.1, 0x111111);
    batch.box(270, 4.6, -297, 74, 0.3, 6, 0x64748b);
    for (let k = -6; k <= 6; k++) batch.box(270 + k * 6, 2.3, -297, 0.25, 4.6, 0.25, 0x475569);
  }
  // Gohar Mahal: the lakeside palace of Bhopal's first woman ruler
  const gohar = plot(-30, -8, 11);
  if (gohar) {
    const { x, z, y } = gohar;
    batch.box(x, y + 3.2, z, 16, 6.4, 9, 0xe6d3b0);
    for (let k = -3; k <= 3; k++) {
      batch.box(x + k * 2.1, y + 2, z + 4.55, 1.3, 2.8, 0.15, 0x6b4423);
      batch.add('dome', x + k * 2.1, y + 3.4, z + 4.55, 1.3, 1.3, 0.2, 0x6b4423);
      batch.box(x + k * 2.1, y + 5.2, z + 4.55, 1.1, 1.3, 0.12, 0x2f7a67);
    }
    batch.box(x, y + 4.4, z + 5, 17, 0.25, 1.2, 0x8d6e4a);
    for (const side of [-1, 1]) {
      batch.add('cyl', x + side * 7.4, y + 7.4, z + 3.6, 2.2, 2, 2.2, 0xe6d3b0);
      batch.add('dome', x + side * 7.4, y + 8.4, z + 3.6, 2.8, 3, 2.8, 0x9a7b56);
    }
    colliders.box(x, z, 8, 4.5, 0);
    landmarks.push({ name: 'Gohar Mahal', x, z, r: 12, note: 'Built around 1820 for Qudsia Begum, mixing Hindu and Mughal styles.' });
  }
  // Iqbal Maidan: a lawn with the poet's falcon on a column
  const iqbal = plot(20, -28, 8);
  if (iqbal) {
    const { x, z, y } = iqbal;
    batch.box(x, y + 0.12, z, 14, 0.2, 14, 0x5c8a45);
    batch.add('cyl', x, y + 0.5, z, 4, 0.8, 4, 0xd6d3d1);
    batch.add('cyl', x, y + 3.6, z, 1, 5.6, 1, 0xf1f5f9);
    batch.add('ball', x, y + 7, z, 1.3, 1, 1.8, 0x8a6d3b);
    for (const side of [-1, 1]) batch.add('box', x + side * 1.5, y + 7.4, z, 2.2, 0.18, 0.9, 0xb8902f, 0, 'solid', 0, side * 0.4);
    colliders.circle(x, z, 2);
    landmarks.push({ name: 'Iqbal Maidan', x, z, r: 12, note: 'Named for the poet Iqbal, whose falcon (shaheen) crowns the column.' });
  }
}
