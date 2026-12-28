// Stylised, compressed map of Bhopal. x = east, z = south (so north is -z).
import { clamp, smooth } from './util.js';

export const BOUNDS = { minX: -460, maxX: 340, minZ: -330, maxZ: 440 };

export const NODES = {
  // VIP Road and lakefront
  lalghati: [-385, -240], vip1: [-305, -218], vip2: [-225, -175], vip3: [-150, -108], rajabhoj: [-92, -48], kamla: [-55, 12],
  kpark: [-52, 68], poly: [-28, 132],
  // Shyamla Hills, south shore
  boat: [-105, 178], bharat: [-165, 232], vanvihar: [-285, 252], museum: [-190, 305], shyam: [-105, 292], shyam2: [-30, 250],
  // New Market, Arera, MP Nagar
  newmkt: [35, 205], tt: [-5, 170], dbcity: [105, 195], board: [180, 185], mp1: [255, 190], mp2: [255, 275], mp3: [180, 275],
  mpn: [255, 115], arera1: [180, 355], arera2: [95, 355], arera3: [95, 285], arera4: [265, 355], ahill: [105, 122],
  // Link road north
  jyoti: [185, 70], link1: [225, -30], link2: [250, -140], station: [225, -250],
  // Old Bhopal main roads
  moti: [-18, -62], sultania: [-42, -135], taj: [-72, -188], royal: [-20, -225], hamidia: [90, -248],
  chowk: [72, -125], itwara: [150, -130], budhwara: [130, -55], jumerati: [150, -200],
  // Galis
  g1: [30, -92], g2: [42, -150], g3: [18, -178], g4: [78, -186], g5: [112, -160], g6: [108, -105], g7: [68, -72],
  g8: [112, -215], g9: [52, -212], g10: [18, -124], g11: [183, -92], g12: [190, -168], g13: [92, -30],
};

// [a, b, width, type, name]
const E = (a, b, w, type, name) => ({ a, b, w, type, name });
export const EDGES = [
  E('lalghati', 'vip1', 16, 'vip', 'VIP Road'), E('vip1', 'vip2', 16, 'vip', 'VIP Road'), E('vip2', 'vip3', 16, 'vip', 'VIP Road'),
  E('vip3', 'rajabhoj', 16, 'vip', 'VIP Road'), E('rajabhoj', 'kamla', 14, 'vip', 'VIP Road'),
  E('kamla', 'kpark', 12, 'main', 'Kamla Park Road'), E('kpark', 'poly', 12, 'main', 'Kamla Park Road'),
  E('poly', 'boat', 10, 'main', 'Lake View Road'), E('boat', 'bharat', 10, 'main', 'Lake View Road'),
  E('bharat', 'vanvihar', 9, 'street', 'Van Vihar Road'), E('vanvihar', 'museum', 8, 'street', 'Shyamla Hills Road'),
  E('museum', 'shyam', 8, 'street', 'Shyamla Hills Road'), E('shyam', 'bharat', 8, 'street', 'Shyamla Hills Road'),
  E('shyam', 'shyam2', 8, 'street', 'Shyamla Hills Road'), E('shyam2', 'newmkt', 9, 'street', 'Shyamla Hills Road'),
  E('poly', 'tt', 13, 'main', 'TT Nagar Road'), E('tt', 'newmkt', 13, 'main', 'TT Nagar Road'),
  E('newmkt', 'dbcity', 15, 'main', 'Link Road No.1'), E('dbcity', 'board', 15, 'main', 'Link Road No.1'),
  E('poly', 'ahill', 9, 'street', 'Arera Hills Road'), E('ahill', 'jyoti', 9, 'street', 'Arera Hills Road'),
  E('board', 'mp1', 16, 'main', 'MP Nagar Zone-I Road'), E('mp1', 'mp2', 14, 'main', 'MP Nagar Zone-II Road'),
  E('mp2', 'mp3', 14, 'main', 'MP Nagar Zone-II Road'), E('mp3', 'board', 14, 'main', 'Press Complex Road'),
  E('mpn', 'mp1', 12, 'main', 'MP Nagar Road'), E('jyoti', 'mpn', 12, 'main', 'MP Nagar Road'),
  E('jyoti', 'board', 15, 'main', 'Hoshangabad Road'), E('mp3', 'arera1', 11, 'street', 'Arera Colony Main Road'),
  E('arera1', 'arera2', 9, 'street', 'E-4 Arera Colony'), E('arera2', 'arera3', 9, 'street', '10 No. Market Road'),
  E('arera3', 'mp3', 9, 'street', 'Bittan Market Road'), E('arera3', 'newmkt', 10, 'street', 'Bittan Market Road'),
  E('mp2', 'arera4', 9, 'street', 'Arera Extension'), E('arera4', 'arera1', 9, 'street', 'Arera Extension'),
  E('jyoti', 'link1', 15, 'main', 'Link Road No.2'), E('link1', 'link2', 15, 'main', 'Link Road No.2'),
  E('link2', 'station', 14, 'main', 'Station Road'),
  E('kamla', 'moti', 11, 'main', 'Moti Masjid Road'), E('moti', 'sultania', 10, 'street', 'Sultania Road'),
  E('sultania', 'taj', 10, 'street', 'Sultania Road'), E('taj', 'royal', 10, 'street', 'Royal Market Road'),
  E('royal', 'hamidia', 12, 'main', 'Hamidia Road'), E('hamidia', 'station', 12, 'main', 'Hamidia Road'),
  E('lalghati', 'taj', 11, 'main', 'Lalghati - Idgah Road'),
  E('moti', 'g1', 7, 'street', 'Peer Gate'), E('g1', 'chowk', 6, 'gali', 'Chowk Bazaar'), E('g1', 'g10', 4.6, 'gali', 'Ibrahimpura Gali'),
  E('g10', 'sultania', 4.6, 'gali', 'Ibrahimpura Gali'), E('g10', 'g2', 4.6, 'gali', 'Lakherapura Gali'),
  E('g2', 'chowk', 6, 'gali', 'Chowk Bazaar'), E('g2', 'g3', 4.6, 'gali', 'Lakherapura Gali'), E('g3', 'royal', 4.8, 'gali', 'Loha Bazaar Gali'),
  E('g3', 'g9', 4.4, 'gali', 'Loha Bazaar Gali'), E('g9', 'g4', 4.6, 'gali', 'Sarafa Gali'), E('g9', 'hamidia', 5, 'gali', 'Ghoda Nakkas'),
  E('g4', 'chowk', 5.4, 'gali', 'Sarafa Chowk'), E('g4', 'g8', 4.6, 'gali', 'Jumerati Gali'), E('g8', 'jumerati', 5, 'gali', 'Jumerati Gali'),
  E('g8', 'hamidia', 5, 'gali', 'Jumerati Gali'), E('g4', 'g5', 4.6, 'gali', 'Itwara Gali'), E('g5', 'itwara', 5, 'gali', 'Itwara Gali'),
  E('g5', 'g6', 4.4, 'gali', 'Qazi Camp Gali'), E('g6', 'chowk', 6, 'gali', 'Chowk Bazaar'), E('g6', 'budhwara', 5.4, 'gali', 'Budhwara Gali'),
  E('g6', 'g7', 4.6, 'gali', 'Azad Market'), E('g7', 'g1', 4.8, 'gali', 'Azad Market'), E('g7', 'g13', 5, 'gali', 'Azad Market'),
  E('g13', 'budhwara', 5, 'gali', 'Talaiya Gali'), E('g13', 'kamla', 6, 'street', 'Talaiya Road'),
  E('budhwara', 'itwara', 8, 'street', 'Budhwara Road'), E('itwara', 'jumerati', 8, 'street', 'Itwara Road'),
  E('jumerati', 'station', 9, 'street', 'Jumerati Road'), E('itwara', 'g11', 5, 'gali', 'Mangalwara Gali'),
  E('g11', 'link1', 8, 'street', 'Bhopal Talkies Link'), E('g11', 'g12', 4.8, 'gali', 'Mangalwara Gali'),
  E('g12', 'jumerati', 5, 'gali', 'Mangalwara Gali'), E('g12', 'link2', 8, 'street', 'Bhopal Talkies Link'),
];

export const ROUNDABOUTS = [
  { node: 'lalghati', r: 8 }, { node: 'poly', r: 7 }, { node: 'board', r: 8 }, { node: 'newmkt', r: 6 }, { node: 'jyoti', r: 7 },
];

for (const e of EDGES) {
  const [ax, az] = NODES[e.a];
  const [bx, bz] = NODES[e.b];
  Object.assign(e, { ax, az, bx, bz, len: Math.hypot(bx - ax, bz - az) });
  e.dx = (bx - ax) / e.len;
  e.dz = (bz - az) / e.len;
}

export const ADJ = {};
for (const e of EDGES) {
  (ADJ[e.a] ||= []).push({ to: e.b, e });
  (ADJ[e.b] ||= []).push({ to: e.a, e });
}

export const UPPER_LAKE = [
  [-460, -218], [-380, -214], [-305, -196], [-232, -156], [-160, -92], [-104, -32], [-70, 22], [-68, 75], [-52, 122],
  [-108, 162], [-172, 214], [-285, 230], [-365, 248], [-460, 262],
];
export const LOWER_LAKE = [[-28, 36], [32, 8], [90, 28], [92, 72], [40, 96], [-12, 88], [-38, 60]];
export const LAKES = [UPPER_LAKE, LOWER_LAKE];

export function pointInPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

export function segDist(x, z, ax, az, bx, bz) {
  const vx = bx - ax;
  const vz = bz - az;
  const t = clamp(((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz || 1), 0, 1);
  return Math.hypot(x - ax - vx * t, z - az - vz * t);
}

export const inLake = (x, z) => LAKES.some((p) => pointInPoly(x, z, p));
export function lakeDist(x, z) {
  if (inLake(x, z)) return 0;
  let d = 1e9;
  for (const p of LAKES) {
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) d = Math.min(d, segDist(x, z, p[j][0], p[j][1], p[i][0], p[i][1]));
  }
  return d;
}

// Hills: Shyamla and Arera. Flattened near water.
const HILLS = [
  { x: -108, z: 300, r: 58, h: 15 },
  { x: -215, z: 318, r: 48, h: 11 },
  { x: 96, z: 122, r: 34, h: 9 },
];
export function heightAt(x, z) {
  let h = 0;
  for (const k of HILLS) {
    const d2 = (x - k.x) ** 2 + (z - k.z) ** 2;
    if (d2 < k.r * k.r * 6) h += k.h * Math.exp(-d2 / (k.r * k.r));
  }
  return h < 0.05 ? 0 : h * smooth(4, 42, lakeDist(x, z));
}

/** Nearest road edge to a point: {edge, dist} (dist measured from the centre line). */
export function nearestRoad(x, z) {
  let best = null;
  let bd = 1e9;
  for (const e of EDGES) {
    const d = segDist(x, z, e.ax, e.az, e.bx, e.bz);
    if (d - e.w / 2 < bd) {
      bd = d - e.w / 2;
      best = e;
    }
  }
  return { edge: best, dist: segDist(x, z, best.ax, best.az, best.bx, best.bz), off: bd };
}

export function zoneAt(x, z) {
  if (x > -45 && z < 2 && x < 205) return 'Purana Shahar (Old Bhopal)';
  if (x >= 195 && z < 40) return 'Station - Hamidia Road';
  if (x < -40 && z < 110) return 'VIP Road Lakefront';
  if (x < -40) return 'Shyamla Hills';
  if (x > 150 && z > 90 && z < 295) return 'MP Nagar';
  if (z >= 265) return 'Arera Colony';
  if (x < 12 && z > 215) return 'Shyamla Hills';
  if (z > 145) return 'New Market - TT Nagar';
  if (z > 2) return 'Kamla Park - Arera Hills';
  return 'Hamidia - Royal Market';
}
export const HOODS = ['Old Bhopal', 'Lakefront', 'Shyamla Hills', 'New Market', 'MP Nagar', 'Arera'];
export function hoodAt(x, z) {
  const n = zoneAt(x, z);
  if (n.includes('Old') || n.includes('Station') || n.includes('Hamidia')) return 'Old Bhopal';
  if (n.includes('Lakefront')) return 'Lakefront';
  if (n.includes('Shyamla')) return 'Shyamla Hills';
  if (n.includes('MP')) return 'MP Nagar';
  if (n.includes('Arera Colony')) return 'Arera';
  return 'New Market';
}

/** Passenger destinations / hail points. Each is anchored to a road node. */
export const PLACES = [
  { id: 'lalghati', name: 'Lalghati Square', node: 'lalghati' },
  { id: 'vip2', name: 'VIP Road Viewpoint', node: 'vip2' },
  { id: 'rajabhoj', name: 'Raja Bhoj Setu', node: 'rajabhoj' },
  { id: 'kamla', name: 'Kamla Park', node: 'kamla' },
  { id: 'boat', name: 'Boat Club', node: 'boat' },
  { id: 'bharat', name: 'Bharat Bhavan', node: 'bharat' },
  { id: 'vanvihar', name: 'Van Vihar Gate', node: 'vanvihar' },
  { id: 'museum', name: 'Manav Sangrahalaya', node: 'museum' },
  { id: 'newmkt', name: 'New Market', node: 'newmkt' },
  { id: 'dbcity', name: 'DB City Mall', node: 'dbcity' },
  { id: 'board', name: 'Board Office Square', node: 'board' },
  { id: 'mp2', name: 'MP Nagar Zone-II Coaching', node: 'mp2' },
  { id: 'arera2', name: '10 No. Market, Arera', node: 'arera2' },
  { id: 'ahill', name: 'Birla Mandir', node: 'ahill' },
  { id: 'station', name: 'Bhopal Junction', node: 'station' },
  { id: 'taj', name: 'Taj-ul-Masajid', node: 'taj' },
  { id: 'chowk', name: 'Chowk Bazaar', node: 'chowk' },
  { id: 'itwara', name: 'Itwara', node: 'itwara' },
  { id: 'moti', name: 'Moti Masjid', node: 'moti' },
  { id: 'jumerati', name: 'Jumerati Gate', node: 'jumerati' },
];

/** Dijkstra over the road graph; returns a list of node ids. */
export function route(from, to) {
  const dist = { [from]: 0 };
  const prev = {};
  const open = new Set([from]);
  const done = new Set();
  while (open.size) {
    let u = null;
    for (const n of open) if (u === null || dist[n] < dist[u]) u = n;
    open.delete(u);
    if (u === to) break;
    done.add(u);
    for (const { to: v, e } of ADJ[u]) {
      if (done.has(v)) continue;
      const d = dist[u] + e.len * (e.type === 'gali' ? 1.35 : 1);
      if (dist[v] === undefined || d < dist[v]) {
        dist[v] = d;
        prev[v] = u;
        open.add(v);
      }
    }
  }
  const path = [to];
  while (path[0] !== from && prev[path[0]]) path.unshift(prev[path[0]]);
  return path;
}
export function routeLength(path) {
  let d = 0;
  for (let i = 1; i < path.length; i++) {
    const a = NODES[path[i - 1]];
    const b = NODES[path[i]];
    d += Math.hypot(a[0] - b[0], a[1] - b[1]);
  }
  return d;
}
export function nearestNode(x, z) {
  let best = null;
  let bd = 1e9;
  for (const [id, [nx, nz]] of Object.entries(NODES)) {
    const d = Math.hypot(nx - x, nz - z);
    if (d < bd) {
      bd = d;
      best = id;
    }
  }
  return best;
}

/** A kerb-side spot on the left of a road leaving the given node. */
export function kerbSpot(nodeId, along = 16, pickIndex = 0) {
  const list = ADJ[nodeId];
  const { to, e } = list[pickIndex % list.length];
  const [ax, az] = NODES[nodeId];
  const [bx, bz] = NODES[to];
  const d = Math.min(along, e.len * 0.55);
  const ux = (bx - ax) / e.len;
  const uz = (bz - az) / e.len;
  const side = e.w / 2 + (e.type === 'gali' ? -0.5 : 0.6);
  return { x: ax + ux * d + uz * side, z: az + uz * d - ux * side, faceX: -uz, faceZ: ux };
}

/** Weighted random road: busy commercial areas get more life. */
export function busyEdge(rng, filter = () => true) {
  const list = EDGES.filter(filter);
  const weight = (e) => {
    const z = zoneAt((e.ax + e.bx) / 2, (e.az + e.bz) / 2);
    return e.len * (z.includes('Old') ? 2.2 : z.includes('MP') || z.includes('New') ? 2 : z.includes('Shyamla') ? 0.5 : 1);
  };
  let r = rng() * list.reduce((s, e) => s + weight(e), 0);
  for (const e of list) {
    r -= weight(e);
    if (r <= 0) return e;
  }
  return list[list.length - 1];
}
