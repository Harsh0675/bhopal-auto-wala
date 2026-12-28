// Tilt steering: hold the phone like a wheel. Throttle and brake stay on the buttons.
import { clamp } from './util.js';

const DEAD = 3; // degrees of wobble that are ignored
const FULL = 28; // degrees of tilt for full lock

/** How far the phone is rolled, in degrees, with the right side down as positive. */
export function roll(beta, gamma, screenAngle) {
  const b = (beta * Math.PI) / 180;
  const g = (gamma * Math.PI) / 180;
  const a = (screenAngle * Math.PI) / 180;
  // gravity along the screen's own left-right axis, so portrait and landscape both work
  const x = Math.cos(b) * Math.sin(g) * Math.cos(a) + Math.sin(b) * Math.sin(a);
  return (Math.asin(clamp(x, -1, 1)) * 180) / Math.PI;
}

export function createTilt({ toast, changed }) {
  let on = false;
  let centre = null; // the angle the player was holding when they switched on
  let value = 0; // -1..1, left is positive to match the steering keys
  let heard = false;
  let timer = 0;

  function read(e) {
    if (e.beta === null || e.gamma === null) return;
    heard = true;
    const r = roll(e.beta, e.gamma, screen.orientation?.angle ?? window.orientation ?? 0);
    if (centre === null) centre = r;
    const d = r - centre;
    value = -Math.sign(d) * clamp((Math.abs(d) - DEAD) / (FULL - DEAD), 0, 1);
  }
  const recentre = () => {
    centre = null;
    value = 0;
  };

  function disable() {
    on = false;
    clearTimeout(timer);
    window.removeEventListener('deviceorientation', read);
    value = 0;
    changed(false);
  }

  /** Must be called from a tap: iPhones only ask for the motion sensor then. */
  async function enable() {
    if (on) return true;
    const D = window.DeviceOrientationEvent;
    try {
      if (!D || (D.requestPermission && (await D.requestPermission()) !== 'granted')) {
        toast(D ? 'Motion access was not allowed, so the arrows stay.' : 'No tilt sensor here, so the arrows stay.');
        return false;
      }
    } catch {
      toast('Tap the phone button again to allow tilt steering.');
      return false;
    }
    on = true;
    heard = false;
    recentre();
    window.addEventListener('deviceorientation', read);
    changed(true);
    toast('Tilt steering on. Hold the phone like a wheel; ⟲ sets straight ahead.');
    timer = setTimeout(() => {
      if (!heard) {
        disable();
        toast('No tilt readings from this device, so the arrows stay.');
      }
    }, 2000);
    return true;
  }

  screen.orientation?.addEventListener('change', recentre);
  window.addEventListener('orientationchange', recentre);

  return {
    enable,
    disable,
    recentre,
    get on() {
      return on;
    },
    get value() {
      return value;
    },
  };
}
