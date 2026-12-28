# MP04: Bhopal Auto Wala

A browser game: drive an auto-rickshaw through a stylised, compressed Bhopal.
Three.js via an import map, all art drawn in code, all sound synthesised with Web Audio.

## Run it

**Easiest (offline, nothing to install):** double-click `dist/mp04-bhopal-auto-wala.html`.

**From source:** `node serve.mjs`, then open http://localhost:8404 (loads Three.js from jsDelivr).

**Rebuild the single file after edits:** `npm install`, then `node build.mjs`.

## Controls

W A S D / arrows drive · Space brake · E or F pick up, drop, pump, repair · 1 / 2 accept or decline a fare ·
H horn · Z / X indicators · C camera · M map · J journal · G garage · B radio · L lighting panel · T weather · N mute · R tow to road · Esc pause.
Touch controls appear on touch screens (or the Touch button). On a phone, tap 📱 to steer by tilting it like a wheel; ▲, ▼ and STOP stay manual, and ⟲ sets straight ahead.
Phones start on Low graphics for speed; choose High or Auto under More → Graphics.

## Layout

| File | What it holds |
| --- | --- |
| `src/map.js` | Road graph, lakes, hills, places, routing |
| `src/world.js` | Terrain, roads, buildings, landmarks, colliders |
| `src/sky.js` | Day-night cycle, sun, moon, weather |
| `src/missions.js` | Story chapters, daily targets, rent |
| `src/details.js`, `src/custom.js` | Street and landmark detail, garage catalogue |
| `src/pbr.js`, `src/foliage.js`, `src/people.js` | Procedural materials, trees, characters |
| `src/post.js`, `src/studio.js` | Post effects, lighting panel, .glb loading |
| `src/voice.js`, `src/rider.js` | Emotional speech, seated passenger's gestures |
| `src/react.js` | People's reactions to being hit, and the angry lines |
| `src/traffic.js` | Signals, overtaking, cows, rush-hour jam |
| `src/life.js`, `src/models.js` | People, pushcarts, low-poly models |
| `src/auto.js` | Driving physics and cameras |
| `src/game.js` | Fares, money, fuel, reputation |
| `src/audio.js` | Engine, horn, ambience, voice lines |
| `src/hud.js`, `src/main.js` | Watch, maps, input, main loop |
