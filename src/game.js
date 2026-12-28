// Shift rules: passengers, haggling, meter, money, fuel, repairs, reputation, sightseeing.
import * as THREE from 'three';
import { clamp, pick, makeRng } from './util.js';
import { PLACES, HOODS, NODES, heightAt, hoodAt, kerbSpot, nearestNode, route, routeLength, inLake } from './map.js';
import { makeHuman, animateHuman } from './models.js';
import { STORIES, DEBT_LIMIT, placeById, progress, openChapter, finished, rentDue, dailyGoals, todayLog, clockText } from './missions.js';
import { EMOTIONS, LINE_MOOD, STORY_MOOD } from './voice.js';
import { createRider, gesture } from './rider.js';
import { KINDS, sayFrom, touches, chooseKind, startReaction, react } from './react.js';
import { SLOGANS, freshGarage, findItem, owns } from './custom.js';

const rng = makeRng(Date.now() % 100000);

// [Devanagari for the voice, Hinglish for the subtitle]
const LINES = {
  hail: [['ऑटो! ओ ऑटो वाले भैया!', 'Auto! O auto wale bhaiya!'], ['अरे खाँ, रुको ज़रा!', 'Arre khan, ruko zara!']],
  ask: [
    ['कैसे हो खाँ? {to} चलोगे? कितना लोगे?', 'Kaise ho khan? {to} chaloge? Kitna loge?'],
    ['भैया, {to} जाना है। मीटर से चलोगे ना?', 'Bhaiya, {to} jaana hai. Meter se chaloge na?'],
    ['मियाँ, {to} तक का क्या भाव है?', 'Miyan, {to} tak ka kya bhaav hai?'],
  ],
  greet: [['बैठिए, आराम से चलेंगे।', 'Baithiye, aaraam se chalenge.'], ['आओ खाँ, बिठो। अभी पहुँचाते हैं।', 'Aao khan, betho. Abhi pahunchate hain.']],
  no: [['अरे इत्ता? रहने दो खाँ, दूसरा ऑटो देख लेंगे।', 'Arre itta? Rehne do khan, doosra auto dekh lenge.']],
  ok: [['ठीक है, चलो।', 'Theek hai, chalo.'], ['चलो मियाँ, पर जल्दी।', 'Chalo miyan, par jaldi.']],
  thanks: [['शुक्रिया भैया! बढ़िया चलाते हो।', 'Shukriya bhaiya! Badhiya chalate ho.'], ['क्या बात है खाँ, मज़ा आ गया।', 'Kya baat hai khan, maza aa gaya.']],
  meh: [['पहुँच तो गए। अगली बार ज़रा धीरे।', 'Pahunch to gaye. Agli baar zara dheere.']],
  crash: [['अरे अरे! देख के चलाओ खाँ!', 'Arre arre! Dekh ke chalao khan!'], ['हड्डी-पसली एक कर दोगे क्या?', 'Haddi-pasli ek kar doge kya?']],
  bump: [['उफ़! गड्ढा देखा करो भैया।', 'Uff! Gaddha dekha karo bhaiya.']],
  rain: [['बारिश हो रही है, धीरे चलाना।', 'Baarish ho rahi hai, dheere chalana.']],
  jam: [['बड़ा ट्रैफ़िक है आज तो।', 'Bada traffic hai aaj to.']],
  view: [['वाह! बड़े तालाब की हवा ही अलग है।', 'Waah! Bade talaab ki hawa hi alag hai.']],
  late: [['देर हो रही है खाँ, ज़रा तेज़!', 'Der ho rahi hai khan, zara tez!']],
};
const NAMES = [['Sharma ji', 'passenger'], ['Zoya', 'lady'], ['Imran bhai', 'passenger'], ['Priya', 'lady'], ['Verma sahab', 'passenger'], ['Rukhsana appa', 'lady'], ['Ankit (student)', 'passenger'], ['Meena didi', 'lady'], ['Chacha jaan', 'passenger']];

export function createGame({ scene, player, audio, hud, world, sky, road }) {
  const SAVE = 'mp04-save-v1';
  const state = {
    mode: 'shift', cash: 200, fuel: 0.8, condition: 1, trips: 0, today: 0, day: 1, hour: 6.5,
    rep: Object.fromEntries(HOODS.map((h) => [h, 10])), seen: [], story: {}, debt: 0, daily: null, garage: freshGarage(),
  };
  try {
    Object.assign(state, JSON.parse(localStorage.getItem(SAVE) || '{}'));
    for (const h of HOODS) state.rep[h] ??= 10;
  } catch { /* storage may be unavailable */ }
  player.dress(state.garage);
  const save = () => {
    try {
      localStorage.setItem(SAVE, JSON.stringify(state));
    } catch { /* ignore */ }
  };

  let waiting = []; // hailing passengers
  let offer = null; // haggle in progress
  let ride = null;
  let near = null; // current interaction
  let spawnTimer = 0;
  let chatter = 8;
  let saveTimer = 0;

  const ringGeo = new THREE.TorusGeometry(2.4, 0.14, 8, 36);
  ringGeo.rotateX(Math.PI / 2);
  const coneGeo = new THREE.ConeGeometry(0.45, 0.9, 4);
  coneGeo.rotateX(Math.PI);
  function marker(color, beam = false) {
    const g = new THREE.Group();
    const m = new THREE.MeshBasicMaterial({ color, fog: false });
    g.add(new THREE.Mesh(ringGeo, m));
    const cone = new THREE.Mesh(coneGeo, m);
    cone.position.y = 3.4;
    g.add(cone);
    if (beam) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 70, 12, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      b.position.y = 37;
      g.add(b);
    }
    g.userData.cone = cone;
    scene.add(g);
    return g;
  }
  const destMarker = marker(0x22d3ee, true);
  destMarker.visible = false;

  const line = (key, who = 'passenger', name = '', vars = {}) => {
    const chosen = pick(rng, LINES[key]);
    let [hi, en] = chosen;
    for (const [k, v] of Object.entries(vars)) {
      hi = hi.replace(`{${k}}`, v);
      en = en.replace(`{${k}}`, v);
    }
    const mood = LINE_MOOD[key] || 'neutral';
    const id = key + (LINES[key].indexOf(chosen) + 1);
    hud.subtitle(`${EMOTIONS[mood].icon} ${name || (who === 'driver' ? 'Aap' : 'Sawari')}`, en);
    audio.speak(hi, en, who, mood, id, name);
  };

  const surge = () => {
    const h = state.hour;
    let m = 1;
    const why = [];
    if ((h >= 8 && h < 10.5) || (h >= 17.5 && h < 20.5)) {
      m *= 1.2;
      why.push('rush hour');
    }
    if (h >= 22 || h < 5) {
      m *= 1.35;
      why.push('night');
    }
    if (sky.state.weather === 'rain') {
      m *= 1.25;
      why.push('rain');
    }
    return { m, why: why.join(' + ') };
  };
  /** Seconds a passenger allows: distance, plus slack for red lights and the Chowk jam. */
  const timeAllowed = (path, length) => {
    const lights = path.slice(1, -1).filter((n) => road.signals[n]).length;
    const jammed = road.jam.level > 0.5 && path.some((n) => road.inJam(...NODES[n]));
    return 60 + length / 4.5 + lights * 14 + (jammed ? 45 : 0);
  };
  const meterFare = (metres) => Math.round((25 + Math.max(0, metres - 100) * 0.12) * surge().m * (finished(state, 'rukhsana') ? 1.1 : 1));

  function spawn(first = false) {
    const px = player.s.x;
    const pz = player.s.z;
    const used = new Set(waiting.map((w) => w.place.id));
    let options = PLACES.filter((p) => {
      const d = Math.hypot(NODES[p.node][0] - px, NODES[p.node][1] - pz);
      return !used.has(p.id) && d > 25 && d < (first ? 120 : waiting.length < 2 ? 220 : 800);
    });
    if (!options.length) options = PLACES.filter((p) => !used.has(p.id));
    const place = pick(rng, options);
    const spot = kerbSpot(place.node, 12 + rng() * 12, Math.floor(rng() * 4));
    if (inLake(spot.x, spot.z)) return;
    const [name, who] = pick(rng, NAMES);
    const g = makeHuman(rng, who === 'lady' ? 'lady' : name.includes('student') ? 'student' : name.includes('Chacha') ? 'elder' : 'commuter');
    g.position.set(spot.x, heightAt(spot.x, spot.z), spot.z);
    g.rotation.y = Math.atan2(spot.faceX, spot.faceZ);
    scene.add(g);
    const m = marker(0xfbbf24);
    m.position.set(spot.x, heightAt(spot.x, spot.z) + 0.2, spot.z);
    let dest = pick(rng, PLACES);
    for (let i = 0; i < 20; i++) {
      const d = routeLength(route(place.node, dest.node));
      if (d > 130 && d < 900) break;
      dest = pick(rng, PLACES);
    }
    if (dest.id === place.id) dest = PLACES[(PLACES.indexOf(place) + 5) % PLACES.length];
    waiting.push({ g, m, place, dest, name, who, x: spot.x, z: spot.z, ttl: 150 + rng() * 120, hailed: false });
  }
  /** Put a regular on the kerb while their chapter is open, and take them away after. */
  function syncStories() {
    for (const story of STORIES) {
      const c = openChapter(state, story);
      const there = waiting.find((w) => w.story === story);
      if (there && there.chapter !== c && offer?.w !== there) remove(there);
      if (!c || ride || waiting.some((w) => w.story === story)) continue;
      const place = placeById(c.from);
      const spot = kerbSpot(place.node, 20, 1);
      const g = makeHuman(rng, story.look);
      g.position.set(spot.x, heightAt(spot.x, spot.z), spot.z);
      g.rotation.y = Math.atan2(spot.faceX, spot.faceZ);
      scene.add(g);
      const m = marker(0xe879f9, true);
      m.position.set(spot.x, heightAt(spot.x, spot.z) + 0.2, spot.z);
      waiting.push({ g, m, place, dest: placeById(c.to), name: story.name, who: story.who, x: spot.x, z: spot.z, ttl: Infinity, hailed: false, story, chapter: c });
      hud.toast(`📖 ${story.name} is waiting at ${place.name} until ${clockText(c.hours[1])}.`);
    }
  }
  function say(part, who, name, story, chapter) {
    const pair = chapter[part];
    const mood = STORY_MOOD[part];
    hud.subtitle(`${EMOTIONS[mood].icon} ${name}`, pair[1]);
    audio.speak(pair[0], pair[1], who, mood, `${story.id}${story.chapters.indexOf(chapter) + 1}-${part}`, name);
  }
  function remove(w) {
    scene.remove(w.g, w.m);
    waiting = waiting.filter((q) => q !== w);
  }
  function clearAll() {
    [...waiting].forEach(remove);
    offer = ride = null;
    unseat();
    destMarker.visible = false;
    hud.dialog(null);
  }

  function beginOffer(w) {
    const path = route(w.place.node, w.dest.node);
    const length = routeLength(path);
    const fare = meterFare(length);
    offer = { w, length, fare, path };
    if (w.story) {
      const c = w.chapter;
      say('ask', w.who, w.name, w.story, c);
      const rules = [c.pace && 'be on time', c.minMood && `keep mood above ${Math.round(c.minMood * 100)}%`, c.noRed && 'no red lights'].filter(Boolean);
      hud.dialog({
        title: `📖 ${w.story.title}: ${c.title}`,
        sub: `To ${w.dest.name} · ₹${fare} + ₹${c.bonus} bonus · ${rules.join(', ')}`,
        choices: ['Chaliye, baithiye', 'Abhi nahi'],
      });
      return;
    }
    const s = surge();
    line('ask', w.who, w.name, { to: w.dest.name });
    hud.dialog({
      title: `${w.name} → ${w.dest.name}`,
      sub: `About ${(length / 250).toFixed(1)} km · meter ₹${fare}${s.why ? ` (${s.why})` : ''}`,
      choices: [`Meter se — ₹${fare}`, `Thoda extra — ₹${Math.round(fare * 1.35)}`, `Chhoot — ₹${Math.round(fare * 0.8)} (+izzat)`, 'Nahi ja sakte'],
    });
  }

  function choose(i) {
    if (!offer) return;
    const { w, length, fare, path } = offer;
    if (w.story) {
      if (i > 1) return;
      offer = null;
      hud.dialog(null);
      if (i === 1) {
        w.refused = true;
        return;
      }
      remove(w);
      startRide(w, fare, length, path, { story: w.story, chapter: w.chapter });
      return;
    }
    if (i === 3) {
      offer = null;
      w.ttl = Math.min(w.ttl, 8);
      w.refused = true;
      hud.dialog(null);
      return;
    }
    let price = fare;
    if (i === 1) {
      price = Math.round(fare * 1.35);
      const chance = clamp(0.3 + state.rep[hoodAt(w.x, w.z)] / 200 + (sky.state.weather === 'rain' ? 0.25 : 0) + (state.hour >= 22 || state.hour < 5 ? 0.15 : 0), 0, 0.9);
      if (rng() > chance) {
        line('no', w.who, w.name);
        offer = null;
        w.ttl = 4;
        w.refused = true;
        hud.dialog(null);
        return;
      }
    }
    if (i === 2) price = Math.round(fare * 0.8);
    hud.dialog(null);
    offer = null;
    line(i === 0 ? 'greet' : 'ok', i === 0 ? 'driver' : w.who, i === 0 ? '' : w.name);
    remove(w);
    startRide(w, price, length, path, { discount: i === 2, extra: i === 1 });
  }

  let rider = null;
  function seat(w) {
    unseat();
    if (!w) return;
    rider = createRider(w.g);
    player.model.group.add(rider);
  }
  function unseat() {
    rider?.removeFromParent();
    rider = null;
  }

  function startRide(w, price, length, path, extras) {
    seat(w);
    const target = kerbSpot(w.dest.node, 16, 0);
    // chapters that are not against the clock get a relaxed limit
    const pace = extras.chapter ? extras.chapter.pace || 1.6 : 1;
    ride = {
      name: w.name, who: w.who, dest: w.dest, price, x: target.x, z: target.z, ...extras,
      length, driven: 0, comfort: 1, limit: timeAllowed(path, length) * pace, time: 0, warned: false, rained: false, viewed: false,
      redRuns: 0, crashes: 0, told: false,
    };
    // drop-offs are spread out for every story passenger
    for (const other of [...waiting]) if (other.story) remove(other);
    destMarker.visible = true;
    destMarker.position.set(target.x, heightAt(target.x, target.z) + 0.2, target.z);
  }

  /** Add money, sending part of it to the owner while rent is badly overdue. */
  function earn(amount) {
    const cut = state.debt > DEBT_LIMIT ? Math.min(state.debt, Math.round(amount * 0.3)) : 0;
    state.debt -= cut;
    state.cash += amount - cut;
    state.today += amount;
    return cut;
  }

  function checkGoals() {
    const log = todayLog(state);
    for (const goal of dailyGoals(state.day)) {
      if (log.done.includes(goal.key) || log[goal.key] < goal.need) continue;
      log.done.push(goal.key);
      state.cash += goal.reward;
      audio.chime();
      hud.toast(`🎯 Target done: ${goal.label} (+₹${goal.reward})`);
    }
  }

  function dropOff() {
    const r = ride;
    const onTime = clamp(1.5 - r.time / r.limit, 0, 1);
    const score = clamp(1 + r.comfort * 2.6 + onTime * 1.4 + (r.discount ? 0.5 : 0) - (r.extra ? 0.4 : 0), 1, 5);
    const stars = Math.round(score);
    let tip = stars >= 4 ? Math.round(r.price * (stars === 5 ? 0.18 : 0.07)) : 0;
    if (finished(state, 'ankit')) tip = Math.round(tip * 1.5);

    let bonus = 0;
    let chapterNote = '';
    if (r.chapter) {
      const c = r.chapter;
      const failed = c.pace && r.time > r.limit ? 'too late' : c.minMood && r.comfort < c.minMood ? 'ride too rough' : c.noRed && r.redRuns ? 'jumped a red light' : '';
      const p = progress(state, r.story);
      if (failed) {
        p.retry = state.day + 1;
        chapterNote = `Chapter failed (${failed}). Try again tomorrow.`;
      } else {
        p.ch++;
        p.retry = state.day;
        bonus = c.bonus;
        chapterNote = p.ch >= r.story.chapters.length ? `Story complete! ${r.story.perk}.` : `Chapter ${p.ch}/${r.story.chapters.length} done.`;
      }
      say(failed ? 'lose' : 'win', r.who, r.name, r.story, c);
    } else line(stars >= 4 ? 'thanks' : 'meh', r.who, r.name);

    const cut = earn(r.price + tip + bonus);
    state.trips++;
    const log = todayLog(state);
    log.earned += r.price + tip + bonus;
    log.trips++;
    if (stars === 5) log.five++;
    if (!r.redRuns && !r.crashes) log.clean++;
    const hood = hoodAt(r.x, r.z);
    state.rep[hood] = clamp(state.rep[hood] + (stars - 2.5) * 3 + (r.discount ? 2 : 0) + (bonus ? 5 : 0), 0, 100);
    audio.coin();
    const money = `₹${r.price}${tip ? ` + ₹${tip} tip` : ''}${bonus ? ` + ₹${bonus} bonus` : ''}${cut ? ` (₹${cut} to Seth ji)` : ''}`;
    hud.toast(`${money} · ${'★'.repeat(stars)}${'☆'.repeat(5 - stars)}${chapterNote ? ` · ${chapterNote}` : ` · ${hood} reputation ${Math.round(state.rep[hood])}`}`);
    ride = null;
    unseat();
    destMarker.visible = false;
    checkGoals();
    save();
  }

  /** Midnight: close the day and pay the auto's owner. */
  function endDay() {
    state.day++;
    if (state.mode === 'shift') {
      const rent = rentDue(state);
      const paid = Math.min(rent, state.cash);
      state.cash -= paid;
      state.debt += rent - paid;
      const extra = Math.min(state.debt, state.cash);
      state.cash -= extra;
      state.debt -= extra;
      hud.toast(`Day ${state.day - 1} closed: earned ₹${state.today}, rent ₹${rent}${state.debt ? `, you owe Seth ji ₹${state.debt}` : ' paid'}.`);
    }
    state.today = 0;
    save();
  }

  function refuel() {
    const cost = Math.ceil((1 - state.fuel) * 320);
    if (cost < 3) return hud.toast('Tank already full.');
    const pay = Math.min(cost, Math.max(0, state.cash));
    if (!pay) {
      state.fuel = Math.max(state.fuel, 0.15);
      return hud.toast('No cash. The pump bhaiya puts in a little CNG on udhaar.');
    }
    state.cash -= pay;
    state.fuel = Math.min(1, state.fuel + pay / 320);
    audio.chime();
    hud.toast(`CNG filled for ₹${pay}.`);
    save();
  }
  function repair() {
    const cost = Math.ceil((1 - state.condition) * 400);
    if (cost < 4) return hud.toast('Gaadi ekdum fit hai.');
    const pay = Math.min(cost, Math.max(0, state.cash));
    if (!pay) return hud.toast('Mistri: "Paise leke aao khan."');
    state.cash -= pay;
    state.condition = Math.min(1, state.condition + pay / 400);
    audio.chime();
    hud.toast(`Repairs done for ₹${pay}.`);
    save();
  }

  function interact() {
    if (offer) return choose(0);
    if (!near) return;
    if (Math.abs(player.s.speed) > 1.6) return hud.toast('Pehle gaadi roko (brake: Space).');
    if (near.kind === 'passenger') beginOffer(near.w);
    else if (near.kind === 'drop') dropOff();
    else if (near.kind === 'fuel') refuel();
    else if (near.kind === 'repair') repair();
    else if (near.kind === 'rescue') {
      state.cash -= 120;
      state.fuel = 0.3;
      audio.chime();
      hud.toast('A friend brought a CNG can. ₹120.');
    }
  }

  /** True when the auto can be worked on: free roam, or parked at a garage. */
  const atGarage = () => state.mode === 'roam' || world.services.some((s) => s.type === 'repair' && Math.hypot(s.x - player.s.x, s.z - player.s.z) < s.r);

  /** Buy (if needed) and fit an item. Free in free roam. */
  function shop(id) {
    if (!atGarage()) return hud.toast('Visit a garage (blue square on the map) to change the auto.');
    const garage = state.garage;
    if (id === 'slogan') garage.slogan = (garage.slogan + 1) % SLOGANS.length;
    else {
      const item = findItem(id);
      const free = state.mode === 'roam';
      if (!owns(garage, id)) {
        if (!free && state.cash < item.price) return hud.toast(`₹${item.price} needed. Kuch aur sawari dhoondo.`);
        // free roam only lends things, so nothing is kept without paying
        if (!free) {
          state.cash -= item.price;
          audio.coin();
        }
        garage.owned.push(id);
        if (free) (garage.trial ||= []).push(id);
      }
      if (item.slot) garage[item.slot] = id;
    }
    player.dress(garage);
    save();
  }
  /** Take back anything only borrowed in free roam. */
  function endTrial() {
    const garage = state.garage;
    if (!garage.trial?.length) return;
    garage.owned = garage.owned.filter((id) => !garage.trial.includes(id));
    if (garage.trial.includes(garage.paint)) garage.paint = 'green';
    if (garage.trial.includes(garage.horn)) garage.horn = 'classic';
    garage.trial = [];
    player.dress(garage);
  }

  /* ---- conversations: each person waits for the other to finish ---- */
  let talkQueue = [];
  let breath = 0;
  function deliver(t) {
    hud.subtitle(`${EMOTIONS[t.mood].icon} ${t.name}`, t.en);
    audio.speak(t.hi, t.en, t.who, t.mood, t.id, t.name);
  }
  const turn = (key, name, who, mood) => ({ ...sayFrom(key), name, who, mood });
  /** A new incident interrupts whatever was being said. */
  function converse(turns) {
    if (!turns.length) return;
    deliver(turns[0]);
    talkQueue = turns.slice(1);
    breath = 0.35;
  }
  function talkOn(dt) {
    if (!talkQueue.length || audio.busy()) return;
    breath -= dt;
    if (breath > 0) return;
    deliver(talkQueue.shift());
    breath = 0.25 + Math.random() * 0.45;
  }

  /** The passenger's temper: a warning, then anger, then they get out. */
  let cross = 0; // seconds before the same kind of thing can anger them again
  function upset(cause) {
    if (!ride) return [];
    ride.anger = (ride.anger || 0) + (cause === 'hit' ? 1.5 : 1);
    ride.cooled = 0;
    ride.comfort = Math.max(0, ride.comfort - (cause === 'zigzag' ? 0.12 : 0.1));
    const who = ride.who;
    const name = ride.name;
    if (ride.anger >= 3.5 && !ride.story) {
      const leaving = turn(who === 'lady' ? 'p_leave_f' : 'p_leave', name, who, 'angry');
      const hood = hoodAt(player.s.x, player.s.z);
      if (state.mode === 'shift') state.rep[hood] = clamp(state.rep[hood] - 4, 0, 100);
      ride = null;
      unseat();
      destMarker.visible = false;
      hud.toast(`${name} got out without paying. Drive straight and gently.`);
      save();
      return [leaving];
    }
    return [turn(`p_${cause}${ride.anger >= 2 ? 2 : 1}`, name, who, ride.anger >= 2 ? 'angry' : 'worried')];
  }

  /** The auto reached a person (from life.js, or someone waiting for a ride). */
  function struck(h) {
    const who = h.female ? 'lady' : 'passenger';
    const name = h.role === 'elder' ? 'Buzurg' : h.female ? 'Aunty' : h.role === 'student' ? 'Student' : 'Bhai sahab';
    if (h.type === 'miss') {
      if (!talkQueue.length && !audio.busy()) converse([turn('miss', name, who, h.role === 'elder' ? 'scared' : 'angry')]);
      return;
    }
    audio.thud(0.9);
    player.s.speed *= 0.3;
    const soft = h.kind === 'buzurg' || h.kind === 'dar';
    const turns = [
      turn(`v_${h.kind}`, name, who, KINDS[h.kind].mood),
      turn(Math.random() < 0.8 ? 'd_sorry' : 'd_argue', 'Aap', 'driver', 'worried'),
      turn(soft ? 'r_soft' : 'r_hard', name, who, soft ? 'sad' : 'angry'),
    ];
    if (h.watchers) turns.push(turn('crowd', 'Bheed', Math.random() < 0.5 ? 'lady' : 'passenger', 'urgent'));
    if (ride) {
      ride.crashes++;
      turns.splice(1, 0, ...upset('hit'));
    }
    if (state.mode === 'shift') {
      const hood = hoodAt(player.s.x, player.s.z);
      state.rep[hood] = clamp(state.rep[hood] - 3, 0, 100);
      if (h.kind === 'paise') {
        const paid = Math.min(50, Math.max(0, state.cash));
        state.cash -= paid;
        if (paid) hud.toast(`You paid ₹${paid} for the injury.`);
      }
      save();
    }
    converse(turns);
  }

  /* ---- weaving: quick left-right-left swings at speed ---- */
  let lastHeading = null;
  let swingSide = 0;
  let swings = [];
  let weaveRest = 0;
  function watchSteering(dt, time) {
    const p = player.s;
    if (lastHeading === null || dt <= 0) {
      lastHeading = p.heading;
      return;
    }
    const d = p.heading - lastHeading;
    lastHeading = p.heading;
    const rate = Math.atan2(Math.sin(d), Math.cos(d)) / dt;
    weaveRest -= dt;
    swings = swings.filter((t) => time - t < 5);
    if (Math.abs(p.speed) > 3.5 && Math.abs(rate) > 0.45 && Math.sign(rate) !== swingSide) {
      swingSide = Math.sign(rate);
      swings.push(time);
    }
    if (swings.length >= 4 && weaveRest <= 0) {
      swings = [];
      weaveRest = 7;
      converse(ride ? upset('zigzag') : [turn('zigzag', 'Raahgeer', 'passenger', 'angry')]);
    }
  }

  function damage(ev) {
    const soft = state.garage.owned.includes('seats') ? 0.65 : 1;
    if (ride && ev.type === 'crash') ride.crashes++;
    if (ev.type === 'crash') {
      audio.crash();
      if (state.mode === 'shift') state.condition = Math.max(0.15, state.condition - 0.09 * ev.power);
      if (ride) {
        ride.comfort = Math.max(0, ride.comfort - (0.35 * ev.power + 0.05) * soft);
      }
      if (cross <= 0) {
        cross = 4;
        const hard = !ev.cow && ev.power > 0.25 ? [turn('other', 'Gaadi wala', 'passenger', 'angry')] : [];
        converse([...hard, ...upset('crash')]);
      }
    } else {
      audio.thud(0.25 + ev.power * 0.6);
      if (state.mode === 'shift') state.condition = Math.max(0.15, state.condition - 0.035 * ev.power * (state.garage.owned.includes('shocks') ? 0.45 : 1));
      if (ride && ev.power > 0.25) {
        ride.comfort = Math.max(0, ride.comfort - 0.2 * ev.power * soft);
        line('bump', ride.who, ride.name);
      }
    }
  }

  function challan() {
    const fine = state.mode === 'shift' ? Math.min(100, Math.max(0, state.cash)) : 0;
    state.cash -= fine;
    if (state.mode === 'shift') {
      const hood = hoodAt(player.s.x, player.s.z);
      state.rep[hood] = clamp(state.rep[hood] - 3, 0, 100);
    }
    if (ride) {
      ride.comfort = Math.max(0, ride.comfort - 0.1);
      ride.redRuns++;
    }
    audio.chime();
    hud.subtitle('Traffic police', 'Oye auto! Laal batti nahi dikhti kya?');
    audio.speak('ओए ऑटो! लाल बत्ती नहीं दिखती क्या?', 'Oye auto! Laal batti nahi dikhti kya?', 'driver', 'angry', 'police', 'police');
    hud.toast(fine ? `Challan ₹${fine} for jumping the red light.` : 'You jumped a red light.');
    save();
  }

  function setMode(mode) {
    state.mode = mode;
    clearAll();
    if (mode === 'shift') endTrial();
    if (mode === 'shift') {
      spawn(true);
      spawn(true);
      hud.toast('Shift shuru! Yellow arrows are waiting passengers.');
    } else hud.toast('Free Roam: no fuel or damage. Find the landmarks.');
    save();
  }

  /** dt real seconds, minutes = in-game minutes elapsed */
  function update(dt, minutes, time) {
    state.hour += minutes / 60;
    while (state.hour >= 24) {
      state.hour -= 24;
      endDay();
    }
    const p = player.s;
    near = null;
    let prompt = '';

    cross -= dt;
    talkOn(dt);
    watchSteering(dt, time);
    if (ride?.anger) {
      // half a minute of calm driving and they cool down a step
      ride.cooled = (ride.cooled || 0) + dt;
      if (ride.cooled > 30) {
        ride.anger = Math.max(0, ride.anger - 1);
        ride.cooled = 0;
      }
    }

    // sightseeing discoveries work in both modes
    for (const l of world.landmarks) {
      if (!state.seen.includes(l.name) && Math.hypot(l.x - p.x, l.z - p.z) < l.r + 16) {
        state.seen.push(l.name);
        hud.discover(l, state.seen.length, world.landmarks.length);
        audio.chime();
        save();
      }
    }

    if (state.mode === 'shift') {
      state.fuel = Math.max(0, state.fuel - Math.abs(p.speed) * dt * 0.00011 - dt * 0.0002);
      syncStories();
      const regulars = waiting.filter((w) => !w.story).length;
      spawnTimer -= dt;
      if (spawnTimer <= 0 && regulars < (ride ? 0 : 5)) {
        spawn(!regulars);
        spawnTimer = regulars < 3 ? 1.5 : 9;
      }
      for (const w of [...waiting]) {
        w.ttl -= dt;
        const d = Math.hypot(w.x - p.x, w.z - p.z);
        if (w.ttl <= 0 && d > 14 && offer?.w !== w) {
          remove(w);
          continue;
        }
        if (!w.react && (w.cool = (w.cool || 0) - dt) <= 0 && touches(w.x, w.z, p) === 'hit' && Math.abs(p.speed) > 2.5) {
          const kind = chooseKind('walker', Math.abs(p.speed));
          w.react = startReaction(kind, w.x, w.z, p);
          w.cool = 14;
          w.refused = true;
          if (offer?.w === w) {
            offer = null;
            hud.dialog(null);
          }
          struck({ type: 'hit', kind, female: w.who === 'lady', role: 'walker', watchers: 0 });
        }
        if (w.react) {
          if (!react(w.g, w.react, dt, time, w.x, w.z, p, heightAt(w.x, w.z))) {
            w.react = null;
            w.g.position.set(w.x, heightAt(w.x, w.z), w.z);
          }
          continue;
        }
        const calm = w.refused || d > 45;
        animateHuman(w.g, calm && Math.sin(time * 0.8 + w.x) < 0.3 ? 'idle' : w.refused ? 'idle' : 'wave', time);
        w.g.visible = d < 200;
        // "not now" wears off once the auto has driven away
        if (w.story && w.refused && d > 25) w.refused = false;
        w.m.userData.cone.position.y = 3.4 + Math.sin(time * 4) * 0.3;
        w.m.rotation.y = time;
        if (!w.story && !w.hailed && !ride && d < 30 && !w.refused) {
          w.hailed = true;
          line('hail', w.who, w.name);
        }
        if (!ride && !offer && !w.refused && d < 7) {
          near = { kind: 'passenger', w };
          prompt = `Press E — pick up ${w.name}`;
        }
      }
      if (offer && Math.hypot(offer.w.x - p.x, offer.w.z - p.z) > 14) {
        offer = null;
        hud.dialog(null);
      }
      if (ride) {
        ride.time += dt;
        ride.driven += Math.abs(p.speed) * dt;
        destMarker.userData.cone.position.y = 3.4 + Math.sin(time * 4) * 0.3;
        if (Math.hypot(ride.x - p.x, ride.z - p.z) < 10) {
          near = { kind: 'drop' };
          prompt = `Press E — drop ${ride.name} at ${ride.dest.name}`;
        }
        if (ride.chapter && !ride.told && ride.driven > ride.length * 0.4) {
          ride.told = true;
          chatter = 16;
          say('mid', ride.who, ride.name, ride.story, ride.chapter);
        }
        chatter -= dt;
        if (chatter <= 0 && !talkQueue.length && !audio.busy()) {
          chatter = 14 + rng() * 10;
          if (ride.time > ride.limit && !ride.warned) {
            ride.warned = true;
            line('late', ride.who, ride.name);
          } else if (sky.state.weather === 'rain' && !ride.rained) {
            ride.rained = true;
            line('rain', ride.who, ride.name);
          } else if (p.x < -90 && p.z < 0 && !ride.viewed) {
            ride.viewed = true;
            line('view', ride.who, ride.name);
          } else if (Math.abs(p.speed) < 2) line('jam', ride.who, ride.name);
        }
      }
      for (const s of world.services) {
        if (!near && Math.hypot(s.x - p.x, s.z - p.z) < s.r) {
          near = { kind: s.type };
          prompt = s.type === 'fuel' ? `Press E — fill CNG (₹${Math.ceil((1 - state.fuel) * 320)})` : `E — repair (₹${Math.ceil((1 - state.condition) * 400)})  ·  G — garage shop`;
        }
      }
      if (!near && state.fuel <= 0) {
        near = { kind: 'rescue' };
        prompt = 'Out of CNG! Push slowly to a pump, or press E to call a friend (₹120)';
      }
    }
    saveTimer += dt;
    if (saveTimer > 10) {
      saveTimer = 0;
      save();
    }
    hud.prompt(offer ? '' : prompt, near ? near.kind : null);
  }

  /** Current navigation target and road route for the map. */
  /** What the auto badly needs right now, if that should override where we're heading. */
  function need() {
    if (state.mode !== 'shift') return null;
    if (state.fuel <= (ride ? 0.05 : 0.2)) return 'fuel';
    if (state.condition <= (ride ? 0.16 : 0.35)) return 'repair';
    return null;
  }
  function serviceRoute(type) {
    const from = nearestNode(player.s.x, player.s.z);
    let best = null;
    for (const s of world.services) {
      if (s.type !== type) continue;
      const path = route(from, s.node);
      let dist = Math.hypot(s.x - NODES[s.node][0], s.z - NODES[s.node][1]) + Math.hypot(player.s.x - NODES[from][0], player.s.z - NODES[from][1]);
      for (let i = 1; i < path.length; i++) dist += Math.hypot(NODES[path[i]][0] - NODES[path[i - 1]][0], NODES[path[i]][1] - NODES[path[i - 1]][1]);
      if (!best || dist < best.dist) best = { path, x: s.x, z: s.z, name: s.name, dist, service: type };
    }
    return best;
  }

  let warned = null;
  function guidance() {
    const want = need();
    if (want !== warned) {
      warned = want;
      if (want) hud.toast(want === 'fuel' ? '⛽ CNG running out! The map shows the way to the nearest station.' : '🔧 The auto needs work. The map shows the way to the nearest garage.');
    }
    if (want) return serviceRoute(want);
    if (!ride) return null;
    const path = route(nearestNode(player.s.x, player.s.z), ride.dest.node);
    return { path, x: ride.x, z: ride.z, name: ride.dest.name, dist: Math.hypot(ride.x - player.s.x, ride.z - player.s.z) };
  }

  /** Everything the journal shows. */
  function journal() {
    const log = todayLog(state);
    return {
      day: state.day,
      goals: dailyGoals(state.day).map((q) => ({ ...q, have: Math.min(log[q.key], q.need), done: log.done.includes(q.key) })),
      rent: rentDue(state),
      debt: state.debt,
      stories: STORIES.map((story) => {
        const p = progress(state, story);
        const c = story.chapters[p.ch];
        let status = `✅ Complete. ${story.perk}.`;
        if (c) {
          const when = `${clockText(c.hours[0])}–${clockText(c.hours[1])}`;
          status = ride?.story === story ? `On board: drop at ${ride.dest.name}` : `${c.title}: ${placeById(c.from).name}, ${when}${state.day < p.retry ? ' (from tomorrow)' : openChapter(state, story) ? ' · waiting now' : ''}`;
        }
        return { title: story.title, name: story.name, ch: p.ch, total: story.chapters.length, status };
      }),
    };
  }

  /** Body language for whoever is talking. */
  function emote(time) {
    const mood = audio.talking();
    const name = audio.speaker();
    // the passenger acts out their own lines, and looks worried while others argue
    if (rider) gesture(rider, mood && name === ride?.name ? mood : talkQueue.length ? 'worried' : null, time, true);
    else if (offer && name === offer.w.name) gesture(offer.w.g, mood, time, false);
  }

  return {
    emote, struck,
    state, update, journal, shop, atGarage, interact, choose, damage, challan, setMode, guidance, save, meterFare,
    get ride() { return ride; },
    get offer() { return offer; },
    get waiting() { return waiting; },
    honk() {
      if (!ride && state.mode === 'shift') for (const w of waiting) if (Math.hypot(w.x - player.s.x, w.z - player.s.z) < 40 && !w.refused) w.hailed = false;
    },
  };
}
