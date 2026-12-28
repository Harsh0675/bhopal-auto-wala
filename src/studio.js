// Lighting debug panel, and loading of the player's own .glb / .gltf models.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { contactShadow } from './pbr.js';

const SLIDERS = [
  ['exposure', 'Exposure', 0.4, 2, 0.05],
  ['envLight', 'Sky reflections', 0, 2, 0.05],
  ['sunLight', 'Sun strength', 0, 2.5, 0.05],
  ['haze', 'Sun haze', 0, 1, 0.02],
  ['shafts', 'Light shafts', 0, 1, 0.02],
  ['ao', 'Ambient occlusion', 0, 2, 0.1],
  ['dof', 'Depth of field', 0, 8, 0.5],
  ['motion', 'Motion blur', 0, 1, 0.05],
  ['grain', 'Film grain', 0, 0.1, 0.002],
];

/** Scale a loaded model to the wanted size, centre it and stand it on the ground. */
function fit(model, { length, height }) {
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const scale = length ? length / Math.max(size.x, size.z) : height / size.y;
  const mid = box.getCenter(new THREE.Vector3());
  const holder = new THREE.Group();
  model.position.set(-mid.x, -box.min.y, -mid.z);
  holder.add(model);
  holder.scale.setScalar(scale);
  model.traverse((o) => {
    if (o.isMesh) o.castShadow = o.receiveShadow = true;
  });
  return holder;
}

export function createStudio({ scene, player, post, sky, hud, audio }) {
  const $ = (id) => document.getElementById(id);
  const settings = post.settings;
  Object.assign(settings, { envLight: 1.35, sunLight: 1 });
  const defaults = { ...settings };

  const body = $('l-body');
  const inputs = {};
  for (const [key, label, min, max, stepSize] of SLIDERS) {
    const row = body.appendChild(document.createElement('label'));
    row.append(label);
    const input = row.appendChild(Object.assign(document.createElement('input'), { type: 'range', min, max, step: stepSize, value: settings[key] }));
    input.oninput = () => (settings[key] = Number(input.value));
    inputs[key] = input;
  }
  $('l-quality').value = settings.quality;
  $('l-quality').onchange = (e) => localStorage.setItem('mp04-quality', (settings.quality = e.target.value));
  $('l-reset').onclick = () => {
    Object.assign(settings, defaults, { quality: settings.quality });
    for (const k in inputs) inputs[k].value = settings[k];
  };

  $('l-voice').onchange = (e) => {
    const n = audio.addClips(e.target.files);
    hud.toast(n ? `${n} voice clip${n > 1 ? 's' : ''} loaded.` : 'Pick audio files such as crash1.mp3.');
    e.target.value = '';
  };

  /* ---- custom models ---- */
  let custom = null; // the model standing in for the auto
  function removeAuto() {
    if (!custom) return;
    player.model.group.remove(custom);
    for (const c of player.model.group.children) c.visible = c.userData.wasVisible ?? true;
    custom = null;
  }

  /** files: a .glb, or a .gltf together with its .bin and textures. */
  async function load(files) {
    const list = [...files];
    const main = list.find((f) => /\.(glb|gltf)$/i.test(f.name));
    if (!main) return hud.toast('Pick a .glb file, or a .gltf with its .bin and textures.');
    const urls = new Map(list.map((f) => [f.name, URL.createObjectURL(f)]));
    const manager = new THREE.LoadingManager();
    manager.setURLModifier((url) => urls.get(decodeURIComponent(url.split('/').pop())) || url);
    try {
      const gltf = await new GLTFLoader(manager).loadAsync(urls.get(main.name));
      const asAuto = $('l-as').value === 'auto';
      if (asAuto) {
        removeAuto();
        custom = fit(gltf.scene, { length: 2.8 });
        for (const c of player.model.group.children) {
          c.userData.wasVisible = c.visible;
          if (!c.userData.blob) c.visible = false;
        }
        player.model.group.add(custom);
      } else {
        const prop = fit(gltf.scene, { height: 1.75 });
        const s = player.s;
        prop.position.set(s.x + Math.sin(s.heading) * 4, player.model.group.position.y, s.z + Math.cos(s.heading) * 4);
        prop.rotation.y = s.heading + Math.PI;
        const shadow = contactShadow(prop, 1, 1);
        shadow.scale.setScalar(1.2 / prop.scale.x);
        scene.add(prop);
      }
      hud.toast(`Loaded ${main.name}`);
    } catch (err) {
      console.warn(err);
      hud.toast(`Could not load ${main.name}. The built-in model stays.`);
    } finally {
      for (const u of urls.values()) URL.revokeObjectURL(u);
    }
  }
  $('l-file').onchange = (e) => {
    load(e.target.files);
    e.target.value = '';
  };
  $('l-restore').onclick = removeAuto;
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    if (e.dataTransfer.files.length) load(e.dataTransfer.files);
  });

  return { settings, load, removeAuto };
}
