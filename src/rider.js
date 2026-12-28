// The passenger seated in the back of the auto, and body language that follows the voice.
import * as THREE from 'three';

/** A seated copy of a waiting passenger (the detailed figure only, never the distant stand-in). */
export function createRider(human) {
  const near = human.userData.near.clone(true);
  const g = new THREE.Group();
  g.add(near);
  g.position.set(0.3, 0.14, -0.74);
  g.scale.copy(human.scale);
  // find the matching joints in the copy
  const map = new Map();
  const pair = (a, b) => {
    map.set(a, b);
    a.children.forEach((c, i) => pair(c, b.children[i]));
  };
  pair(human.userData.near, near);
  const remap = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, map.get(v)]));
  g.userData = { limbs: remap(human.userData.limbs), bends: remap(human.userData.bends), head: map.get(human.userData.head), near };
  return g;
}

/** mood: a key of EMOTIONS while a line is being spoken, otherwise null. */
export function gesture(g, mood, t, seated) {
  const { limbs: l, bends: b, head, near } = g.userData;
  const beat = Math.sin(t * 7) * 0.5 + Math.sin(t * 11.3) * 0.3; // uneven, like speech stress
  if (seated) {
    l.legL.rotation.x = l.legR.rotation.x = -1.45;
    b.legL.rotation.x = b.legR.rotation.x = 1.45;
    l.armL.rotation.set(-0.35, 0, -0.06);
    l.armR.rotation.set(-0.35, 0, 0.06);
    b.armL.rotation.set(-0.95, 0, 0);
    b.armR.rotation.set(-0.95, 0, 0);
    near.rotation.x = 0;
    // quiet moments: breathe and watch the street
    head.rotation.set(Math.sin(t * 1.6) * 0.02, Math.sin(t * 0.37) * 0.7, 0);
  }
  if (!mood) return;
  head.rotation.set(beat * 0.11, seated ? 0.15 : head.rotation.y * 0.3, 0);
  if (mood === 'angry') {
    l.armR.rotation.set(-1.15 + beat * 0.35, 0, 0.1);
    b.armR.rotation.x = -0.55 - beat * 0.4;
    head.rotation.y = Math.sin(t * 9) * 0.22;
    near.rotation.x = 0.1;
  } else if (mood === 'scared') {
    l.armL.rotation.x = l.armR.rotation.x = -1.35;
    b.armL.rotation.x = b.armR.rotation.x = -1.1;
    near.rotation.x = -0.16;
    head.rotation.set(-0.25, Math.sin(t * 17) * 0.1, 0);
  } else if (mood === 'happy') {
    l.armR.rotation.set(-0.9 + beat * 0.25, 0, 0.35);
    l.armL.rotation.set(-0.8 - beat * 0.25, 0, -0.35);
    head.rotation.set(-0.12 + beat * 0.08, 0.1, Math.sin(t * 3) * 0.12);
  } else if (mood === 'hurt') {
    head.rotation.set(0.3, Math.sin(t * 5) * 0.1, 0.1);
  } else if (mood === 'sad') {
    head.rotation.set(0.42 + Math.sin(t * 1.4) * 0.03, -0.25, 0.08);
    near.rotation.x = 0.07;
  } else if (mood === 'urgent') {
    l.armR.rotation.set(-1.5, 0, 0.05);
    b.armR.rotation.x = -0.15 + beat * 0.2;
    near.rotation.x = 0.17;
  } else if (mood === 'tender') {
    l.armR.rotation.set(-0.65, 0, -0.18);
    b.armR.rotation.x = -2.0;
    head.rotation.set(0.14 + beat * 0.04, 0.3, 0.12);
  } else if (mood !== 'calling') {
    // ordinary talk: one hand marks the rhythm
    l.armR.rotation.x = -0.6 + beat * 0.18;
    b.armR.rotation.x = -1.05 + beat * 0.3;
    if (mood === 'worried') head.rotation.y = Math.sin(t * 2.2) * 0.5;
  }
}
