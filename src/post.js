// One full-screen pass over an HDR render: ambient occlusion, sun shafts, haze scattering,
// depth of field, camera motion blur, ACES tone mapping, then very light lens effects.
import * as THREE from 'three';
import { lighten, restore, follow } from './lite.js';

const vertexShader = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const fragmentShader = `
uniform sampler2D tColor, tDepth;
uniform mat4 projInv, camWorld, prevViewProj;
uniform vec2 res, sunUv;
uniform vec3 sunDir, sunCol;
uniform float time, exposure, ao, shafts, dof, motion, grain, aberration, haze, sunVis, focus;
varying vec2 vUv;

vec3 viewPos(vec2 uv) {
  vec4 p = projInv * vec4(uv * 2.0 - 1.0, texture2D(tDepth, uv).x * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 aces(vec3 c) {
  const mat3 i = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  const mat3 o = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  vec3 v = i * (c / 0.6);
  v = (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081);
  return clamp(o * v, 0.0, 1.0);
}

void main() {
  float depth = texture2D(tDepth, vUv).x;
  vec3 p = viewPos(vUv);
  float dist = -p.z;
  bool sky = depth > 0.99999;
  float jitter = hash(gl_FragCoord.xy);

  // lens: colour fringing only toward the edges
  vec2 fromMid = vUv - 0.5;
  vec2 ca = fromMid * dot(fromMid, fromMid) * aberration;
  vec3 col = vec3(texture2D(tColor, vUv + ca).r, texture2D(tColor, vUv).g, texture2D(tColor, vUv - ca).b);

  // depth of field beyond the subject, plus blur along the camera's own movement
  float coc = sky ? 0.35 : clamp((dist - focus * 3.0) / 160.0, 0.0, 1.0);
  float radius = coc * dof;
  vec2 vel = vec2(0.0);
  if (motion > 0.0 && !sky) {
    vec4 world = camWorld * vec4(p, 1.0);
    vec4 prev = prevViewProj * world;
    vel = (vUv - (prev.xy / prev.w * 0.5 + 0.5)) * motion * smoothstep(7.0, 18.0, dist);
    float len = length(vel);
    if (len > 0.018) vel *= 0.018 / len;
  }
  if (radius > 0.25 || length(vel * res) > 1.0) {
    vec3 sum = col;
    for (int i = 0; i < 8; i++) {
      float a = (float(i) + jitter) * 2.39996;
      vec2 off = vec2(cos(a), sin(a)) * sqrt((float(i) + 0.5) / 8.0) * radius / res;
      off += vel * ((float(i) + jitter) / 8.0 - 0.5);
      sum += texture2D(tColor, vUv + off).rgb;
    }
    col = sum / 9.0;
  }

  // gentle sharpening so edges and signboards stay crisp
  if (radius < 0.25) {
    vec2 px = 1.0 / res;
    vec3 around = (texture2D(tColor, vUv + vec2(px.x, 0.0)).rgb + texture2D(tColor, vUv - vec2(px.x, 0.0)).rgb +
      texture2D(tColor, vUv + vec2(0.0, px.y)).rgb + texture2D(tColor, vUv - vec2(0.0, px.y)).rgb) * 0.25;
    col = clamp(col + (col - around) * 0.35, col * 0.7, col * 1.35);
  }

  // contact darkening from nearby geometry
  if (ao > 0.0 && !sky && dist < 70.0) {
    vec3 n = normalize(cross(dFdx(p), dFdy(p)));
    float r = 0.7;
    vec2 scale = vec2(res.y / res.x, 1.0) * clamp(r / dist, 0.004, 0.09);
    float occ = 0.0;
    for (int i = 0; i < 6; i++) {
      float a = (float(i) + jitter) * 2.39996;
      vec2 off = vec2(cos(a), sin(a)) * ((float(i) + 0.6) / 6.0);
      vec3 d = viewPos(vUv + off * scale) - p;
      float l = length(d);
      occ += max(0.0, dot(n, d / (l + 1e-4)) - 0.12) * smoothstep(r * 1.8, 0.0, l);
    }
    col *= 1.0 - clamp(occ * 0.36 * ao, 0.0, 0.6) * (1.0 - smoothstep(45.0, 70.0, dist));
  }

  // light scattered toward the eye through dusty air
  vec3 ray = normalize((camWorld * vec4(viewPos(vUv), 0.0)).xyz);
  float toward = max(dot(ray, sunDir), 0.0);
  float airlight = sky ? 0.25 : 1.0 - exp(-dist * 0.006);
  col += sunCol * pow(toward, 5.0) * airlight * haze * sunVis;

  // shafts: march toward the sun and collect open sky
  if (shafts > 0.0 && sunVis > 0.0) {
    vec2 step = (sunUv - vUv) / 10.0;
    float len = length(step) * 10.0;
    if (len < 1.2) {
      vec2 uv = vUv + step * jitter;
      float lit = 0.0, w = 1.0;
      for (int i = 0; i < 10; i++) {
        lit += step_(texture2D(tDepth, uv).x) * w;
        w *= 0.87;
        uv += step;
      }
      col += sunCol * (lit / 5.8) * shafts * sunVis * smoothstep(1.2, 0.0, len) * pow(toward, 2.0);
    }
  }

  col = aces(col * exposure);
  col = pow(col, vec3(1.0 / 2.2));
  col *= 1.0 - dot(fromMid, fromMid) * 0.18;
  col += (hash(gl_FragCoord.xy + fract(time) * 91.7) - 0.5) * grain;
  gl_FragColor = vec4(col, 1.0);
}`.replace('void main() {', 'float step_(float d) { return d > 0.99999 ? 1.0 : 0.0; }\nvoid main() {');

export function createPost(renderer, scene, sky) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 2, depthTexture: new THREE.DepthTexture(size.x, size.y) });
  const uniforms = {
    tColor: { value: target.texture }, tDepth: { value: target.depthTexture },
    projInv: { value: new THREE.Matrix4() }, camWorld: { value: new THREE.Matrix4() }, prevViewProj: { value: new THREE.Matrix4() },
    res: { value: new THREE.Vector2(size.x, size.y) }, sunUv: { value: new THREE.Vector2() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color() },
    time: { value: 0 }, exposure: { value: 1 }, ao: { value: 1 }, shafts: { value: 0.35 }, dof: { value: 0 }, motion: { value: 0 },
    grain: { value: 0 }, aberration: { value: 0 }, haze: { value: 0.15 }, sunVis: { value: 1 }, focus: { value: 9 },
  };
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, depthTest: false, depthWrite: false }));
  quad.frustumCulled = false;
  const flat = new THREE.Camera();
  const viewProj = new THREE.Matrix4();
  const tmp = new THREE.Vector3();

  /* settings the user can change in the lighting panel */
  // Phones start on Low, which draws a frame about three times faster; computers start on High.
  // The choice made in the lighting panel is remembered.
  const phone = matchMedia('(pointer: coarse)').matches;
  const settings = { exposure: 1, ao: 1, shafts: 0.25, dof: 0, motion: 0, grain: 0, haze: 0.15, quality: localStorage.getItem('mp04-quality') || (phone ? 'low' : 'high') };
  let level = 2;
  let slow = 0;
  let last = 0;

  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  let lite = false;
  let sweep = 0;
  let frames = 0;

  /* Low skips the post pass, shadows, reflections and lamp lights, and uses simple materials. */
  function setLite(on) {
    if (on === lite) return;
    lite = sky.tune.lite = on;
    renderer.shadowMap.enabled = !on;
    if (on) lighten(scene);
    else restore(scene);
    scene.traverse((o) => {
      if (o.material) o.material.needsUpdate = true;
    });
  }

  function applyLevel() {
    setLite(level === 0);
    const ratio = phone && level === 0 ? 1.25 : 1.5; // Low on a phone gives up a little sharpness for speed
    target.dispose();
    target.samples = [0, 2, 2][level];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, ratio));
    resize();
  }
  function resize() {
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.getDrawingBufferSize(size);
    target.setSize(size.x, size.y);
    uniforms.res.value.copy(size);
  }

  /** Step detail down when frames stay slow. */
  function govern(now) {
    const ms = now - last;
    last = now;
    if (settings.quality !== 'auto') {
      const want = { low: 0, medium: 1, high: 2 }[settings.quality];
      if (want !== level) {
        level = want;
        applyLevel();
      }
      return;
    }
    if (ms > 200) return; // tab switch or first frame
    slow = Math.max(0, slow + (ms > 34 ? ms : -ms));
    if (slow > 4000 && level > 0) {
      level--;
      slow = 0;
      applyLevel();
    }
  }

  function render(scene, camera, info) {
    govern(performance.now());
    camera.updateMatrixWorld();
    if (lite) {
      // streamed-in passengers and vehicles need stand-ins too
      if (--sweep <= 0) {
        sweep = 45;
        lighten(scene);
      }
      follow(info.night);
      renderer.toneMappingExposure = settings.exposure * (1 + info.night * 0.4);
      renderer.render(scene, camera);
      return;
    }
    renderer.shadowMap.needsUpdate = (frames ^= 1) === 1;
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);

    uniforms.projInv.value.copy(camera.projectionMatrixInverse);
    uniforms.camWorld.value.copy(camera.matrixWorld);
    uniforms.time.value = info.time;
    uniforms.focus.value = info.focus;
    uniforms.sunDir.value.copy(info.sunDir);
    uniforms.sunCol.value.copy(info.sunColor);
    // where the sun sits on screen
    tmp.copy(info.sunDir).multiplyScalar(500).add(camera.position).project(camera);
    uniforms.sunUv.value.set(tmp.x * 0.5 + 0.5, tmp.y * 0.5 + 0.5);
    const ahead = camera.getWorldDirection(tmp).dot(info.sunDir);
    uniforms.sunVis.value = ahead > 0 ? info.sunStrength : 0;
    for (const k of ['exposure', 'haze', 'grain']) uniforms[k].value = settings[k];
    uniforms.exposure.value *= 1 + info.night * 0.4; // eyes adjust after dark
    uniforms.ao.value = level > 1 ? settings.ao : 0;
    uniforms.shafts.value = level > 0 ? settings.shafts : 0;
    uniforms.dof.value = level > 0 ? settings.dof * renderer.getPixelRatio() : 0;
    uniforms.motion.value = level > 0 ? settings.motion : 0;
    renderer.render(quad, flat);
    uniforms.prevViewProj.value.copy(viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  }

  applyLevel();
  return { render, resize, settings, get level() { return level; } };
}
