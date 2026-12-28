// Day-night cycle, sun and moon, weather states, rain and mist.
import * as THREE from 'three';
import { canvasTexture, clamp, lerp, smooth } from './util.js';
import { LAKES, heightAt } from './map.js';
import { shared } from './pbr.js';

// hour, sky top, horizon, sun colour, sun strength, ambient strength
const KEYS = [
  [0, '#050a1c', '#121b36', '#8aa4d6', 0.34, 0.42],
  [4.8, '#0b1230', '#28294a', '#8aa4d6', 0.3, 0.45],
  [6, '#4a63a0', '#f4a16f', '#ffb27a', 0.9, 0.75],
  [8, '#5c9be0', '#cfe2ee', '#fff0d8', 2.0, 1.05],
  [12.5, '#2f7fe0', '#dce9f2', '#ffffff', 2.7, 1.25],
  [16, '#4a8fd8', '#e9dcc4', '#ffe4ba', 2.2, 1.1],
  [17.8, '#5672b8', '#ff9d52', '#ff9a45', 1.7, 0.85],
  [19, '#232a5e', '#a9507a', '#c06a9a', 0.45, 0.62],
  [20.3, '#08102a', '#1b2444', '#8aa4d6', 0.34, 0.46],
  [24, '#050a1c', '#121b36', '#8aa4d6', 0.34, 0.42],
];

export const WEATHERS = {
  clear: { label: 'Sunny / Clear', icon: '☀', near: 140, far: 820, sun: 1, gray: 0, rain: 0, wet: 0, mist: 0, wind: 0.5 },
  haze: { label: 'Hazy / Misty', icon: '🌫', near: 8, far: 150, sun: 0.45, gray: 0.6, rain: 0, wet: 0.08, mist: 1, wind: 0.25 },
  rain: { label: 'Monsoon Rain', icon: '🌧', near: 25, far: 250, sun: 0.28, gray: 0.8, rain: 1, wet: 1, mist: 0.2, wind: 1.2 },
  overcast: { label: 'Overcast / Breezy', icon: '☁', near: 90, far: 520, sun: 0.4, gray: 0.75, rain: 0, wet: 0, mist: 0, wind: 1.6 },
};

export function createSky(scene, camera, renderer) {
  const hemi = new THREE.HemisphereLight(0xffffff, 0x6b5a48, 1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -48, right: 48, top: 48, bottom: -48, near: 10, far: 320 });
  sun.shadow.radius = 3;
  sun.shadow.bias = -0.0002;
  sun.shadow.normalBias = 0.06;
  scene.add(sun, sun.target);
  scene.fog = new THREE.Fog(0xcfe2ee, 100, 700);

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(900, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3() }, glow: { value: new THREE.Color() }, uTime: { value: 0 }, cover: { value: 0.3 }, clouds: { value: 1 } },
      vertexShader: `varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `uniform vec3 top,hor,sunDir,glow; uniform float uTime,cover,clouds; varying vec3 vD;
        float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
        float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
        float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<5;i++){ s+=a*noise(p); p*=2.1; a*=.5; } return s; }
        void main(){ vec3 d = normalize(vD); float h = clamp(d.y,0.,1.);
          vec3 c = mix(hor, top, pow(h,0.55));
          float s = max(dot(d, sunDir),0.);
          // forward scattering: wide warm wash near the horizon, tight halo at the sun
          c += glow*(pow(s,3.)*0.22*(1.-h) + pow(s,24.)*0.2 + pow(s,400.)*1.6);
          if(clouds>0.5){
          vec2 q = d.xz/(d.y+0.16)*1.7 + vec2(uTime*0.006, uTime*0.002);
          float n = fbm(q + fbm(q*0.6));
          float cl = smoothstep(0.78-cover*0.5, 0.98-cover*0.35, n) * smoothstep(0.0,0.14,d.y);
          vec3 lit = hor*1.05 + glow*(0.3+pow(s,6.)*0.7);
          c = mix(c, mix(lit, top*0.85+hor*0.25, smoothstep(0.55,0.95,n)*0.8), cl*0.85);
          }
          gl_FragColor = vec4(c,1.);
          #include <colorspace_fragment>
        }`,
    }),
  );
  dome.renderOrder = 1; // after the solid scenery: only visible sky gets shaded
  scene.add(dome);

  const sunBall = new THREE.Mesh(new THREE.SphereGeometry(17, 24, 16), new THREE.MeshBasicMaterial({ color: 0xfff4c0, fog: false }));
  const moonTex = canvasTexture(128, 64, (g, w, h) => {
    g.fillStyle = '#e8ecf5';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      g.fillStyle = `rgba(120,130,150,${0.15 + Math.random() * 0.3})`;
      g.beginPath();
      g.arc(Math.random() * w, Math.random() * h, 1 + Math.random() * 6, 0, 7);
      g.fill();
    }
  });
  const moonBall = new THREE.Mesh(new THREE.SphereGeometry(13, 24, 16), new THREE.MeshBasicMaterial({ map: moonTex, fog: false, transparent: true }));
  scene.add(sunBall, moonBall);

  const starPos = [];
  for (let i = 0; i < 900; i++) {
    const a = Math.random() * Math.PI * 2;
    const y = 0.08 + Math.random() * 0.9;
    const r = Math.sqrt(1 - y * y);
    starPos.push(Math.cos(a) * r * 860, y * 860, Math.sin(a) * r * 860);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 1.8, sizeAttenuation: false, fog: false, transparent: true, depthWrite: false }));
  scene.add(stars);

  // rain streaks in a box around the camera
  const DROPS = 2200;
  const rainPos = new Float32Array(DROPS * 6);
  const drops = Array.from({ length: DROPS }, () => [Math.random() * 60 - 30, Math.random() * 30, Math.random() * 60 - 30]);
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0xbcd4ee, transparent: true, opacity: 0.45 }));
  rain.frustumCulled = false;
  scene.add(rain);

  // mist banks along the lake edges and low ground
  const mistTex = canvasTexture(128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,0.8)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
  });
  const mistMat = new THREE.SpriteMaterial({ map: mistTex, transparent: true, opacity: 0, depthWrite: false, color: 0xdde6ee });
  const mist = new THREE.Group();
  for (const poly of LAKES) {
    for (let i = 0; i < poly.length; i++) {
      const [ax, az] = poly[i];
      const [bx, bz] = poly[(i + 1) % poly.length];
      const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 30);
      for (let k = 0; k < n; k++) {
        const s = new THREE.Sprite(mistMat);
        const x = ax + ((bx - ax) * k) / n;
        const z = az + ((bz - az) * k) / n;
        s.position.set(x, heightAt(x, z) + 2.2, z);
        s.scale.set(42, 8, 1);
        s.userData.x = x;
        mist.add(s);
      }
    }
  }
  scene.add(mist);

  const state = {
    weather: 'clear',
    auto: true,
    timer: 150, // game minutes until the next natural change
    p: { ...WEATHERS.clear },
    night: 0,
    wet: 0,
    sunDir: new THREE.Vector3(),
    sunColor: new THREE.Color(),
    sunStrength: 0,
  };
  const tune = {}; // filled by the lighting panel
  const cTop = new THREE.Color();
  const cHor = new THREE.Color();
  const cSun = new THREE.Color();
  const tmp = new THREE.Color();
  const sunDir = new THREE.Vector3();
  const moonDir = new THREE.Vector3();

  function setWeather(name, manual = true) {
    state.weather = name;
    if (manual) state.auto = false;
  }

  function natural(hour) {
    const r = Math.random();
    if (hour >= 4.5 && hour < 8 && r < 0.6) return 'haze';
    if (r < 0.5) return 'clear';
    if (r < 0.7) return 'overcast';
    if (r < 0.88) return 'rain';
    return 'clear';
  }

  function update(dt, gameMinutes, hour, focus, world, time) {
    if (state.auto) {
      state.timer -= gameMinutes;
      if (state.timer <= 0) {
        state.weather = natural(hour);
        state.timer = 90 + Math.random() * 180;
      }
    }
    const target = WEATHERS[state.weather];
    const k = 1 - Math.exp(-dt * 0.8);
    for (const key of ['near', 'far', 'sun', 'gray', 'rain', 'mist', 'wind']) state.p[key] = lerp(state.p[key], target[key], k);
    state.wet = lerp(state.wet, target.wet, 1 - Math.exp(-dt * (target.wet > state.wet ? 0.45 : 0.07)));
    const p = state.p;

    let i = 0;
    while (i < KEYS.length - 2 && hour >= KEYS[i + 1][0]) i++;
    const a = KEYS[i];
    const b = KEYS[i + 1];
    const t = (hour - a[0]) / (b[0] - a[0]);
    cTop.set(a[1]).lerp(tmp.set(b[1]), t);
    cHor.set(a[2]).lerp(tmp.set(b[2]), t);
    cSun.set(a[3]).lerp(tmp.set(b[3]), t);
    const sunI = lerp(a[4], b[4], t);
    const amb = lerp(a[5], b[5], t);
    const day = smooth(5.2, 7.5, hour) * (1 - smooth(17.8, 19.6, hour));
    state.night = 1 - day;

    // overcast/rain/haze pull the sky towards a flat grey of matching brightness
    const lum = cHor.r * 0.3 + cHor.g * 0.55 + cHor.b * 0.15;
    const grey = tmp.setRGB(lum * 0.8, lum * 0.84, lum * 0.9);
    cHor.lerp(grey, p.gray);
    cTop.lerp(grey.multiplyScalar(0.75), p.gray);

    dome.material.uniforms.top.value.copy(cTop);
    dome.material.uniforms.hor.value.copy(cHor);
    scene.fog.color.copy(cHor);
    scene.fog.near = p.near;
    scene.fog.far = p.far;

    // the sun rises in the east (+x), passes south (+z) and sets in the west
    const sa = ((hour - 6) / 12.6) * Math.PI;
    sunDir.set(Math.cos(sa), Math.sin(sa), 0.38).normalize();
    const ma = ((((hour - 18.4) % 24) + 24) % 24) / 11.8 * Math.PI;
    moonDir.set(Math.cos(ma), Math.sin(ma) * 0.85, -0.3).normalize();
    state.sunDir.copy(sunDir);

    dome.position.copy(camera.position);
    stars.position.copy(camera.position);
    sunBall.position.copy(camera.position).addScaledVector(sunDir, 780);
    moonBall.position.copy(camera.position).addScaledVector(moonDir, 780);
    sunBall.visible = sunDir.y > -0.05 && p.gray < 0.7;
    sunBall.material.color.copy(cSun).lerp(tmp.set(0xffffff), 0.35);
    moonBall.visible = moonDir.y > -0.05;
    moonBall.material.opacity = clamp(state.night + 0.15, 0, 1) * (1 - p.gray * 0.8);
    stars.material.opacity = clamp(state.night - p.gray, 0, 1);
    dome.material.uniforms.sunDir.value.copy(sunDir);
    dome.material.uniforms.glow.value.copy(cSun).multiplyScalar((1 - p.gray) * (sunDir.y > -0.15 ? 1 : 0));

    const useSun = sunDir.y > 0.03;
    const lightDir = useSun ? sunDir : moonDir.y > 0.05 ? moonDir : tmpUp;
    const gain = tune.sunLight ?? 1;
    sun.color.copy(cSun);
    sun.intensity = sunI * p.sun * (useSun ? clamp(sunDir.y * 5, 0.25, 1) : 1) * 1.35 * gain;
    // move the shadow window in whole texels so edges don't crawl
    const texel = 96 / 2048;
    focus = { x: Math.round(focus.x / texel) * texel, y: focus.y, z: Math.round(focus.z / texel) * texel };
    sun.position.set(focus.x, focus.y, focus.z).addScaledVector(lightDir, 160);
    sun.target.position.copy(focus);
    hemi.intensity = amb * (1 + p.gray * 0.25) * (tune.lite ? 1.5 + state.night * 2.6 : 0.45);
    dome.material.uniforms.clouds.value = tune.lite ? 0 : 1;
    dome.material.uniforms.uTime.value = time;
    dome.material.uniforms.cover.value = lerp(0.28, 1, p.gray);
    scene.environmentIntensity = (0.55 + state.night * 0.2) * (tune.envLight ?? 1);
    relight(dt, hour, p.gray);
    shared.wet.value = state.wet;
    shared.day.value = (1 - state.night * 0.9) * (1 - p.gray * 0.4);
    state.sunColor.copy(cSun);
    state.sunStrength = clamp(sunDir.y * 6, 0, 1) * (1 - p.gray);
    motes.material.opacity = 0.5 * (1 - state.night) * (1 - p.rain);
    motes.visible = false; // floating specks read as noise, so they stay off
    if (motes.visible) drift(time);
    hemi.color.copy(cHor).lerp(tmp.set(0xffffff), 0.45);

    world.setNight(clamp(state.night + p.gray * 0.15, 0, 1));
    world.setWet(state.wet);
    const u = world.water.uniforms;
    u.uTime.value = time;
    u.uSky.value.copy(cHor).lerp(cTop, 0.45);
    u.uDeep.value.set('#1d4a55').multiplyScalar(0.12 + 0.88 * (1 - state.night));
    u.uSunDir.value.copy(useSun ? sunDir : moonDir);
    u.uSunCol.value.copy(cSun).multiplyScalar(p.sun * (useSun ? 1 : 0.5));
    u.uFog.value.copy(cHor);
    u.uNear.value = p.near;
    u.uFar.value = p.far;
    u.uWind.value = p.wind;
    world.puddleMat.color.copy(cHor).lerp(cTop, 0.3);

    rain.visible = p.rain > 0.03;
    if (rain.visible) {
      const n = Math.floor(DROPS * p.rain);
      rainGeo.setDrawRange(0, n * 2);
      for (let d = 0; d < n; d++) {
        const q = drops[d];
        q[1] -= dt * 28;
        if (q[1] < 0) q[1] += 30;
        const x = camera.position.x + q[0];
        const y = camera.position.y - 10 + q[1];
        const z = camera.position.z + q[2];
        rainPos.set([x, y, z, x + 0.12, y + 0.9, z + 0.05], d * 6);
      }
      rainGeo.attributes.position.needsUpdate = true;
    }
    mistMat.opacity = p.mist * 0.42;
    mist.visible = p.mist > 0.03;
    if (mist.visible) for (const s of mist.children) s.position.x = s.userData.x + Math.sin(time * 0.15 + s.position.z) * 5;
  }
  /* image based light: the sky itself, over a plain ground, prefiltered for reflections */
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envDome = new THREE.Mesh(dome.geometry, dome.material);
  envDome.scale.setScalar(0.1);
  const envGround = new THREE.Mesh(new THREE.CircleGeometry(88, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x555555, fog: false }));
  envGround.position.y = -3;
  envScene.add(envDome, envGround);
  let envTarget = null;
  let envAge = 9;
  const envKey = new THREE.Vector4(-9, -9, -9, -9);
  function relight(dt, hour, gray) {
    if (tune.lite) {
      scene.environment = null;
      envKey.x = -9; // rebuild when quality goes back up
      return;
    }
    envAge += dt;
    if (envAge < 1.2 || (Math.abs(hour - envKey.x) < 0.2 && Math.abs(gray - envKey.y) < 0.05)) return;
    envAge = 0;
    envKey.set(hour, gray, 0, 0);
    envGround.material.color.copy(dome.material.uniforms.hor.value).multiplyScalar(0.3).add(tmpGround.set(0x2a2016).multiplyScalar(1 - state.night));
    const next = pmrem.fromScene(envScene, 0.02, 0.1, 200);
    envTarget?.dispose();
    envTarget = next;
    scene.environment = next.texture;
  }
  const tmpGround = new THREE.Color();

  /* dust drifting in the light */
  const MOTES = 500;
  const moteHome = Float32Array.from({ length: MOTES * 3 }, () => Math.random());
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MOTES * 3), 3));
  const motes = new THREE.Points(moteGeo, new THREE.PointsMaterial({ color: 0xffe2b0, size: 0.028, transparent: true, depthWrite: false, opacity: 0.4, blending: THREE.AdditiveBlending }));
  motes.frustumCulled = false;
  scene.add(motes);
  function drift(time) {
    const p = moteGeo.attributes.position.array;
    const wrap = (v, c, span) => ((((v - c) % span) + span * 1.5) % span) - span / 2 + c;
    for (let i = 0; i < MOTES * 3; i += 3) {
      p[i] = wrap(moteHome[i] * 24 + time * 0.22 + Math.sin(time * 0.4 + i) * 0.3, camera.position.x, 24);
      p[i + 1] = wrap(moteHome[i + 1] * 8 + Math.sin(time * 0.3 + i * 2) * 0.4, camera.position.y, 8);
      p[i + 2] = wrap(moteHome[i + 2] * 24 + time * 0.08, camera.position.z, 24);
    }
    moteGeo.attributes.position.needsUpdate = true;
  }

  const tmpUp = new THREE.Vector3(0.2, 1, 0.1).normalize();

  return { state, update, setWeather, tune };
}
