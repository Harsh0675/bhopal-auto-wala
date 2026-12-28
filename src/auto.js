// The player's auto: driving physics, damage from roads and walls, cameras.
import * as THREE from 'three';
import { clamp, lerp } from './util.js';
import { BOUNDS, NODES, heightAt, inLake, nearestRoad } from './map.js';
import { surface } from './pbr.js';
import { makeAuto, plateTexture } from './models.js';
import { findItem, SLOGANS } from './custom.js';

export const CAMERAS = ['Chase', 'Driver seat', 'Drone', 'Side cinematic'];

export function createPlayer(scene, world) {
  const bodyMat = surface('paint', { color: 0x166534 });
  const canopyMat = surface('paint', { color: 0xfacc15 });
  const model = makeAuto(true, bodyMat, canopyMat);
  let sloganShown = 0;
  model.group.rotation.order = 'YXZ';
  scene.add(model.group);

  const head = new THREE.SpotLight(0xfff0c0, 0, 55, 0.55, 0.6, 1.1);
  head.position.set(0, 1.0, 1.3);
  head.target.position.set(0, 0, 14);
  model.group.add(head, head.target);

  const start = NODES.kamla;
  const s = {
    x: start[0] - 6, z: start[1] - 12, heading: Math.atan2(-37, -60), vx: 0, vz: 0, speed: 0, steer: 0,
    skid: 0, indicator: 0, throttle: false, jolt: 0, cam: 0, road: null, offRoad: false,
  };
  let lastBump = null;
  let hitCooldown = 0;
  let wiperT = 0;
  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  let camReady = false;

  function place(x, z, heading) {
    Object.assign(s, { x, z, heading, vx: 0, vz: 0, speed: 0 });
    camReady = false;
  }

  /** Apply whatever the garage has fitted. */
  function dress(garage) {
    const paint = findItem(garage.paint) || findItem('green');
    bodyMat.color.setHex(paint.body);
    canopyMat.color.setHex(paint.canopy);
    model.fairy.visible = garage.owned.includes('lights');
    if (garage.slogan !== sloganShown) {
      sloganShown = garage.slogan;
      model.slogan.material.map.dispose();
      model.slogan.material.map = plateTexture(SLOGANS[sloganShown % SLOGANS.length]);
    }
  }

  /**
   * input: {up, down, left, right, brake}; env: {wet, condition, fuel, obstacles}
   * returns events [{type, power}]
   */
  function update(dt, input, env) {
    const events = [];
    const near = nearestRoad(s.x, s.z);
    s.road = near.edge;
    s.offRoad = near.off > 0.8;

    const dry = env.fuel <= 0;
    let vmax = dry ? 2.8 : 15.5 * (0.6 + 0.4 * env.condition) * (env.tune ? 1.12 : 1);
    if (s.offRoad) vmax *= 0.6;
    if (near.edge.type === 'gali' && !s.offRoad) vmax = Math.min(vmax, 11);

    let fx = Math.sin(s.heading);
    let fz = Math.cos(s.heading);
    let v = s.vx * fx + s.vz * fz; // forward speed
    let lat = s.vx * fz - s.vz * fx; // sideways speed

    s.throttle = input.up && !input.brake;
    if (s.throttle) v += (v < 0 ? 11 : 6.2 * (1 - clamp(v / vmax, 0, 1) * 0.55)) * dt;
    if (input.down) v -= (v > 0.3 ? 11 * (1 - env.wet * 0.35) : 3.5) * dt;
    if (input.brake) v -= clamp(v, -(14 * (1 - env.wet * 0.45)) * dt, 14 * (1 - env.wet * 0.45) * dt);
    v -= v * (0.25 + (s.offRoad ? 0.6 : 0)) * dt;
    if (!input.up && !input.down && Math.abs(v) < 0.35) v = 0;
    if (v > vmax) v = lerp(v, vmax, 1 - Math.exp(-dt * 2));
    v = Math.max(v, -4);

    const keys = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    const want = keys || input.steer || 0; // input.steer is the analogue value from tilting
    s.steer = lerp(s.steer, want, 1 - Math.exp(-dt * (want ? 7 : 11)));
    const turn = s.steer * clamp(Math.abs(v) / 4, 0, 1) * (2.1 - clamp(Math.abs(v) / vmax, 0, 1) * 0.85) * Math.sign(v || 1);
    s.heading += turn * dt;

    // grip: how quickly sideways motion dies. Rain makes the auto slide.
    const grip = (9 - env.wet * 6.3) * (input.brake && env.wet > 0.3 ? 0.55 : 1);
    lat += v * turn * dt * (0.25 + env.wet * 0.75);
    lat *= Math.exp(-grip * dt);
    s.skid = clamp((Math.abs(lat) - 0.8) / 3, 0, 1);
    if (input.brake && v > 7) s.skid = Math.max(s.skid, 0.4 + env.wet * 0.4);

    fx = Math.sin(s.heading);
    fz = Math.cos(s.heading);
    s.vx = fx * v + fz * lat;
    s.vz = fz * v - fx * lat;
    let nx = s.x + s.vx * dt;
    let nz = s.z + s.vz * dt;

    hitCooldown -= dt;
    const impact = (power) => {
      if (power > 2 && hitCooldown <= 0) {
        hitCooldown = 0.6;
        events.push({ type: 'crash', power: clamp(power / 14, 0.15, 1) });
      }
    };
    // walls, poles, trees
    for (const probe of [1.0, -0.8]) {
      const push = world.colliders.resolve(nx + fx * probe, nz + fz * probe, 0.82);
      if (!push) continue;
      nx += push.x;
      nz += push.z;
      const len = Math.hypot(push.x, push.z) || 1;
      const ux = push.x / len;
      const uz = push.z / len;
      const into = s.vx * ux + s.vz * uz;
      if (into < 0) {
        impact(-into);
        s.vx -= ux * into * 1.15;
        s.vz -= uz * into * 1.15;
      }
    }
    // other vehicles
    for (const o of env.obstacles) {
      const dx = nx - o.x;
      const dz = nz - o.z;
      const d = Math.hypot(dx, dz);
      const min = o.rad + 1.05;
      if (d >= min || d < 1e-3) continue;
      nx = o.x + (dx / d) * min;
      nz = o.z + (dz / d) * min;
      const into = (s.vx * dx + s.vz * dz) / d;
      impact(Math.abs(Math.min(0, into)) + (o.v || 0) * 0.3);
      if (into < 0) {
        s.vx -= (dx / d) * into * 1.2;
        s.vz -= (dz / d) * into * 1.2;
      }
    }
    if (inLake(nx, nz) || nx < BOUNDS.minX || nx > BOUNDS.maxX || nz < BOUNDS.minZ || nz > BOUNDS.maxZ) {
      impact(Math.abs(v));
      nx = s.x;
      nz = s.z;
      s.vx *= -0.2;
      s.vz *= -0.2;
    }
    s.x = nx;
    s.z = nz;
    s.speed = s.vx * fx + s.vz * fz;

    // speed breakers and potholes
    const bump = world.bumps.find((b) => {
      if (Math.abs(b.x - s.x) > 10 || Math.abs(b.z - s.z) > 10) return false;
      if (b.kind === 'hole') return Math.hypot(b.x - s.x, b.z - s.z) < b.r + 0.5;
      const along = (s.x - b.x) * b.e.dx + (s.z - b.z) * b.e.dz;
      const side = (s.x - b.x) * b.e.dz - (s.z - b.z) * b.e.dx;
      return Math.abs(along) < 0.7 && Math.abs(side) < b.r;
    });
    if (bump && bump !== lastBump && Math.abs(s.speed) > 2) {
      const hard = clamp((Math.abs(s.speed) - 4) / 10, 0, 1);
      s.jolt = (0.35 + hard) * (env.shocks ? 0.55 : 1);
      events.push({ type: 'bump', power: hard });
    }
    lastBump = bump || null;
    s.jolt = Math.max(0, s.jolt - dt * 2.2);
    return events;
  }

  function render(dt, time, { night, rain }) {
    const fx = Math.sin(s.heading);
    const fz = Math.cos(s.heading);
    const y = heightAt(s.x, s.z) + 0.07;
    const pitch = Math.atan2(heightAt(s.x - fx * 1.2, s.z - fz * 1.2) - heightAt(s.x + fx * 1.2, s.z + fz * 1.2), 2.4);
    const bounce = Math.sin(time * 38) * 0.05 * s.jolt + Math.sin(time * 55) * 0.004 * (Math.abs(s.speed) < 1 ? 1 : 0.4);
    model.group.position.set(s.x, y + Math.abs(bounce), s.z);
    model.group.rotation.set(pitch + Math.sin(time * 31) * 0.03 * s.jolt, s.heading, clamp(s.steer * s.speed * 0.006, -0.09, 0.09));
    model.frontPivot.rotation.y = s.steer * 0.5;
    for (const w of model.wheels) w.rotation.x += (s.speed * dt) / 0.32;

    let wiped = false;
    if (rain > 0.3) {
      const before = Math.sin(wiperT);
      wiperT += dt * 4.5;
      wiped = Math.sign(before) !== Math.sign(Math.sin(wiperT));
      model.wiper.rotation.z = Math.sin(wiperT) * 1.05;
    } else model.wiper.rotation.z = 1.45;

    const blink = Math.floor(time * 2.6) % 2 === 0;
    model.blinkL.color.set(s.indicator === 1 && blink ? 0xffa500 : 0x5a3a05);
    model.blinkR.color.set(s.indicator === -1 && blink ? 0xffa500 : 0x5a3a05);
    model.tail.color.set(s.speed < -0.2 || s.skid > 0.3 ? 0xff3030 : night > 0.5 ? 0xb91c1c : 0x7f1d1d);
    head.intensity = night > 0.3 || rain > 0.5 ? 90 * Math.max(night, 0.45) : 0;
    return { wiped };
  }

  /** How far along the line from the auto to (x, z) stays clear of buildings, 0..1. */
  function reach(x, z) {
    let k = 0;
    while (k < 1) {
      const next = Math.min(1, k + 0.05);
      if (world.colliders.blocked(lerp(s.x, x, next), lerp(s.z, z, next), 1.2)) break;
      k = next;
    }
    return k;
  }

  /** Slide a camera position toward the auto until nothing solid is in between. */
  function pullIn(p) {
    const k = reach(p.x, p.z);
    p.x = lerp(s.x, p.x, k);
    p.z = lerp(s.z, p.z, k);
    return k;
  }

  /** If the usual spot is walled off, swing round the auto to an open side. Returns the angle used. */
  let swung = 0;
  function swingClear(p) {
    const dx = p.x - s.x;
    const dz = p.z - s.z;
    let best = null;
    // stay on the chosen side until the usual spot is properly open again
    for (const a of [swung, 0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8, 2.4, -2.4, Math.PI]) {
      const x = s.x + dx * Math.cos(a) + dz * Math.sin(a);
      const z = s.z + dz * Math.cos(a) - dx * Math.sin(a);
      const k = reach(x, z);
      if (!best || k > best.k) best = { a, x, z, k };
      if (k >= 0.75 && (a !== 0 || !swung)) break;
      if (a === 0 && k >= 0.95) {
        best = { a, x, z, k };
        break;
      }
    }
    p.x = best.x;
    p.z = best.z;
    swung = best.a;
    return Math.abs(best.a);
  }

  function updateCamera(camera, dt) {
    const fx = Math.sin(s.heading);
    const fz = Math.cos(s.heading);
    const y = model.group.position.y;
    const pos = new THREE.Vector3();
    const look = new THREE.Vector3();
    const mode = s.cam;
    model.cabin.visible = mode !== 1;
    if (mode === 0) {
      pos.set(s.x - fx * 7.2, y + 3.7, s.z - fz * 7.2);
      look.set(s.x + fx * 4, y + 1.3, s.z + fz * 4);
    } else if (mode === 1) {
      pos.set(s.x + fx * 0.05, y + 1.72, s.z + fz * 0.05);
      look.set(s.x + fx * 10, y + 1.25, s.z + fz * 10);
    } else if (mode === 2) {
      pos.set(s.x - fx * 16, y + 34, s.z - fz * 16);
      look.set(s.x + fx * 6, y, s.z + fz * 6);
    } else {
      pos.set(s.x + fz * 7 - fx * 2, y + 1.8, s.z - fx * 7 - fz * 2);
      look.set(s.x + fx * 2, y + 1.2, s.z + fz * 2);
    }
    // keep the chase camera out of walls in the galis
    const chase = mode === 0 || mode === 3;
    if (chase) {
      const turned = swingClear(pos);
      const k = pullIn(pos);
      pos.y += (1 - k) * 2.5;
      // from the side or up close, aim at the auto so it stays in the picture
      const aim = Math.min(1, Math.max(turned, 1 - k));
      look.set(lerp(look.x, s.x, aim), look.y, lerp(look.z, s.z, aim));
    }
    if (!camReady || mode === 1) {
      camPos.copy(pos);
      camLook.copy(look);
      camReady = true;
    } else {
      camPos.lerp(pos, 1 - Math.exp(-dt * 6));
      camLook.lerp(look, 1 - Math.exp(-dt * 10));
    }
    // the smoothed position trails behind, so it has to be checked as well
    if (chase) pullIn(camPos);
    camera.position.copy(camPos);
    camera.position.y += s.jolt * Math.sin(performance.now() / 25) * 0.06;
    camera.lookAt(camLook);
  }

  return { s, model, update, render, updateCamera, place, dress };
}
