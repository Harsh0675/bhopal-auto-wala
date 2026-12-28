// What people do and say when the auto hits them, nearly hits them, or is driven badly.
import { animateHuman } from './models.js';

const pick = (list) => list[Math.floor(Math.random() * list.length)];

/** How each kind of person takes a knock: seconds it lasts, voice feeling. */
export const KINDS = {
  gussa: { secs: 5.5, mood: 'angry' }, // shakes a fist and comes after the auto
  gira: { secs: 6.5, mood: 'hurt' }, // falls, gets up slowly, then complains
  dar: { secs: 4, mood: 'scared' }, // jumps back with both hands up
  buzurg: { secs: 6, mood: 'sad' }, // an elder, disappointed and wagging a finger
  paise: { secs: 6, mood: 'angry' }, // wants money for it
  langda: { secs: 6, mood: 'hurt' }, // clutches the leg and limps
};

/** Is this spot inside the auto's footprint (or just outside it, for a near miss)? */
export function touches(x, z, auto) {
  const dx = x - auto.x;
  const dz = z - auto.z;
  const speed = Math.abs(auto.speed);
  if (dx * dx + dz * dz > 7) return null;
  const s = Math.sin(auto.heading);
  const c = Math.cos(auto.heading);
  const along = (dx * s + dz * c) * Math.sign(auto.speed || 1); // + is the way it's moving
  const side = Math.abs(dx * c - dz * s);
  if (speed > 1.5 && side < 0.95 && along > -0.6 && along < 1.9) return 'hit';
  if (speed > 6 && side < 1.9 && along > 0 && along < 2.4) return 'miss';
  return null;
}

export function chooseKind(role, speed) {
  if (speed > 7) return pick(['gira', 'gira', 'langda', 'gussa']);
  if (role === 'elder') return pick(['buzurg', 'buzurg', 'langda']);
  if (role === 'student') return pick(['dar', 'gussa', 'paise']);
  if (role === 'lady') return pick(['gussa', 'dar', 'langda', 'paise']);
  return pick(['gussa', 'gussa', 'paise', 'gira', 'dar', 'langda']);
}

export const startReaction = (kind, fromX, fromZ, auto) => {
  const d = Math.hypot(fromX - auto.x, fromZ - auto.z) || 1;
  return { kind, t: 0, ax: (fromX - auto.x) / d, az: (fromZ - auto.z) / d, ox: 0, oz: 0 };
};

/**
 * Pose and move a person who is reacting. (bx, bz) is where they stood.
 * Returns false once it is over, after putting the figure back to normal.
 */
export function react(g, r, dt, time, bx, bz, auto, y) {
  const { limbs: l, bends: b, head, near } = g.userData;
  const secs = r.kind === 'watch' ? 3.5 : KINDS[r.kind].secs;
  r.t += dt;
  near.rotation.set(0, 0, 0);
  near.position.y = 0;
  head?.rotation.set(0, 0, 0);
  if (r.t >= secs) {
    animateHuman(g, 'idle', time);
    return false;
  }
  const face = Math.atan2(auto.x - (bx + r.ox), auto.z - (bz + r.oz));
  const beat = Math.sin(time * 9) * 0.5 + Math.sin(time * 14.3) * 0.3;
  const ramp = (from, len) => Math.max(0, Math.min(1, (r.t - from) / len));
  const back = 1 - ramp(secs - 1.6, 1.6); // drift back to the original spot at the end
  let out = 0; // metres away from the auto (negative comes toward it)
  let walking = false;
  let pose = r.kind;

  if (r.kind === 'gira') {
    out = ramp(0, 0.3) * 1.2 * back;
    const down = ramp(0, 0.3) * (1 - ramp(2.4, 1.1));
    if (r.t > 3.5) pose = 'gussa';
    else pose = 'gira';
    near.rotation.x = -1.42 * down;
    near.position.y = 0.16 * down;
  } else if (r.kind === 'dar') {
    out = ramp(0, 0.25) * 1.5 * back;
  } else if (r.kind === 'gussa' || r.kind === 'paise') {
    const far = Math.hypot(auto.x - bx, auto.z - bz);
    out = -Math.max(0, Math.min(3, far - 2)) * ramp(0.4, 1.4) * back;
    walking = r.t > 0.4 && r.t < 1.8 && far > 2.4;
  } else if (r.kind === 'langda') {
    out = ramp(0, 0.3) * 0.8 * back;
  }
  r.ox = r.ax * out;
  r.oz = r.az * out;
  g.position.set(bx + r.ox, y, bz + r.oz);
  g.rotation.y = face;
  animateHuman(g, walking || r.t > secs - 1.6 ? 'walk' : 'idle', time);

  if (pose === 'gussa') {
    l.armR.rotation.set(-2.3 + beat * 0.3, 0, 0.15);
    b.armR.rotation.x = -0.7 - beat * 0.5;
    l.armL.rotation.set(-0.3, 0, -0.55);
    head?.rotation.set(0.05, Math.sin(time * 8) * 0.2, 0);
    near.rotation.x = 0.1;
  } else if (pose === 'gira') {
    l.armL.rotation.set(-0.5, 0, -1.1);
    l.armR.rotation.set(-0.5, 0, 1.1);
    l.legL.rotation.x = -0.5;
    b.legL.rotation.x = 1.1;
  } else if (pose === 'dar') {
    l.armL.rotation.x = l.armR.rotation.x = -1.9;
    b.armL.rotation.x = b.armR.rotation.x = -1.2;
    near.rotation.x = -0.18;
    head?.rotation.set(-0.2, Math.sin(time * 19) * 0.12, 0);
  } else if (pose === 'buzurg') {
    l.armR.rotation.set(-1.1, 0, 0.1);
    b.armR.rotation.x = -1.4 + Math.sin(time * 6) * 0.35;
    head?.rotation.set(0.15, Math.sin(time * 3) * 0.35, 0);
    near.rotation.x = 0.12;
  } else if (pose === 'paise') {
    l.armR.rotation.set(-1.25, 0, 0.1);
    b.armR.rotation.x = -0.25 + beat * 0.12;
    l.armL.rotation.set(-0.2, 0, -0.6);
  } else if (pose === 'langda') {
    near.rotation.x = 0.45;
    l.armL.rotation.set(-0.7, 0, 0.1);
    l.armR.rotation.set(-0.7, 0, -0.1);
    l.legL.rotation.x = -0.3;
    b.legL.rotation.x = 0.7;
    head?.rotation.set(-0.3 + Math.sin(time * 5) * 0.08, 0, 0);
  } else if (pose === 'watch') {
    if (r.angry) {
      l.armR.rotation.set(-1.2 + beat * 0.3, 0, 0.3);
      b.armR.rotation.x = -0.8;
    } else {
      l.armL.rotation.set(-0.4, 0, 0.1);
      l.armR.rotation.set(-0.4, 0, -0.1);
      b.armL.rotation.x = b.armR.rotation.x = -1.7;
    }
  }
  return true;
}

/* ---------- what gets said: [Devanagari for the voice, Hinglish for the subtitle] ---------- */
export const TALK = {
  // the person who was hit
  v_gussa: [['ओए! अंधा है क्या? दिखता नहीं आदमी खड़ा है?', 'Oye! Andha hai kya? Dikhta nahi aadmi khada hai?'], ['रुक! रुक वहीं! अभी बताते हैं तेरे को।', 'Ruk! Ruk wahin! Abhi batate hain tere ko.'], ['क्या खाँ! सड़क तुम्हारे अब्बा की है क्या?', 'Kya khan! Sadak tumhare abba ki hai kya?']],
  v_gira: [['आह... अरे माँ... मेरी कमर!', 'Aah... arre maa... meri kamar!'], ['उफ़... गिरा दिया यार... उठा भी नहीं जा रहा।', 'Uff... gira diya yaar... utha bhi nahi ja raha.']],
  v_dar: [['अरे बाप रे! जान निकल गई मेरी!', 'Arre baap re! Jaan nikal gayi meri!'], ['हाय अल्लाह! बाल-बाल बचे!', 'Haay Allah! Baal-baal bache!']],
  v_buzurg: [['बेटा, आराम से। हम बूढ़े लोग भाग नहीं सकते।', 'Beta, aaraam se. Hum boodhe log bhaag nahi sakte.'], ['इतनी जल्दी किस बात की है, बेटा? घर पे कोई इंतज़ार कर रहा है हमारा भी।', 'Itni jaldi kis baat ki hai, beta? Ghar pe koi intezaar kar raha hai hamara bhi.']],
  v_paise: [['पैर पे चढ़ा दिया! निकालो पचास रुपए, दवाई के।', 'Pair pe chadha diya! Nikalo pachaas rupaye, dawai ke.'], ['ऐसे नहीं जाओगे खाँ। पहले हर्जाना दो!', 'Aise nahi jaoge khan. Pehle harjaana do!']],
  v_langda: [['आय हाय, मेरा पाँव... चला नहीं जा रहा।', 'Aay haay, mera paanv... chala nahi ja raha.'], ['घुटना गया मेरा... कल काम पे कैसे जाना होगा?', 'Ghutna gaya mera... kal kaam pe kaise jaana hoga?']],
  // the driver answering
  d_sorry: [['माफ़ करना भाई साहब, ग़लती हो गई।', 'Maaf karna bhai sahab, galti ho gayi.'], ['अरे सॉरी सॉरी! चोट तो नहीं लगी?', 'Arre sorry sorry! Chot to nahi lagi?'], ['माफ़ी, माफ़ी! ब्रेक देर से लगा।', 'Maafi, maafi! Brake der se laga.']],
  d_argue: [['अरे आप भी तो बीच सड़क में चल रहे थे!', 'Arre aap bhi to beech sadak mein chal rahe the!']],
  // the victim's last word
  r_hard: [['सॉरी से क्या होगा? आँख खोल के चलाओ!', 'Sorry se kya hoga? Aankh khol ke chalao!'], ['नंबर नोट कर लिया है मैंने। एम.पी. ज़ीरो चार!', 'Number note kar liya hai maine. MP zero chaar!']],
  r_soft: [['ठीक है, ठीक है... आगे से ध्यान रखना।', 'Theek hai, theek hai... aage se dhyaan rakhna.'], ['चलो जाओ। ऊपर वाले ने बचा लिया।', 'Chalo jao. Upar wale ne bacha liya.']],
  // people nearby
  crowd: [['अरे देखो देखो, ऑटो वाले ने ठोक दिया!', 'Arre dekho dekho, auto wale ne thok diya!'], ['पकड़ो उसे! भागने मत देना!', 'Pakdo use! Bhaagne mat dena!'], ['कोई पानी लाओ इनके लिए।', 'Koi paani lao inke liye.']],
  miss: [['ओए! देख के!', 'Oye! Dekh ke!'], ['अरे अरे! अभी चढ़ा देते!', 'Arre arre! Abhi chadha dete!'], ['पगला गया है क्या ऑटो वाला?', 'Pagla gaya hai kya auto wala?']],
  zigzag: [['सीधा चला ले खाँ! नागिन डांस कर रहा है क्या?', 'Seedha chala le khan! Naagin dance kar raha hai kya?'], ['सुबह-सुबह चढ़ा रखी है क्या?', 'Subah-subah chadha rakhi hai kya?']],
  other: [['अबे देख के! मेरी गाड़ी ठोक दी!', 'Abe dekh ke! Meri gaadi thok di!'], ['क्या कर रहा है यार? रंग उखाड़ दिया पूरा!', 'Kya kar raha hai yaar? Rang ukhaad diya poora!']],
  // your own passenger, getting angrier each time
  p_crash1: [['अरे! संभाल के खाँ, अंदर आदमी बैठा है।', 'Arre! Sambhal ke khan, andar aadmi baitha hai.']],
  p_crash2: [['फिर से? दिमाग़ ख़राब है क्या तुम्हारा!', 'Phir se? Dimaag kharaab hai kya tumhara!']],
  p_hit1: [['अरे रुको! आदमी को लग गई!', 'Arre ruko! Aadmi ko lag gayi!']],
  p_hit2: [['तुम लोगों को मारते हुए चलोगे? शर्म करो!', 'Tum logon ko maarte hue chaloge? Sharam karo!']],
  p_zigzag1: [['भैया, सीधा चलाओ ना। सिर घूम रहा है।', 'Bhaiya, seedha chalao na. Sir ghoom raha hai.']],
  p_zigzag2: [['ये क्या साँप की तरह चला रहे हो! सीधे चलो!', 'Ye kya saanp ki tarah chala rahe ho! Seedhe chalo!']],
  p_leave: [['बस! रोको! मैं यहीं उतर रहा हूँ। एक पैसा नहीं दूँगा!', 'Bas! Roko! Main yahin utar raha hoon. Ek paisa nahi doonga!']],
  p_leave_f: [['बस! रोकिए! मैं यहीं उतर रही हूँ। एक पैसा नहीं दूँगी!', 'Bas! Rokiye! Main yahin utar rahi hoon. Ek paisa nahi doongi!']],
};

const last = {};
/** A line from the bank, never the same one twice running. */
export function sayFrom(key) {
  const list = TALK[key];
  let i = Math.floor(Math.random() * list.length);
  if (list.length > 1 && i === last[key]) i = (i + 1) % list.length;
  last[key] = i;
  return { hi: list[i][0], en: list[i][1], id: `${key}${i + 1}` };
}
