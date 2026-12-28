// Low quality: the same scene drawn with much cheaper materials.
// Each physical material gets a plain stand-in that shares its colour and textures.
import * as THREE from 'three';

const stand = new Map(); // physical material -> cheap copy
const physical = new WeakMap(); // cheap copy -> physical material

/* a tiny painted sky for glossy things to reflect */
let shine = null;
function skyMap() {
  if (shine) return shine;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, 64);
  for (const [at, colour] of [[0, '#5b8fd6'], [0.42, '#cfe2f5'], [0.5, '#fff4dc'], [0.56, '#7a6a58'], [1, '#26221e']]) sky.addColorStop(at, colour);
  g.fillStyle = sky;
  g.fillRect(0, 0, 128, 64);
  shine = new THREE.CanvasTexture(c);
  shine.mapping = THREE.EquirectangularReflectionMapping;
  shine.colorSpace = THREE.SRGBColorSpace;
  return shine;
}

function cheap(src) {
  let m = stand.get(src);
  if (!m) {
    const glossy = src.roughness < 0.5 || src.metalness > 0.3;
    m = new (glossy ? THREE.MeshPhongMaterial : THREE.MeshLambertMaterial)({
      ...(glossy && { shininess: 90, specular: new THREE.Color(0x777777), envMap: skyMap(), combine: THREE.AddOperation, reflectivity: 0.12 }),
      map: src.map, emissiveMap: src.emissiveMap, vertexColors: src.vertexColors, side: src.side, alphaTest: src.alphaTest,
      transparent: src.transparent, depthWrite: src.depthWrite, polygonOffset: src.polygonOffset, polygonOffsetFactor: src.polygonOffsetFactor,
    });
    // shared objects, so repainting the auto still shows up
    m.color = src.color;
    m.emissive = src.emissive;
    stand.set(src, m);
    physical.set(m, src);
  }
  return m;
}

/** Swap in the cheap materials. Safe to call again to catch newly created objects. */
export function lighten(scene) {
  scene.traverse((o) => {
    if (o.isMesh && o.material.isMeshStandardMaterial) {
      o.material = cheap(o.material);
    } else if (o.isPointLight) o.visible = false;
  });
}

export function restore(scene) {
  scene.traverse((o) => {
    if (o.isMesh && physical.has(o.material)) o.material = physical.get(o.material); else if (o.isPointLight) o.visible = true;
  });
}

/** Carry over the values the game changes while running (lit windows at night, fading puddles). */
export function follow(night = 0) {
  for (const [src, m] of stand) {
    m.emissiveIntensity = src.emissiveIntensity;
    m.opacity = src.opacity;
    if (m.envMap) m.reflectivity = 0.12 * (1 - night * 0.8);
  }
}
