// Procedural PBR surfaces. Each map is tileable and packed as
// R = albedo variation, G = roughness, B = height (bumps), A = ambient occlusion.
// It is projected from three sides (triplanar), so geometry needs no UVs.
import * as THREE from 'three';
import { makeRng } from './util.js';

const SIZE = 256;
export const shared = { wet: { value: 0 }, day: { value: 1 } };

/* ---------- tileable noise ---------- */
function lattice(n, seed) {
  const rng = makeRng(seed);
  const v = Float32Array.from({ length: n * n }, rng);
  return (u, w) => {
    const x = u * n;
    const y = w * n;
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const tx = (x - xi) * (x - xi) * (3 - 2 * (x - xi));
    const ty = (y - yi) * (y - yi) * (3 - 2 * (y - yi));
    const at = (a, b) => v[(((b % n) + n) % n) * n + (((a % n) + n) % n)];
    const top = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * tx;
    const bot = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * tx;
    return top + (bot - top) * ty;
  };
}
function fbm(base, octaves, seed) {
  const layers = Array.from({ length: octaves }, (_, i) => lattice(base << i, seed + i * 17));
  return (u, v) => {
    let s = 0;
    let a = 0.5;
    let total = 0;
    for (const f of layers) {
      s += f(u, v) * a;
      total += a;
      a *= 0.5;
    }
    return s / total;
  };
}
const sat = (v) => Math.max(0, Math.min(1, v));

function texture(fn) {
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const px = fn(x / SIZE, y / SIZE);
      for (let k = 0; k < 4; k++) data[(y * SIZE + x) * 4 + k] = sat(px[k]) * 255;
    }
  }
  const t = new THREE.DataTexture(data, SIZE, SIZE);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** Random straight scratches as a lookup mask. */
function scratches(count, seed) {
  const m = new Float32Array(SIZE * SIZE);
  const rng = makeRng(seed);
  for (let i = 0; i < count; i++) {
    let x = rng() * SIZE;
    let y = rng() * SIZE;
    const a = rng() * Math.PI;
    const len = 6 + rng() * 40;
    for (let s = 0; s < len; s++) {
      x += Math.cos(a);
      y += Math.sin(a) + (rng() - 0.5) * 0.5;
      m[((Math.floor(y) + SIZE * 4) % SIZE) * SIZE + ((Math.floor(x) + SIZE * 4) % SIZE)] = 0.5 + rng() * 0.5;
    }
  }
  return (u, v) => m[Math.floor(v * SIZE) * SIZE + Math.floor(u * SIZE)];
}

const GEN = {
  wall() {
    const grain = fbm(32, 3, 1);
    const stain = fbm(4, 4, 2);
    const crack = fbm(8, 4, 3);
    return (u, v) => {
      const g = grain(u, v);
      const s = stain(u, v);
      const c = sat(1 - Math.abs(crack(u, v) - 0.5) * 70) * (s > 0.52 ? 1 : 0);
      return [0.5 + (g - 0.5) * 0.35 + (s - 0.5) * 0.7 - c * 0.3, 0.55 + (g - 0.5) * 0.5, 0.5 + (g - 0.5) * 0.7 - c * 0.45, 1 - c * 0.45 - sat(0.45 - s) * 0.4];
    };
  },
  stone() {
    const grain = fbm(24, 4, 11);
    const tone = lattice(8, 12);
    return (u, v) => {
      const row = Math.floor(v * 8);
      const bu = u * 4 + (row % 2) * 0.5;
      const edge = Math.min((bu % 1) * 4, (1 - (bu % 1)) * 4, (v * 8) % 1, 1 - ((v * 8) % 1));
      const mortar = sat(1 - edge * 12);
      const g = grain(u, v);
      const block = tone((Math.floor(bu) % 4) / 8, row / 8);
      return [0.5 + (g - 0.5) * 0.55 + (block - 0.5) * 0.3 - mortar * 0.14, 0.6 + mortar * 0.2 + (g - 0.5) * 0.4, 0.6 + (g - 0.5) * 0.5 - mortar * 0.45, 1 - mortar * 0.35];
    };
  },
  asphalt() {
    const grit = fbm(64, 3, 21);
    const patch = fbm(3, 4, 22);
    const crack = fbm(6, 5, 23);
    return (u, v) => {
      const g = grit(u, v);
      const p = patch(u, v);
      const c = sat(1 - Math.abs(crack(u, v) - 0.5) * 55);
      const pebble = g > 0.68 ? 0.22 : 0;
      return [0.5 + (g - 0.5) * 0.7 + pebble + (p - 0.5) * 0.55 - c * 0.3, 0.6 - pebble * 0.8 + (p - 0.5) * 0.4, 0.45 + (g - 0.5) + pebble - c * 0.45, 1 - c * 0.4];
    };
  },
  ground() {
    const clump = fbm(8, 5, 31);
    const grit = fbm(48, 3, 32);
    return (u, v) => {
      const c = clump(u, v);
      const g = grit(u, v);
      const stone = sat((g - 0.66) * 3) * 0.14;
      return [0.5 + (c - 0.5) * 0.9 + (g - 0.5) * 0.6 + stone, 0.65, 0.5 + (c - 0.5) * 0.7 + stone, 0.75 + c * 0.45];
    };
  },
  paint() {
    const peel = fbm(48, 2, 41);
    const dust = fbm(6, 5, 42);
    const scr = scratches(220, 43);
    return (u, v) => {
      const s = scr(u, v);
      const d = sat(dust(u, v) * 2.4 - 1.35);
      return [0.5 + s * 0.22 + d * 0.2, 0.42 + d * 0.55 + s * 0.3, 0.5 + (peel(u, v) - 0.5) * 0.25 - s * 0.18, 1];
    };
  },
  fabric() {
    const fold = fbm(5, 4, 51);
    const fuzz = fbm(64, 2, 52);
    return (u, v) => {
      const warp = Math.sin(u * Math.PI * 2 * 48);
      const weft = Math.sin(v * Math.PI * 2 * 48);
      const thread = (warp * weft > 0 ? Math.abs(warp) : Math.abs(weft)) - 0.6;
      const f = fold(u, v);
      return [0.5 + thread * 0.18 + (fuzz(u, v) - 0.5) * 0.3 + (f - 0.5) * 0.35, 0.72 + (fuzz(u, v) - 0.5) * 0.3, 0.5 + thread * 0.35 + (f - 0.5) * 0.6, 0.8 + f * 0.35];
    };
  },
  skin() {
    const pore = fbm(64, 2, 61);
    const blotch = fbm(6, 4, 62);
    return (u, v) => {
      const p = pore(u, v);
      const b = blotch(u, v);
      return [0.5 + (b - 0.5) * 0.35 + (p - 0.5) * 0.12, 0.42 + (p - 0.5) * 0.4 + (b - 0.5) * 0.3, 0.5 - sat(0.42 - p) * 1.2, 1];
    };
  },
  wood() {
    const warp = fbm(4, 4, 71);
    const fine = fbm(48, 2, 72);
    return (u, v) => {
      const ring = Math.sin((u * 12 + warp(u, v) * 3) * Math.PI * 2);
      const f = fine(u, v);
      return [0.5 + ring * 0.14 + (f - 0.5) * 0.4, 0.6 + ring * 0.1, 0.5 + ring * 0.12 + (f - 0.5) * 0.3, 1];
    };
  },
};

const cache = new Map();
export function map(kind) {
  if (!cache.has(kind)) cache.set(kind, texture(GEN[kind]()));
  return cache.get(kind);
}

// scale = tiles per metre, alb = colour variation, rough = roughness swing, bump = height in metres
const PRESET = {
  wall: { scale: 0.33, alb: 0.34, rough: 0.3, bump: 0.005, roughness: 0.86, metalness: 0 },
  stone: { scale: 0.3, alb: 0.6, rough: 0.4, bump: 0.035, roughness: 0.84, metalness: 0 },
  asphalt: { scale: 0.22, alb: 0.6, rough: 0.5, bump: 0.02, roughness: 0.82, metalness: 0 },
  ground: { scale: 0.3, alb: 0.6, rough: 0.2, bump: 0.035, roughness: 0.95, metalness: 0 },
  paint: { scale: 0.9, alb: 0.3, rough: 0.6, bump: 0.002, roughness: 0.2, metalness: 0.35 },
  rubber: { gen: 'asphalt', scale: 3, alb: 0.25, rough: 0.2, bump: 0.004, roughness: 0.92, metalness: 0 },
  metal: { gen: 'paint', scale: 1.4, alb: 0.5, rough: 0.7, bump: 0.002, roughness: 0.18, metalness: 0.9 },
  wood: { scale: 0.9, alb: 0.65, rough: 0.3, bump: 0.006, roughness: 0.7, metalness: 0 },
  fabric: { scale: 2.4, alb: 0.5, rough: 0.25, bump: 0.004, roughness: 0.9, metalness: 0 },
  hide: { gen: 'ground', scale: 1.2, alb: 0.35, rough: 0.1, bump: 0.006, roughness: 0.88, metalness: 0 },
  body: { gen: 'fabric', scale: 3, alb: 0.45, rough: 0.25, bump: 0.0035, roughness: 0.82, metalness: 0 },
};

/**
 * Give a MeshStandardMaterial surface detail.
 * opts.world: project in world space (static scenery) and let rain and dust act on it.
 */
export function detail(material, kind, opts = {}) {
  const p = { ...PRESET[kind], ...opts };
  const world = !!opts.world;
  const body = kind === 'body';
  material.userData.kind = kind;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uDet: { value: map(p.gen || kind) }, uSkin: { value: body ? map('skin') : null },
      uScale: { value: p.scale }, uAlb: { value: p.alb }, uRgh: { value: p.rough }, uBmp: { value: p.bump },
      uWet: shared.wet, uDay: shared.day,
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vTriP; varying vec3 vTriN;
        ${body ? 'attribute float aKind; varying float vKind;' : ''}`)
      .replace('#include <fog_vertex>', `#include <fog_vertex>
        ${body ? 'vKind = aKind;' : ''}
        ${world
          ? `vec4 triW = vec4(transformed, 1.0); vec3 triN = objectNormal;
             #ifdef USE_INSTANCING
               triW = instanceMatrix * triW; triN = mat3(instanceMatrix) * triN;
             #endif
             vTriP = (modelMatrix * triW).xyz; vTriN = normalize(mat3(modelMatrix) * triN);`
          : `vec3 triS = vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
             vTriP = transformed * triS; vTriN = normalize(objectNormal / max(triS, vec3(1e-4)));`}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uDet; uniform sampler2D uSkin; uniform float uScale, uAlb, uRgh, uBmp, uWet, uDay;
        varying vec3 vTriP; varying vec3 vTriN;
        ${body ? 'varying float vKind;' : ''}
        vec4 triSample(sampler2D t, float s) {
          vec3 b = pow(abs(vTriN), vec3(4.0)); b /= dot(b, vec3(1.0)) + 1e-5;
          vec3 q = vTriP * s;
          return texture2D(t, q.zy) * b.x + texture2D(t, q.xz) * b.y + texture2D(t, q.xy) * b.z;
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec4 det = triSample(uDet, uScale);
        float albAmt = uAlb, rghAmt = uRgh, bmpAmt = uBmp;
        ${body ? `
        float isSkin = step(0.5, vKind) * step(vKind, 1.5);
        float isHair = step(1.5, vKind) * step(vKind, 2.5);
        float isLeather = step(2.5, vKind);
        if (isSkin + isHair + isLeather > 0.5) {
          det = triSample(uSkin, isHair > 0.5 ? 9.0 : 5.0);
          albAmt = isHair > 0.5 ? 1.2 : 0.4; bmpAmt = isSkin > 0.5 ? 0.0015 : 0.004;
        }` : ''}
        diffuseColor.rgb *= max(0.0, 1.0 + (det.r - 0.5) * albAmt * 1.6);
        ${world ? `
        // grime streaks down walls, dust settled on flat tops, darkening when wet
        float side = 1.0 - abs(vTriN.y);
        float streak = texture2D(uDet, vec2((vTriP.x + vTriP.z) * 0.35, vTriP.y * 0.045)).r;
        diffuseColor.rgb *= 1.0 - side * smoothstep(0.46, 0.2, streak) * 0.28;
        float patchy = texture2D(uDet, vTriP.xz * 0.021).r;
        diffuseColor.rgb *= 0.86 + patchy * 0.28;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.28, 0.2), smoothstep(0.75, 1.0, vTriN.y) * smoothstep(0.45, 0.75, patchy) * 0.22 * (1.0 - uWet));
        diffuseColor.rgb *= 1.0 - uWet * 0.3;` : ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + (det.g - 0.55) * rghAmt * 1.6, 0.05, 1.0);
        ${body ? 'if (isSkin > 0.5) roughnessFactor = clamp(0.48 + (det.g - 0.5) * 0.5, 0.25, 0.8); if (isLeather > 0.5) roughnessFactor = 0.4; if (isHair > 0.5) roughnessFactor = 0.55;' : ''}
        ${world ? 'roughnessFactor = mix(roughnessFactor, 0.08 + det.b * 0.35, uWet * smoothstep(0.3, 1.0, vTriN.y));' : ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          float h = det.b * bmpAmt;
          vec2 dH = vec2(dFdx(h), dFdy(h));
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
          vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
          float dt = dot(sx, r1);
          normal = normalize(abs(dt) * normal - sign(dt) * (dH.x * r1 + dH.y * r2));
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        ${body ? `
        // light scattering through skin, and the soft rim that woven cloth picks up
        float rim = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 3.0);
        totalEmissiveRadiance += diffuseColor.rgb * uDay * (isSkin * (vec3(0.07, 0.022, 0.01) + vec3(0.22, 0.06, 0.03) * rim) + (1.0 - isSkin - isHair) * rim * 0.14);` : ''}`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        reflectedLight.indirectDiffuse *= mix(1.0, det.a, 0.8);`);
  };
  material.customProgramCacheKey = () => `tri-${world}-${body}`;
  return material;
}

/** A textured physical material. */
export function surface(kind, params = {}, opts = {}) {
  const p = PRESET[kind];
  return detail(new THREE.MeshStandardMaterial({ roughness: p.roughness, metalness: p.metalness, ...params }), kind, opts);
}

/** Soft dark patch that seats an object on the ground. */
let blobMat = null;
const blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
export function contactShadow(parent, sx, sz, y = 0.035) {
  if (!blobMat) {
    const n = 64;
    const data = new Uint8Array(n * n * 4);
    for (let i = 0; i < n * n; i++) {
      const d = Math.hypot((i % n) / n - 0.5, Math.floor(i / n) / n - 0.5) * 2;
      data.set([0, 0, 0, sat(1 - d) ** 1.6 * 190], i * 4);
    }
    const t = new THREE.DataTexture(data, n, n);
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    blobMat = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6 });
  }
  const m = new THREE.Mesh(blobGeo, blobMat);
  m.scale.set(sx, 1, sz);
  m.position.y = y;
  m.renderOrder = 1;
  m.userData.blob = true;
  parent.add(m);
  return m;
}
