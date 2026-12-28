// Pedestrians, shopkeepers and street vendors.
import * as THREE from 'three';
import { makeRng, pick, glowTexture } from './util.js';
import { ADJ, heightAt, zoneAt, inLake, busyEdge } from './map.js';
import { makeHuman, animateHuman, makeThela, makeUmbrella } from './models.js';
import { touches, chooseKind, startReaction, react } from './react.js';

const rng = makeRng(2526);

export function createLife(scene, world) {
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0x777766 });
  const glowMat = new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });

  /* ---- pedestrians ---- */
  const peds = [];
  const roles = ['walker', 'walker', 'commuter', 'student', 'lady', 'lady', 'elder'];
  for (let i = 0; i < 240; i++) {
    const e = busyEdge(rng);
    const zn = zoneAt((e.ax + e.bx) / 2, (e.az + e.bz) / 2);
    const role = zn.includes('MP') && rng() < 0.6 ? 'student' : pick(rng, roles);
    const g = makeHuman(rng, role);
    const umbrella = makeUmbrella(pick(rng, [0x111827, 0x1d4ed8, 0xbe123c, 0x047857]));
    umbrella.visible = false;
    g.add(umbrella);
    scene.add(g);
    peds.push({
      g, e, role, alert: role === 'elder' ? 0.8 : 1 + rng() * 3.5, react: null, cool: 0, s: rng() * e.len, side: rng() < 0.5 ? 1 : -1, dir: rng() < 0.5 ? 1 : -1, speed: 0.9 + rng() * 0.7,
      phase: rng() * 9, idle: rng() < 0.2, hasUmbrella: rng() < 0.35, umbrella, shelter: null, x: 0, z: 0, scare: 0,
    });
  }
  // shopkeepers standing by their shopfronts
  const keepers = [];
  for (const s of world.stallSpots.slice(0, 70)) {
    const g = makeHuman(rng, rng() < 0.2 ? 'lady' : 'walker');
    g.position.set(s.x, heightAt(s.x, s.z), s.z);
    g.rotation.y = s.yaw;
    scene.add(g);
    keepers.push({ g, phase: rng() * 9 });
  }

  /* ---- thele wale ---- */
  const thelas = [];
  const kinds = ['fruit', 'chaat', 'tea', 'snacks'];
  const addThela = (e, s, side, moving) => {
    const g = makeThela(rng, pick(rng, kinds), bulbMat, glowMat);
    const vendor = makeHuman(rng, 'walker');
    vendor.position.set(0, 0, -1.05);
    g.add(vendor);
    scene.add(g);
    const t = { g, vendor, e, s, side, moving, dir: 1, x: 0, z: 0, phase: rng() * 9 };
    thelas.push(t);
    placeThela(t, 0);
    return t;
  };
  function placeThela(t, dt) {
    const e = t.e;
    if (t.moving) {
      t.s += t.dir * dt * 0.7;
      if (t.s > e.len - 6 || t.s < 6) t.dir = -t.dir;
    }
    const o = t.side * (e.w / 2 + (e.type === 'gali' ? 0.25 : -0.2));
    t.x = e.ax + e.dx * t.s + e.dz * o;
    t.z = e.az + e.dz * t.s - e.dx * o;
    t.g.position.set(t.x, heightAt(t.x, t.z), t.z);
    // the cart's long side runs along the road
    t.g.rotation.y = t.moving ? Math.atan2(e.dx * t.dir, e.dz * t.dir) : Math.atan2(-e.dz * t.side, e.dx * t.side);
    if (!t.moving && !t.solid) {
      t.solid = true;
      world.colliders.circle(t.x, t.z, 0.6);
    }
  }
  const corner = ['chowk', 'newmkt', 'budhwara', 'itwara', 'royal', 'kamla', 'boat', 'vip2', 'board', 'mp2', 'station', 'arera2', 'g9', 'moti', 'rajabhoj', 'tt'];
  for (const n of corner) {
    const { e } = ADJ[n][0];
    const fromA = e.a === n;
    const s = fromA ? Math.min(10, e.len / 2) : Math.max(e.len - 10, e.len / 2);
    addThela(e, s, rng() < 0.5 ? 1 : -1, false);
    if (rng() < 0.6) addThela(e, fromA ? s + 4 : s - 4, -thelas[thelas.length - 1].side, false);
  }
  for (let i = 0; i < 10; i++) {
    const e = busyEdge(rng, (q) => q.len > 30 && q.type !== 'vip');
    addThela(e, 8 + rng() * (e.len - 16), rng() < 0.5 ? 1 : -1, true);
  }

  let hits = [];
  /** Knock or startle a walker the auto has reached, and make those around turn to look. */
  function contact(p, player) {
    if (p.react || p.cool > 0 || !p.g.visible) return;
    const what = touches(p.g.position.x, p.g.position.z, player);
    if (!what) return;
    p.cool = what === 'hit' ? 14 : 5;
    const female = p.role === 'lady';
    if (what === 'miss') {
      hits.push({ type: 'miss', female, role: p.role });
      return;
    }
    const kind = chooseKind(p.role, Math.abs(player.speed));
    p.react = startReaction(kind, p.g.position.x, p.g.position.z, player);
    p.umbrella.visible = false;
    let watchers = 0;
    for (const q of peds) {
      if (q === p || q.react || watchers > 4 || Math.hypot(q.x - p.x, q.z - p.z) > 11) continue;
      q.react = { kind: 'watch', t: 0, ax: 0, az: 0, ox: 0, oz: 0, angry: watchers % 2 === 0 };
      watchers++;
    }
    hits.push({ type: 'hit', kind, female, role: p.role, watchers });
  }

  function updatePeds(dt, time, cam, raining, player, speed) {
    for (const p of peds) {
      const e = p.e;
      p.cool -= dt;
      if (p.react) {
        const at = p.g.position;
        p.react.bx ??= at.x;
        p.react.bz ??= at.z;
        if (!react(p.g, p.react, dt, time, p.react.bx, p.react.bz, player, heightAt(p.react.bx, p.react.bz))) p.react = null;
        continue;
      }
      const far = (p.x - cam.x) ** 2 + (p.z - cam.z) ** 2 > 95 * 95;
      p.g.visible = !far;
      p.umbrella.visible = raining && p.hasUmbrella;
      if (raining && !p.hasUmbrella) {
        // run to the nearest awning or bus stop
        if (p.shelter === null) {
          let best = false;
          let bd = 30;
          for (const s of world.shelters) {
            const d = Math.hypot(s.x - p.x, s.z - p.z);
            if (d < bd) {
              bd = d;
              best = { x: s.x + (rng() - 0.5) * 2, z: s.z + (rng() - 0.5) };
            }
          }
          p.shelter = best;
          p.wx = p.x;
          p.wz = p.z;
        }
        if (p.shelter) {
          const dx = p.shelter.x - p.wx;
          const dz = p.shelter.z - p.wz;
          const d = Math.hypot(dx, dz);
          if (d > 0.3) {
            p.wx += (dx / d) * 2.8 * dt;
            p.wz += (dz / d) * 2.8 * dt;
            p.g.rotation.y = Math.atan2(dx, dz);
          }
          p.x = p.wx;
          p.z = p.wz;
          p.g.position.set(p.x, heightAt(p.x, p.z), p.z);
          if (!far) animateHuman(p.g, d > 0.3 ? 'walk' : 'shelter', time * 1.5 + p.phase);
          continue;
        }
      } else p.shelter = null;
      if (!p.idle) {
        p.s += p.dir * p.speed * dt * (raining ? 1.5 : 1);
        if (p.s > e.len || p.s < 0) {
          const node = p.s > e.len ? e.b : e.a;
          const next = pick(rng, ADJ[node]).e;
          p.e = next;
          p.dir = next.a === node ? 1 : -1;
          p.s = p.dir > 0 ? 0 : next.len;
          continue;
        }
      }
      let o = p.side * (e.w / 2 + (e.type === 'gali' ? -0.35 : 0.9));
      // hop aside when the auto comes at them
      const near = Math.hypot(p.x - player.x, p.z - player.z) < 3.4 && Math.abs(speed) > 2.5;
      p.scare = Math.max(0, Math.min(1, p.scare + (near ? dt * p.alert : -dt * 1.5)));
      o += p.side * p.scare * 1.3;
      p.x = e.ax + e.dx * p.s + e.dz * o;
      p.z = e.az + e.dz * p.s - e.dx * o;
      if (far) continue;
      p.g.visible = !inLake(p.x, p.z);
      p.g.position.set(p.x, heightAt(p.x, p.z) + (e.type === 'gali' ? 0.04 : 0), p.z);
      p.g.rotation.y = p.idle ? Math.atan2(-e.dz * p.side, e.dx * p.side) : Math.atan2(e.dx * p.dir, e.dz * p.dir);
      animateHuman(p.g, p.idle ? 'idle' : 'walk', time + p.phase);
      contact(p, player);
    }
  }

  return {
    thelas,
    update(dt, { time, cam, raining, night, player, speed }) {
      updatePeds(dt, time, cam, raining, player, speed);
      for (const k of keepers) {
        k.g.visible = Math.hypot(k.g.position.x - cam.x, k.g.position.z - cam.z) < 80;
        if (k.g.visible) animateHuman(k.g, 'idle', time + k.phase);
      }
      for (const t of thelas) {
        if (t.moving) placeThela(t, dt);
        t.g.visible = Math.hypot(t.x - cam.x, t.z - cam.z) < 180;
        if (t.g.visible) animateHuman(t.vendor, t.moving ? 'walk' : 'idle', time + t.phase);
      }
      bulbMat.color.setRGB(0.45 + 0.55 * night, 0.45 + 0.4 * night, 0.4);
      glowMat.opacity = night * 0.85;
      const out = hits;
      hits = [];
      return out;
    },
  };
}
