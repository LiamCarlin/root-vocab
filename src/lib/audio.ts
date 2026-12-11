import * as Haptics from 'expo-haptics';
import * as Speech from 'expo-speech';
import { requireOptionalNativeModule } from 'expo';
import { Platform, Vibration } from 'react-native';

import { buddy } from './buddy';
import { useStore } from './store';
import { audioLib, clipFor, playClip, primeClip, stopClips } from './voice';

// ── Speaking ──────────────────────────────────────────────────────────────
// Bank words and their beats are recordings (voice.ts). Everything else, and every word on a
// phone where the recording cannot play, is spoken by the phone's own voice.
const RATE = { normal: Platform.OS === 'ios' ? 0.92 : 0.95, slow: Platform.OS === 'ios' ? 0.62 : 0.6 };

export function stopSpeaking() {
  stopClips();
  try {
    Speech.stop();
  } catch {}
}

// The phone's own voice, for everything that has no recording (sentences, the learner's own words).
// Left to itself the phone picks its default voice, which on many iPhones is the old robotic one and
// differs from phone to phone. Root picks the best English voice the phone has, once, and keeps it:
// an enhanced (downloaded) US voice if there is one, preferring the warm female voices closest to the
// recorded one.
const PREFERRED = ['ava', 'samantha', 'allison', 'zoe', 'nicky', 'susan', 'evan', 'tom'];
let voiceId: string | undefined;
let voicePicked = false;
function pickVoice() {
  if (voicePicked) return;
  voicePicked = true;
  // The audio session is set up by the recordings' module; make sure it exists before the first line is spoken.
  audioLib();
  Speech.getAvailableVoicesAsync()
    .then((all) => {
      const en = all.filter((v) => /^en[-_]US/i.test(v.language));
      const pool = en.length ? en : all.filter((v) => /^en/i.test(v.language));
      const score = (v: Speech.Voice) => {
        const id = `${v.identifier} ${v.name}`.toLowerCase();
        let n = 0;
        if (v.quality === Speech.VoiceQuality.Enhanced) n += 100;
        if (id.includes('premium')) n += 50;
        if (id.includes('enhanced')) n += 30;
        const pref = PREFERRED.findIndex((p) => id.includes(p));
        if (pref >= 0) n += 20 - pref;
        // Novelty and whisper voices are never the one.
        if (/eloquence|compact|whisper|bad news|bells|boing|bubbles|cellos|jester|organ|superstar|trinoids|wobble|zarvox|albert|fred|junior|ralph|kathy|bahh/.test(id)) n -= 200;
        return n;
      };
      const best = [...pool].sort((a, b) => score(b) - score(a))[0];
      if (best && score(best) > -100) voiceId = best.identifier;
    })
    .catch(() => {});
}
pickVoice();

function speak(text: string, slow: boolean, onDone?: () => void) {
  try {
    Speech.stop();
    Speech.speak(text, { language: 'en-US', voice: voiceId, rate: slow ? RATE.slow : RATE.normal, pitch: 1, onDone, onStopped: onDone, onError: onDone });
  } catch {
    onDone?.();
  }
}

export function say(text: string, opts: { slow?: boolean; onDone?: () => void } = {}) {
  const slow = opts.slow ?? useStore.getState().slowAudio;
  stopSpeaking();
  const clip = clipFor(text);
  if (clip && playClip(slow ? clip.slow : clip.word, slow ? clip.ms.slow : clip.ms.word, opts.onDone)) {
    primeClip(clip);
    return;
  }
  speak(text, slow, opts.onDone);
}

/** Letters are read as letters ("R F I"), everything else as written. */
export const speakable = (text: string) => (/^[A-Z]{2,5}$/.test(text) ? text.split('').join(' ') : text);

/** Every clip starts and ends with a little silence. */
const CLIP_AIR = 50;

/**
 * Says one beat of a word on its own, as a teacher sounds it out, and hums it. A word with no
 * recording gets the phone's best reading of the respelling. Returns a function that stops the hum.
 */
export function sayBeat(parts: string[], says: string[], i: number, opts: { onDone?: () => void; hum?: boolean } = {}): () => void {
  return beat(parts.join(''), says, i, says[i] ?? parts[i] ?? '', opts);
}

function beat(word: string, says: string[], i: number, fallback: string, opts: { onDone?: () => void; hum?: boolean; slow?: boolean }): () => void {
  stopSpeaking();
  const clip = clipFor(word, says.length);
  if (clip && playClip(clip.beats[i], clip.ms.beats[i], opts.onDone)) {
    return opts.hum === false ? () => {} : hum(Math.max(60, clip.ms.beats[i] - CLIP_AIR));
  }
  const slow = opts.slow ?? useStore.getState().slowAudio;
  const stop = opts.hum === false ? () => {} : hum(beatMs(fallback, slow));
  if (fallback) speak(fallback, slow, opts.onDone);
  else opts.onDone?.();
  return stop;
}

let seq = 0;
/**
 * Says the whole word, then the word again said carefully, calling `onPart` as each beat starts so
 * the matching tile lights up in time with it. The beats are heard inside the real word, the way a
 * person says it, not as separate sounds that each turn into a different word ("act", "knowledge").
 * A tapped tile still says its beat on its own (`sayBeat`). A word with no recording falls back to
 * the phone saying each beat. Returns a cancel function.
 */
export function sayByParts(text: string, says: string[], onPart: (i: number) => void, opts: { slow?: boolean; wholeFirst?: boolean } = {}): () => void {
  const mine = ++seq;
  const alive = () => mine === seq;
  const slow = opts.slow ?? useStore.getState().slowAudio;
  let stopHum: (() => void) | null = null;
  const timers: ReturnType<typeof setTimeout>[] = [];
  const clip = clipFor(text, says.length);
  const careful = (): boolean => {
    if (!clip || !alive()) return false;
    stopHum?.();
    stopHum = humWord(says, true, text);
    const ok = playClip(clip.slow, clip.ms.slow, () => {
      timers.forEach(clearTimeout);
      if (alive()) onPart(-1);
    });
    if (!ok) {
      stopHum?.();
      return false;
    }
    clip.ms.at.forEach((t, i) => timers.push(setTimeout(() => alive() && onPart(i), t)));
    return true;
  };
  const step = (i: number) => {
    if (!alive()) return;
    if (i >= says.length) {
      onPart(-1);
      return;
    }
    onPart(i);
    stopHum = beat(text, says, i, says[i], { slow: opts.slow, onDone: () => setTimeout(() => step(i + 1), 220) });
  };
  const parts = () => {
    if (!careful()) step(0);
  };
  if (opts.wholeFirst === false) parts();
  else {
    stopHum = humWord(says, slow, text);
    say(speakable(text), { slow: opts.slow, onDone: () => timers.push(setTimeout(parts, 320)) });
  }
  return () => {
    timers.forEach(clearTimeout);
    if (alive()) {
      seq++;
      stopHum?.();
      stopSpeaking();
      onPart(-1);
    }
  };
}

/** Says a word while the phone hums its rhythm. */
export function sayHum(text: string, says: string[], opts: { slow?: boolean; onDone?: () => void } = {}): () => void {
  const slow = opts.slow ?? useStore.getState().slowAudio;
  const stop = humWord(says, slow, text);
  say(speakable(text), opts);
  return stop;
}

// ── Haptics ───────────────────────────────────────────────────────────────
const on = () => Platform.OS !== 'web' && useStore.getState().display.haptics;
const safe = (fn: () => Promise<unknown>) => {
  if (on()) fn().catch(() => {});
};

export const buzz = {
  /** A tap landed. */
  tap: () => safe(() => Haptics.selectionAsync()),
  /** Tracing: finger is on the letters. */
  light: () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  /** Tracing: finger left the letters. */
  strong: () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)),
  good: () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  /** Not quite. Root winces too, if it is on screen. */
  nudge: () => {
    buddy.react('wrong');
    safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
  },
};

// Humming: the phone buzzes for as long as a syllable is voiced, so a word can
// be felt as well as heard, the way you feel your own voice when you hum.
// Android gets a true continuous buzz. iOS has no continuous motor through
// this API, so it gets a fast run of soft ticks, which reads as a purr.
export const beatMs = (sayAs: string, slow = false) => Math.round((190 + sayAs.length * 48) * (slow ? 1.55 : 1));

/** Buzz for `ms`. Returns a function that stops it early. */
export function hum(ms: number): () => void {
  if (!on()) return () => {};
  if (Platform.OS === 'android') {
    Vibration.vibrate(ms);
    return () => Vibration.cancel();
  }
  const tick = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft).catch(() => {});
  tick();
  const id = setInterval(tick, 34);
  const end = setTimeout(() => clearInterval(id), ms);
  return () => {
    clearInterval(id);
    clearTimeout(end);
  };
}

/**
 * One hum per beat, with a short breath between beats. Pass the word as `text` and a recorded
 * word is hummed on its real beats rather than on a guess from the respelling.
 */
export function humWord(says: string[], slow = false, text?: string): () => void {
  if (!on()) return () => {};
  const stops: (() => void)[] = [];
  const timers: ReturnType<typeof setTimeout>[] = [];
  const clip = text ? clipFor(text, says.length) : undefined;
  if (clip) {
    // `at` marks the beats inside the careful recording; the quick one keeps the same proportions.
    const k = slow ? 1 : clip.ms.word / clip.ms.slow;
    const ends = [...clip.ms.at.slice(1), clip.ms.slow - CLIP_AIR];
    clip.ms.at.forEach((from, i) => {
      const ms = Math.max(40, Math.round((ends[i] - from) * k) - (slow ? 60 : 40));
      timers.push(setTimeout(() => stops.push(hum(ms)), Math.round(from * k)));
    });
  } else {
    let at = 60;
    for (const sy of says) {
      const ms = Math.round(beatMs(sy, slow) * 0.62);
      timers.push(setTimeout(() => stops.push(hum(ms)), at));
      at += ms + (slow ? 110 : 70);
    }
  }
  return () => {
    timers.forEach(clearTimeout);
    stops.forEach((f) => f());
  };
}

// ── Listening (speech to text) ────────────────────────────────────────────
// Real recognition needs the expo-speech-recognition native module, which is
// in a development build and on the web but not in Expo Go. Where it is
// missing, `micAvailable()` is false and every screen falls back to typing or
// a say-it-then-reveal self check. The mic never blocks progress.
type ESR = {
  isRecognitionAvailable(): boolean;
  getPermissionsAsync(): Promise<{ granted: boolean; canAskAgain?: boolean }>;
  requestPermissionsAsync(): Promise<{ granted: boolean }>;
  start(opts: Record<string, unknown>): void;
  stop(): void;
  abort(): void;
  addListener(name: string, cb: (e: any) => void): { remove(): void };
};

let esr: ESR | null | undefined;
function mod(): ESR | null {
  if (esr !== undefined) return esr;
  // Check for the native side first. The package calls requireNativeModule as it
  // loads, and in dev Metro reports that throw as a fatal error instead of
  // handing it to the catch below, so requiring it in Expo Go crashes the app.
  if (Platform.OS !== 'web' && !requireOptionalNativeModule('ExpoSpeechRecognition')) {
    esr = null;
    return esr;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    esr = require('expo-speech-recognition').ExpoSpeechRecognitionModule as ESR;
  } catch {
    esr = null;
  }
  return esr;
}

// Once the learner has said no to the microphone, screens offer typing instead of a mic button that
// cannot work. It is asked again only after the app restarts (they may have turned it on in Settings).
let micDenied = false;

export function micAvailable(): boolean {
  const m = mod();
  if (!m || micDenied) return false;
  try {
    return m.isRecognitionAvailable();
  } catch {
    return false;
  }
}

/** `asked`: the phone has just shown its permission prompts, so nothing was listened to. Not a miss: try again. */
export type Heard = { ok: true; transcript: string } | { ok: false; reason: 'unavailable' | 'denied' | 'nothing' | 'asked' };

// On iPhone the recognizer takes over the shared audio session. Left to its default it switches to
// "measurement" mode, which makes every word and sound after it noticeably quieter, and it never puts
// the session back. So it is started in the ordinary mode, and Root's own playback mode is set again
// once the recognizer has fully stopped.
const IOS_SESSION = { category: 'playAndRecord', categoryOptions: ['defaultToSpeaker', 'allowBluetooth', 'duckOthers'], mode: 'default' };
function restorePlayback() {
  audioLib()?.setAudioModeAsync?.({ playsInSilentMode: true, interruptionMode: 'duckOthers' }).catch(() => {});
}

let cancelCurrent: (() => void) | null = null;
let releaseCurrent: (() => void) | null = null;
// Bumped by every stop, so a listen that is still waiting on permissions knows it was called off.
let generation = 0;

/** Stops at once and drops whatever has not been heard yet. For leaving a screen, or a brush of the button. */
export function stopListening() {
  generation++;
  cancelCurrent?.();
}

/**
 * The learner has finished speaking (let go of the button, or tapped stop): stop the mic and wait a
 * moment for the recognizer's final answer, which on iPhone often comes only after the mic stops.
 */
export function finishListening() {
  generation++;
  if (releaseCurrent) releaseCurrent();
  else cancelCurrent?.();
}

/**
 * Listens for one phrase. `hints` nudges the recognizer toward work words it would otherwise mishear.
 * `hold`: the learner is holding a button. If the permission prompts had to be shown, they let go to
 * answer them, so nothing is listened to this time and the result is `asked`.
 */
export async function listenOnce(opts: { hints?: string[]; onPartial?: (t: string) => void; maxMs?: number; hold?: boolean } = {}): Promise<Heard> {
  const m = mod();
  if (!m || !micAvailable()) return { ok: false, reason: 'unavailable' };
  const mine = ++generation;
  try {
    const had = await m.getPermissionsAsync().catch(() => ({ granted: false }));
    if (!had.granted) {
      const perm = await m.requestPermissionsAsync();
      if (!perm.granted) {
        micDenied = true;
        return { ok: false, reason: 'denied' };
      }
      if (opts.hold) return { ok: false, reason: 'asked' };
    }
  } catch {
    return { ok: false, reason: 'denied' };
  }
  // Called off (let go, or the screen closed) while the permission check was running.
  if (mine !== generation) return { ok: false, reason: 'nothing' };
  stopSpeaking();
  cancelCurrent?.();
  return new Promise<Heard>((resolve) => {
    let best = '';
    let done = false;
    let grace: ReturnType<typeof setTimeout> | undefined;
    const subs: { remove(): void }[] = [];
    const finish = (r: Heard) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (grace) clearTimeout(grace);
      subs.forEach((s) => s.remove());
      cancelCurrent = null;
      releaseCurrent = null;
      resolve(r);
    };
    const heard = (): Heard => (best ? { ok: true, transcript: best } : { ok: false, reason: 'nothing' });
    subs.push(
      m.addListener('result', (e) => {
        const t: string = e?.results?.[0]?.transcript ?? '';
        if (t) {
          best = t;
          opts.onPartial?.(t);
        }
        if (e?.isFinal) {
          try { m.stop(); } catch {}
          finish(heard());
        }
      }),
      m.addListener('error', () => finish(heard())),
      m.addListener('end', () => finish(heard())),
    );
    // Kept apart from `finish`, which removes its listeners straight away: the session is put back
    // only when the recognizer says it has ended, never while it is still using the mic. Added after
    // the listeners above so `finish` has run first; if a newer listen has started by then, that one
    // puts the session back when it ends instead.
    let ended: { remove(): void } | null = null;
    if (Platform.OS === 'ios') {
      ended = m.addListener('end', () => {
        ended?.remove();
        if (!cancelCurrent) restorePlayback();
      });
    }
    const timer = setTimeout(() => {
      try { m.stop(); } catch {}
      grace = setTimeout(() => finish(heard()), 600);
    }, opts.maxMs ?? 7000);
    cancelCurrent = () => {
      try { m.abort(); } catch {}
      finish(heard());
    };
    releaseCurrent = () => {
      releaseCurrent = null;
      try { m.stop(); } catch {}
      // The final result or `end` normally arrives well inside this; if not, take what was heard so far.
      grace = setTimeout(() => finish(heard()), 1500);
    };
    try {
      m.start({ lang: 'en-US', interimResults: true, continuous: false, maxAlternatives: 1, contextualStrings: opts.hints ?? [], requiresOnDeviceRecognition: false, addsPunctuation: false, iosCategory: IOS_SESSION });
    } catch {
      ended?.remove();
      finish({ ok: false, reason: 'unavailable' });
    }
  });
}
