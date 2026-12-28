// Emotional delivery for spoken lines: how each feeling sounds, which voice a character
// uses, and recorded (or AI-dubbed) clips that replace the built-in voice when supplied.

// rate and pitch multiply the character's own voice; gap is the breath between phrases (ms)
export const EMOTIONS = {
  neutral: { icon: '💬', rate: 1.0, pitch: 1.0, volume: 0.9, gap: 160 },
  calling: { icon: '📣', rate: 1.04, pitch: 1.16, volume: 1, gap: 220 },
  warm: { icon: '🙂', rate: 0.95, pitch: 1.04, volume: 0.9, gap: 220 },
  happy: { icon: '😄', rate: 1.1, pitch: 1.18, volume: 1, gap: 130 },
  angry: { icon: '😠', rate: 1.14, pitch: 0.88, volume: 1, gap: 90 },
  scared: { icon: '😨', rate: 1.28, pitch: 1.3, volume: 1, gap: 60 },
  worried: { icon: '😟', rate: 1.0, pitch: 1.07, volume: 0.85, gap: 240 },
  urgent: { icon: '⏱', rate: 1.22, pitch: 1.12, volume: 1, gap: 70 },
  hurt: { icon: '🤕', rate: 0.88, pitch: 1.14, volume: 0.9, gap: 380 },
  sad: { icon: '😔', rate: 0.8, pitch: 0.86, volume: 0.75, gap: 420 },
  tender: { icon: '🥹', rate: 0.86, pitch: 0.96, volume: 0.8, gap: 340 },
};
export const LINE_MOOD = {
  hail: 'calling', ask: 'warm', greet: 'warm', no: 'angry', ok: 'neutral', thanks: 'happy', meh: 'neutral',
  crash: 'scared', bump: 'angry', rain: 'worried', jam: 'worried', view: 'happy', late: 'urgent',
};
export const STORY_MOOD = { ask: 'warm', mid: 'tender', win: 'happy', lose: 'sad' };

const FEMALE = /swara|kalpana|female|neerja|ananya|aditi|lekha|veena|zira|heera/i;
const MALE = /madhur|hemant|\bmale|prabhat|ravi|david|mark/i;
const GOOD = /natural|neural|online|google|premium|enhanced/i;

/** Best voice for a speaker: the right language, then gender, then the most lifelike. */
export function chooseVoice(voices, who) {
  const lang = (v) => v.lang.replace('_', '-').toLowerCase();
  const pool = [voices.filter((v) => lang(v).startsWith('hi')), voices.filter((v) => lang(v).endsWith('-in')), voices.filter((v) => lang(v).startsWith('en'))].find((l) => l.length) || voices;
  const want = who === 'lady' ? FEMALE : MALE;
  const score = (v) => (want.test(v.name) ? 2 : 0) + (GOOD.test(v.name) ? 3 : 0);
  return [...pool].sort((a, b) => score(b) - score(a))[0];
}

/** Break a line at its punctuation so each phrase can be delivered separately. */
export const phrases = (text) => text.match(/[^।!?,…]+[।!?,…]*/g)?.map((s) => s.trim()).filter(Boolean) || [text];

/** A stable small pitch difference so two passengers don't sound identical. */
export function timbre(name = '') {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 997;
  return 0.9 + (h % 21) / 100;
}
