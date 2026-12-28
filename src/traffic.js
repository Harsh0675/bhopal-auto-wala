// Road users: vehicles that obey signals and overtake, cows, and the rush-hour Chowk jam.
import * as THREE from 'three';
import { makeRng, pick, smooth, clamp } from './util.js';
import { EDGES, ADJ, NODES, ROUNDABOUTS, heightAt, busyEdge } from './map.js';
import { makeAuto, makeTwoWheeler, makeCar, makeBus, makeCow, part } from './models.js';

const rng = makeRng(1984);

const SIGNAL_NODES = ['kamla', 'moti', 'itwara', 'station', 'link1', 'mp1', 'mp3'];
// seconds: [end of group 0 green, yellow, all red, group 1 green, yellow, all red]
const CYCLE = [12, 15, 17, 29, 32, 34];
const PERIOD = CYCLE[5];

export function createTraffic(scene, world) {
  let clock = 0;

  /* ---------- traffic signals ---------- */
  const signals = {};
  const lampGeo = new THREE.SphereGeometry(0.17, 10, 8);
  const lineMat = new THREE.MeshStandardMaterial({ color: 0xf4f4ef, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -4 });
  SIGNAL_NODES.forEach((id, n) => {
    const [nx, nz] = NODES[id];
    const stop = Math.max(...ADJ[id].map((a) => a.e.w)) / 2 + 3.5;
    const lamps = [0, 1].map(() => [0, 1, 2].map(() => new THREE.MeshBasicMaterial({ color: 0x222222 })));
    const sig = { id, x: nx, z: nz, stop, offset: n * 7.3, lamps, approaches: [] };
    let axis = null;
    for (const { to, e } of ADJ[id]) {
      const [fx, fz] = NODES[to];
      const ux = (nx - fx) / e.len;
      const uz = (nz - fz) / e.len;
      axis ||= [ux, uz];
      // roads roughly in line with the first one share its green
      const group = Math.abs(ux * axis[0] + uz * axis[1]) > 0.7 ? 0 : 1;
      sig.approaches.push({ e, ux, uz, group, prev: null });
      if (e.len < stop + 4) continue;
      const side = e.w / 2 + 0.5;
      const x = nx - ux * stop + uz * side;
      const z = nz - uz * stop - ux * side;
      const y = heightAt(x, z);
      const post = new THREE.Group();
      post.position.set(x, y, z);
      post.rotation.y = Math.atan2(-ux, -uz);
      part(post, 0x27272a, 0.18, 3.6, 0.18, 0, 1.8, 0);
      part(post, 0x111111, 0.55, 1.45, 0.34, 0, 4.2, 0);
      lamps[group].forEach((m, i) => part(post, m, 1, 1, 1, 0, 4.65 - i * 0.45, 0.17, lampGeo).castShadow = false);
      scene.add(post);
      world.colliders.circle(x, z, 0.2);
      const line = new THREE.Mesh(new THREE.PlaneGeometry(e.w / 2 - 0.3, 0.45).rotateX(-Math.PI / 2), lineMat);
      const lx = nx - ux * (stop - 0.3) + uz * (e.w / 4);
      const lz = nz - uz * (stop - 0.3) - ux * (e.w / 4);
      line.position.set(lx, heightAt(lx, lz) + 0.13, lz);
      line.rotation.y = Math.atan2(ux, uz);
      scene.add(line);
    }
    signals[id] = sig;
  });

  /** {colour, left} for one group of a signal right now */
  function light(sig, group) {
    let t = (clock + sig.offset) % PERIOD;
    if (group === 1) t = (t + PERIOD - CYCLE[2]) % PERIOD;
    if (t < CYCLE[0]) return { colour: 'green', left: CYCLE[0] - t };
    if (t < CYCLE[1]) return { colour: 'yellow', left: CYCLE[1] - t };
    return { colour: 'red', left: PERIOD - t };
  }
  const LAMP = { red: [0xff3b30, 0x3a2a05, 0x07300f], yellow: [0x3a0a08, 0xffcc00, 0x07300f], green: [0x3a0a08, 0x3a2a05, 0x22ff66] };
  function paintSignals() {
    for (const sig of Object.values(signals)) {
      sig.lamps.forEach((set, group) => {
        const { colour } = light(sig, group);
        set.forEach((m, i) => m.color.setHex(LAMP[colour][i]));
      });
    }
  }

  /** The approach the player is currently driving along towards a signal. */
  function approachFor(player, reach) {
    const fx = Math.sin(player.heading);
    const fz = Math.cos(player.heading);
    for (const sig of Object.values(signals)) {
      if (Math.abs(sig.x - player.x) > reach + 20 || Math.abs(sig.z - player.z) > reach + 20) continue;
      for (const a of sig.approaches) {
        const dx = sig.x - player.x;
        const dz = sig.z - player.z;
        const along = dx * a.ux + dz * a.uz;
        const side = Math.abs(dx * a.uz - dz * a.ux);
        if (along > sig.stop - 6 && along < reach && side < a.e.w / 2 + 1 && fx * a.ux + fz * a.uz > 0.6) return { sig, a, along };
      }
    }
    return null;
  }
  let watched = null;
  let fineCooldown = 0;
  /** Returns the signal to show on the HUD and whether the player just jumped a red. */
  function watchPlayer(player, speed, dt) {
    fineCooldown -= dt;
    const hit = approachFor(player, 55);
    let jumped = false;
    if (hit) {
      const { colour, left } = light(hit.sig, hit.a.group);
      const same = watched && watched.a === hit.a;
      if (same && watched.along > hit.sig.stop && hit.along <= hit.sig.stop && colour === 'red' && speed > 2 && fineCooldown <= 0) {
        jumped = true;
        fineCooldown = 6;
      }
      watched = { a: hit.a, along: hit.along };
      return { jumped, ahead: hit.along > hit.sig.stop - 0.5 ? { colour, left } : null };
    }
    watched = null;
    return { jumped, ahead: null };
  }

  /* ---------- vehicles ---------- */
  const jam = { x: 72, z: -125, r: 90, level: 0 };
  const inJam = (x, z) => Math.hypot(x - jam.x, z - jam.z) < jam.r;
  const jamEdges = EDGES.filter((e) => inJam((e.ax + e.bx) / 2, (e.az + e.bz) / 2));
  const rbAt = Object.fromEntries(ROUNDABOUTS.map((r) => [r.node, r.r]));
  const vehicles = [];
  const allowed = (type, e) => (type === 'bike' ? true : type === 'auto' ? e.w >= 7 : e.w >= 9);

  function addVehicle(type, e, extra = false) {
    let g;
    if (type === 'bike') g = makeTwoWheeler(rng);
    else if (type === 'car') g = makeCar(rng);
    else if (type === 'bus') g = makeBus();
    else g = makeAuto(false, pick(rng, [0x166534, 0x111827, 0x1d4ed8])).group;
    scene.add(g);
    g.visible = !extra;
    const v = {
      type, g, extra, active: !extra, e, rev: rng() < 0.5, s: rng() * e.len,
      len: { bike: 1.6, auto: 2.8, car: 3.9, bus: 8.5 }[type],
      rad: { bike: 0.55, auto: 1, car: 1.3, bus: 1.9 }[type],
      vmax: { bike: 8.5, auto: 6.5, car: 9, bus: 6 }[type] * (0.75 + rng() * 0.5),
      v: 3, x: 0, z: 0, off: null, yaw: null, honk: 0, stuck: 0, held: false, pass: null,
    };
    vehicles.push(v);
  }
  for (const [type, count] of [['bike', 36], ['auto', 16], ['car', 24], ['bus', 5]]) {
    for (let i = 0; i < count; i++) addVehicle(type, busyEdge(rng, (e) => allowed(type, e)));
  }
  // the extra crowd packs the streets that meet at the Chowk itself
  const core = jamEdges.filter((e) => e.a === 'chowk' || e.b === 'chowk');
  for (let i = 0; i < 28; i++) {
    const type = i % 4 === 0 ? 'auto' : 'bike';
    const nearby = i % 2 === 0 ? core : jamEdges;
    const options = nearby.filter((e) => allowed(type, e));
    addVehicle(type, pick(rng, options.length ? options : jamEdges.filter((e) => allowed(type, e))), true);
  }

  /* ---------- cows ---------- */
  const cows = [];
  const addCow = (a, b, at, frac, sitting) => {
    const e = EDGES.find((q) => q.a === a && q.b === b);
    const off = frac * (e.w / 2);
    const g = makeCow(rng);
    scene.add(g);
    const c = { g, e, s: e.len * at, off, home: off, goal: off, rad: 0.8, v: 0, sitting, alert: 0, rest: 0, x: 0, z: 0, held: false, cow: true };
    placeCow(c);
    cows.push(c);
  };
  function placeCow(c) {
    const e = c.e;
    c.x = e.ax + e.dx * c.s + e.dz * c.off;
    c.z = e.az + e.dz * c.s - e.dx * c.off;
    c.g.position.set(c.x, heightAt(c.x, c.z) + 0.06, c.z);
  }
  addCow('g1', 'chowk', 0.55, 0.65, true);
  addCow('g2', 'chowk', 0.5, -0.6, false);
  addCow('g6', 'chowk', 0.6, 0.55, false);
  addCow('budhwara', 'itwara', 0.45, 0.5, true);
  addCow('royal', 'hamidia', 0.55, -0.45, false);
  addCow('jumerati', 'station', 0.4, 0.55, true);
  addCow('kpark', 'poly', 0.5, 0.05, true);
  addCow('moti', 'sultania', 0.5, -0.55, false);
  addCow('arera2', 'arera3', 0.5, 0.45, true);
  addCow('mp3', 'arera1', 0.55, -0.5, false);
  addCow('shyam2', 'newmkt', 0.45, 0.5, false);

  function setPose(c, moving, time) {
    const u = c.g.userData;
    u.body.position.y = c.sitting ? -0.55 : 0;
    u.legs.forEach((leg, i) => {
      leg.visible = !c.sitting;
      leg.rotation.x = moving ? Math.sin(time * 5 + (i % 3 ? Math.PI : 0)) * 0.4 : 0;
    });
    u.head.rotation.x = !moving && Math.sin(time * 0.4 + c.s) > 0.6 ? 0.5 : 0;
    u.tail.rotation.z = Math.sin(time * 2 + c.s) * 0.35;
  }
  function updateCows(dt, time, cam, player) {
    for (const c of cows) {
      if (c.alert > 0) {
        c.alert -= dt;
        if (c.alert <= 0) {
          // get up and amble to the nearer kerb
          c.sitting = false;
          c.goal = (Math.sign(c.off) || 1) * (c.e.w / 2 + 0.9);
          c.rest = 30;
        }
      }
      const d = c.goal - c.off;
      const moving = Math.abs(d) > 0.05;
      if (moving) c.off += Math.sign(d) * Math.min(Math.abs(d), dt * 0.9);
      else if (c.rest > 0) {
        c.rest -= dt;
        if (c.rest <= 0 && Math.hypot(c.x - player.x, c.z - player.z) > 25) c.goal = c.home;
      }
      if (moving) placeCow(c);
      c.g.visible = Math.hypot(c.x - cam.x, c.z - cam.z) < 160;
      if (!c.g.visible) continue;
      const e = c.e;
      // face across the road while walking, along it otherwise
      const dir = Math.sign(d) || 1;
      c.g.rotation.y = moving ? Math.atan2(e.dz * dir, -e.dx * dir) : Math.atan2(e.dx, e.dz) + Math.sin(c.s) * 0.5;
      setPose(c, moving, time);
    }
  }
  const onRoad = (c) => Math.abs(c.off) < c.e.w / 2 + 0.2;

  /** A horn blown at (x,z) stirs nearby cows. Returns how many noticed. */
  function honk(x, z) {
    let n = 0;
    for (const c of cows) {
      if (onRoad(c) && c.alert <= 0 && c.goal === c.home && Math.hypot(c.x - x, c.z - z) < 14) {
        c.alert = 0.8 + rng() * 1.4;
        n++;
      }
    }
    return n;
  }

  function updateVehicles(dt, player, playerSpeed, cam, wet, onHonk) {
    const solid = vehicles.filter((v) => v.active);
    const you = { x: player.x, z: player.z, rad: 1.1, v: Math.abs(playerSpeed), held: false, player: true };
    const others = [...solid, ...cows.filter(onRoad), you];
    for (const t of vehicles) {
      // jam regulars appear and leave only while the player is not looking
      if (t.extra) {
        const want = jam.level > 0.5;
        if (want !== t.active && Math.hypot(t.x - player.x, t.z - player.z) > 55) {
          t.active = want;
          t.g.visible = want;
        }
        if (!t.active) {
          // keep a parked position up to date so it can be distance checked
          const [fx, fz] = NODES[t.rev ? t.e.b : t.e.a];
          t.x = fx;
          t.z = fz;
          continue;
        }
      }
      const e = t.e;
      const from = t.rev ? e.b : e.a;
      const to = t.rev ? e.a : e.b;
      const [fx, fz] = NODES[from];
      const [tx, tz] = NODES[to];
      const ux = (tx - fx) / e.len;
      const uz = (tz - fz) / e.len;
      let lane = e.w * 0.25;
      // swing wide around roundabout islands
      const rbNear = Math.min(rbAt[from] ? t.s : 1e9, rbAt[to] ? e.len - t.s : 1e9);
      if (rbNear < 14) lane = Math.max(lane, (rbAt[rbAt[from] && t.s < 14 ? from : to] || 6) * 0.45 + 2.2);
      if (t.off === null) t.off = lane;
      const x = fx + ux * t.s + uz * t.off;
      const z = fz + uz * t.s - ux * t.off;

      // nearest thing ahead
      let gap = 30;
      let leader = null;
      for (const o of others) {
        if (o === t) continue;
        const dx = o.x - x;
        const dz = o.z - z;
        const ahead = dx * ux + dz * uz;
        if (ahead <= 0 || ahead >= 16 || Math.abs(dx * uz - dz * ux) >= o.rad + t.rad) continue;
        const free = ahead - o.rad - t.len / 2;
        if (free < gap) {
          gap = free;
          leader = o;
        }
      }

      /* overtaking: swing out past anything much slower, if the way is clear */
      const clearAt = (offset, skip) =>
        others.every((o) => {
          if (o === t || o === skip) return true;
          const dx = o.x - x;
          const dz = o.z - z;
          const ahead = dx * ux + dz * uz;
          const side = (o.x - fx) * uz - (o.z - fz) * ux - offset;
          return ahead < -4 || ahead > 30 || Math.abs(side) >= o.rad + t.rad;
        });
      if (t.pass) {
        const o = t.pass.leader;
        const ahead = (o.x - x) * ux + (o.z - z) * uz;
        if (t.pass.edge !== e || ahead < -(t.len / 2 + o.rad + 1) || ahead > 22 || !clearAt(t.pass.off, o) || rbNear < 14) t.pass = null;
      } else if (leader && !leader.held && t.type !== 'bus' && (e.w >= 9 || leader.cow) && gap < 10 && leader.v < t.vmax * 0.55 && t.s > 10 && e.len - t.s > 20 && rbNear >= 14) {
        const off = Math.max(-e.w * 0.3, lane - (leader.rad + t.rad + 0.7));
        const lateral = (leader.x - fx) * uz - (leader.z - fz) * ux;
        if (Math.abs(lateral - off) >= leader.rad + t.rad && clearAt(off, leader)) t.pass = { leader, off, edge: e };
      }
      const goal = t.pass ? t.pass.off : lane;
      t.off += clamp(goal - t.off, -dt * 3.2, dt * 3.2);

      /* signals */
      let held = false;
      const sig = signals[to];
      let limit = Infinity;
      if (sig) {
        const line = e.len - sig.stop - t.len / 2;
        const room = line - t.s;
        const a = sig.approaches.find((q) => q.e === e);
        const { colour } = light(sig, a.group);
        if (colour !== 'green' && room > -0.6 && room < 24 && !(colour === 'yellow' && room < t.v * 0.8)) {
          held = true;
          limit = Math.max(t.s, line);
          gap = Math.min(gap, room + 1.2);
        }
      }
      t.held = held || !!(leader && leader.held && gap < 6);

      const slow = 1 - jam.level * 0.68 * (inJam(x, z) ? 1 : 0);
      let target = t.vmax * (1 - wet * 0.3) * slow;
      if (gap < 12) target *= Math.max(0, (gap - 1.2) / 10.8);
      t.v += clamp(target - t.v, -14 * dt, 3 * dt);
      const blockedByPlayer = leader === you && gap < 3;
      t.stuck = t.v < 0.4 && !t.held ? t.stuck + dt : 0;
      // anything wedged for long (but not queuing at a red) creeps through
      if (t.stuck > 7 && !blockedByPlayer) t.v = 2;
      t.honk -= dt;
      if (t.honk <= 0 && (blockedByPlayer || (leader?.cow && gap < 5))) {
        t.honk = 4 + rng() * 6;
        onHonk(t);
        if (leader?.cow) honk(t.x, t.z);
      }
      t.s = Math.min(t.s + t.v * dt, limit);
      if (t.s >= e.len) {
        const options = ADJ[to].filter((o) => o.e !== e && allowed(t.type, o.e) && (!t.extra || jamEdges.includes(o.e)));
        const next = options.length ? pick(rng, options).e : e;
        t.e = next;
        t.rev = next.b === to;
        t.s = 0;
        t.off = next.w * 0.25;
        t.pass = null;
      }
      t.x = x;
      t.z = z;
      const yaw = Math.atan2(ux, uz);
      if (t.yaw === null) t.yaw = yaw;
      let d = yaw + (goal - t.off) * 0.12 - t.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      t.yaw += d * Math.min(1, dt * 8);
      t.g.visible = Math.hypot(x - cam.x, z - cam.z) < 260;
      if (!t.g.visible) continue;
      // smooth the visible position so junction hops don't snap
      const p = t.g.position;
      const k = Math.hypot(p.x - x, p.z - z) > 15 ? 1 : Math.min(1, dt * 7);
      p.x += (x - p.x) * k;
      p.z += (z - p.z) * k;
      p.y = heightAt(p.x, p.z) + 0.06;
      t.g.rotation.y = t.yaw;
    }
  }

  return {
    vehicles, cows, signals, jam, light, honk, watchPlayer,
    /** Solid things close to the player, for collisions. */
    obstaclesNear(x, z) {
      const near = (o) => Math.abs(o.x - x) < 8 && Math.abs(o.z - z) < 8;
      return [...vehicles.filter((v) => v.active && near(v)), ...cows.filter(near)];
    },
    inJam,
    update(dt, { player, playerSpeed, cam, wet, hour, time, onHonk }) {
      clock += dt;
      const peak = smooth(8.6, 9.2, hour) * (1 - smooth(11, 11.6, hour)) + smooth(17.6, 18.4, hour) * (1 - smooth(21, 21.8, hour));
      jam.level = clamp(peak, 0, 1);
      paintSignals();
      updateCows(dt, time, cam, player);
      updateVehicles(dt, player, playerSpeed, cam, wet, onHonk);
    },
  };
}
