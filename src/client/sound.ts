import type { GameEvent, PublicState } from "../shared/engine/index.js";
import type { Cheer, Reaction } from "../shared/protocol/index.js";
import { getSettings } from "./settings/store.js";

const DEFAULT_SFX_VOLUME = 0.8;
const DEFAULT_MUSIC_VOLUME = 0.45;
const MUSIC_BAR_MS = 2400;

/** Warm lounge chord progression (Cmaj7 -> Am7 -> Fmaj7 -> G6) in Hz. */
const BGM_CHORDS: readonly (readonly number[])[] = [
  [261.63, 329.63, 392.0, 493.88],
  [220.0, 261.63, 329.63, 392.0],
  [174.61, 220.0, 261.63, 329.63],
  [196.0, 246.94, 293.66, 329.63],
];

let context: AudioContext | undefined;
let musicGain: GainNode | undefined;
let musicTimer: ReturnType<typeof setInterval> | undefined;
let musicStep = 0;
let visibilityWired = false;

function ensureContext(): AudioContext | undefined {
  if (typeof AudioContext === "undefined") return undefined;
  try {
    context ??= new AudioContext();
    if (context.state === "suspended") void context.resume().catch(() => {});
    if (!visibilityWired && typeof document !== "undefined") {
      visibilityWired = true;
      document.addEventListener("visibilitychange", () => syncMusic());
    }
    return context;
  } catch {
    /* Sound is optional on devices without audio output. */
    return undefined;
  }
}

function sfxLevel(): number {
  const volume = getSettings().sfxVolume;
  return typeof volume === "number" ? volume : DEFAULT_SFX_VOLUME;
}

function musicLevel(): number {
  const volume = getSettings().musicVolume;
  return typeof volume === "number" ? volume : DEFAULT_MUSIC_VOLUME;
}

function scheduleMusicBar() {
  const ctx = context;
  const master = musicGain;
  if (!ctx || !master || ctx.state !== "running") return;
  const chord = BGM_CHORDS[musicStep % BGM_CHORDS.length];
  musicStep += 1;
  const now = ctx.currentTime;
  const barSec = MUSIC_BAR_MS / 1000;

  chord.forEach((hz, index) => {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = index === 0 ? "triangle" : "sine";
    osc.frequency.value = index === 0 ? hz * 0.5 : hz;
    filter.type = "lowpass";
    filter.frequency.value = 820;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(index === 0 ? 0.045 : 0.025, now + 0.35);
    gain.gain.setValueAtTime(index === 0 ? 0.04 : 0.022, now + barSec - 0.5);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + barSec);
    osc.connect(filter).connect(gain).connect(master);
    osc.start(now);
    osc.stop(now + barSec + 0.05);
  });

  chord.slice(1).forEach((hz, index) => {
    const start = now + 0.35 + index * 0.55;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = hz * 2;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(0.016, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.7);
    osc.connect(gain).connect(master);
    osc.start(start);
    osc.stop(start + 0.75);
  });
}

/** Starts, stops, or adjusts the background music loop from current settings. */
export function syncMusic() {
  const settings = getSettings();
  const active =
    Boolean(settings.music) &&
    (typeof document === "undefined" || !document.hidden);

  if (!active) {
    if (musicTimer !== undefined) {
      clearInterval(musicTimer);
      musicTimer = undefined;
    }
    if (context && musicGain) {
      const now = context.currentTime;
      musicGain.gain.cancelScheduledValues(now);
      musicGain.gain.setTargetAtTime(0.0001, now, 0.08);
    }
    return;
  }

  const ctx = ensureContext();
  if (!ctx) return;
  if (!musicGain) {
    musicGain = ctx.createGain();
    musicGain.gain.value = musicLevel();
    musicGain.connect(ctx.destination);
  } else {
    const now = ctx.currentTime;
    musicGain.gain.cancelScheduledValues(now);
    musicGain.gain.setTargetAtTime(musicLevel(), now, 0.08);
  }

  if (musicTimer === undefined) {
    scheduleMusicBar();
    musicTimer = setInterval(scheduleMusicBar, MUSIC_BAR_MS);
  }
}

export function unlockSound() {
  const settings = getSettings();
  if (!settings.sound && !settings.music) return;
  const ctx = ensureContext();
  if (ctx && settings.music) syncMusic();
}

function playNotes(
  ctx: AudioContext,
  notes: readonly number[],
  {
    step = 0.09,
    duration = 0.23,
    wave = "sine",
    gainPeak = 0.08,
  }: {
    step?: number;
    duration?: number;
    wave?: OscillatorType;
    gainPeak?: number;
  } = {},
) {
  const scale = sfxLevel();
  if (scale <= 0) return;
  const peak = gainPeak * scale;
  notes.forEach((hz, i) => {
    const start = ctx.currentTime + i * step;
    const end = start + duration;
    const tone = ctx.createOscillator();
    const gain = ctx.createGain();
    tone.type = wave;
    tone.frequency.value = hz;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peak, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    tone.connect(gain).connect(ctx.destination);
    tone.start(start);
    tone.stop(end + 0.015);
  });
}

function playSweep(
  ctx: AudioContext,
  fromHz: number,
  toHz: number,
  duration: number,
  wave: OscillatorType = "sine",
  gainPeak = 0.075,
) {
  const scale = sfxLevel();
  if (scale <= 0) return;
  const start = ctx.currentTime;
  const end = start + duration;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = wave;
  osc.frequency.setValueAtTime(fromHz, start);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, toHz), end);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(gainPeak * scale, start + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(end + 0.015);
}

function playNoise(
  ctx: AudioContext,
  duration: number,
  filterHz: number,
  filterType: BiquadFilterType = "bandpass",
  gainPeak = 0.08,
) {
  const scale = sfxLevel();
  if (scale <= 0) return;
  const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  // Pseudo-random sequence keeps noise deterministic across devices.
  let seed = 12345;
  for (let i = 0; i < length; i += 1) {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    data[i] = seed / 2147483648 - 1;
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.value = filterHz;
  const gain = ctx.createGain();
  const now = ctx.currentTime;
  gain.gain.setValueAtTime(gainPeak * scale, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  source.connect(filter).connect(gain).connect(ctx.destination);
  source.start(now);
}

/** Subtle UI interaction sounds (button click, card open). */
export function soundUi(kind: "click" | "card-open") {
  const ctx = context;
  if (!ctx || !getSettings().sound || document.hidden) return;
  if (kind === "click") playSweep(ctx, 720, 420, 0.028, "sine", 0.032);
  else playSweep(ctx, 360, 620, 0.08, "triangle", 0.038);
}

/** Gentle countdown tick for the final 5 seconds (plays even when tab is hidden). */
export function soundTick(secondsLeft: number) {
  const ctx = context;
  if (!ctx || !getSettings().sound) return;
  const urgent = secondsLeft <= 1;
  playSweep(
    ctx,
    urgent ? 1120 : 880,
    urgent ? 820 : 660,
    0.04,
    "sine",
    urgent ? 0.07 : 0.05,
  );
}

/** Distinct sound effect for each thrown reaction on impact. */
export function soundReaction(kind: Reaction) {
  const ctx = context;
  if (!ctx || !getSettings().sound || document.hidden) return;
  switch (kind) {
    case "ufo":
    case "magnet":
      playSweep(ctx, 180, kind === "ufo" ? 1420 : 810, 0.52, "sine", 0.06);
      return;
    case "rocket":
      playNoise(ctx, 0.49, 960, "bandpass", 0.1);
      playSweep(ctx, 90, 730, 0.49, "triangle", 0.06);
      return;
    case "buffalo":
    case "pit":
      playSweep(ctx, 245, 44, 0.33, "triangle", 0.09);
      playNoise(ctx, 0.23, 490, "lowpass", 0.09);
      return;
    case "bees":
      playSweep(ctx, 310, 415, 0.32, "sawtooth", 0.025);
      return;
    case "bolt":
    case "stink":
    case "bomb":
      playSweep(ctx, 160, 38, 0.36, "sawtooth", 0.09);
      playNoise(ctx, 0.34, 420, "lowpass", 0.11);
      return;
    case "slipper":
    case "chickens":
    case "frog":
    case "egg":
    case "tomato":
      playSweep(ctx, kind === "egg" ? 320 : 280, 120, 0.12, "triangle", 0.06);
      playNoise(ctx, 0.13, 1200, "bandpass", 0.075);
      return;
    case "dance":
    case "ice":
    case "shield":
    case "water":
      playNoise(ctx, 0.24, 1800, "highpass", 0.085);
      playSweep(ctx, 420, 960, 0.14, "sine", 0.05);
      return;
    case "beer":
      playNotes(ctx, [1480, 1975.5], {
        step: 0.04,
        duration: 0.24,
        wave: "sine",
        gainPeak: 0.07,
      });
      return;
    case "kiss":
      playSweep(ctx, 640, 1180, 0.08, "sine", 0.06);
      return;
    case "flowers":
      playNotes(ctx, [784, 987.77, 1174.66, 1567.98], {
        step: 0.05,
        duration: 0.2,
        wave: "sine",
        gainPeak: 0.055,
      });
      return;
    case "brick":
      playSweep(ctx, 130, 52, 0.16, "triangle", 0.095);
      playNoise(ctx, 0.09, 600, "lowpass", 0.07);
      return;
  }
}

/** Crisp wooden pawn hop sound synced to each board step. */
export function soundStep(stepIndex: number, totalSteps: number) {
  const ctx = context;
  if (!ctx || !getSettings().sound || document.hidden) return;
  const scale = sfxLevel();
  if (scale <= 0) return;
  const ratio = totalSteps > 1 ? (stepIndex - 1) / (totalSteps - 1) : 1;
  const startHz = 360 + ratio * 160;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(startHz, now);
  osc.frequency.exponentialRampToValueAtTime(140, now + 0.045);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.055 * scale, now + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
  osc.connect(gain).connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.065);
}

/** Plays a synthesized sound effect for a game event or event type. */
export function soundCue(
  eventOrType: GameEvent | GameEvent["type"],
  nextState?: PublicState,
) {
  const ctx = context;
  if (!ctx || !getSettings().sound || document.hidden) return;
  const type = typeof eventOrType === "string" ? eventOrType : eventOrType.type;
  const event = typeof eventOrType === "string" ? undefined : eventOrType;

  switch (type) {
    case "DiceRolled":
      playNotes(ctx, [210, 290, 175, 340, 240], {
        step: 0.045,
        duration: 0.045,
        wave: "triangle",
        gainPeak: 0.085,
      });
      return;
    case "TaiXiuRolled":
      if (event?.type === "TaiXiuRolled" && event.won) {
        playNotes(ctx, [523.25, 659.25, 783.99, 1046.5], {
          step: 0.065,
          duration: 0.25,
          wave: "triangle",
          gainPeak: 0.09,
        });
      } else {
        playNotes(ctx, [330, 261.63, 196], {
          step: 0.08,
          duration: 0.2,
          wave: "triangle",
          gainPeak: 0.075,
        });
      }
      return;
    case "PropertyBought":
      playNotes(ctx, [523.25, 659.25, 783.99], {
        step: 0.08,
        duration: 0.22,
        gainPeak: 0.08,
      });
      return;
    case "PropertyUpgraded": {
      const level = event?.type === "PropertyUpgraded" ? event.level : 0;
      const isHotel =
        level === 4 ||
        (event?.type === "PropertyUpgraded" &&
          nextState?.properties.find((p) => p.tile === event.tile)?.level ===
            4);
      if (isHotel) {
        playNotes(ctx, [523.25, 659.25, 783.99, 1046.5, 1318.5], {
          step: 0.075,
          duration: 0.34,
          wave: "triangle",
          gainPeak: 0.09,
        });
      } else {
        playNotes(ctx, [392.0, 493.88, 587.33, 783.99], {
          step: 0.075,
          duration: 0.22,
          gainPeak: 0.08,
        });
      }
      return;
    }
    case "BoughtOut":
      playNotes(ctx, [293.66, 440.0, 587.33, 739.99], {
        step: 0.07,
        duration: 0.32,
        wave: "triangle",
        gainPeak: 0.095,
      });
      return;
    case "RentPaid":
      playNotes(ctx, [987.77, 1318.51, 783.99], {
        step: 0.065,
        duration: 0.18,
        gainPeak: 0.07,
      });
      return;
    case "MoneyTransferred":
      playNotes(ctx, [880, 1174.66], {
        step: 0.06,
        duration: 0.16,
        gainPeak: 0.06,
      });
      return;
    case "SalaryPaid":
      playNotes(ctx, [783.99, 987.77, 1174.66], {
        step: 0.07,
        duration: 0.24,
        gainPeak: 0.08,
      });
      return;
    case "ChampionshipChanged":
      playNotes(ctx, [523.25, 783.99, 880, 1046.5, 1318.51], {
        step: 0.08,
        duration: 0.3,
        wave: "triangle",
        gainPeak: 0.085,
      });
      return;
    case "CardDrawn":
    case "CardUsed":
      playNotes(ctx, [659.25, 880], {
        step: 0.055,
        duration: 0.18,
        wave: "triangle",
        gainPeak: 0.065,
      });
      return;
    case "WorldEventChanged":
      playNotes(ctx, [440, 554.37, 659.25], {
        step: 0.09,
        duration: 0.28,
        wave: "triangle",
        gainPeak: 0.07,
      });
      return;
    case "SentToIsland":
      playNotes(ctx, [392, 293.66, 196], {
        step: 0.11,
        duration: 0.24,
        wave: "sawtooth",
        gainPeak: 0.045,
      });
      return;
    case "LeftIsland":
      playSweep(ctx, 260, 620, 0.24, "sine", 0.07);
      return;
    case "PowerCut":
      playSweep(ctx, 280, 75, 0.35, "sawtooth", 0.045);
      return;
    case "ShieldRaised":
      playNotes(ctx, [880, 1318.51], {
        step: 0.07,
        duration: 0.25,
        gainPeak: 0.065,
      });
      return;
    case "ShieldBroken":
      playSweep(ctx, 560, 160, 0.22, "triangle", 0.075);
      return;
    case "PlayerBankrupt":
      playNotes(ctx, [261.63, 233.08, 196.0, 130.81], {
        step: 0.14,
        duration: 0.42,
        wave: "sawtooth",
        gainPeak: 0.055,
      });
      return;
    case "GameOver":
      playNotes(ctx, [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5], {
        step: 0.095,
        duration: 0.35,
        wave: "triangle",
        gainPeak: 0.095,
      });
      return;
    default:
      return;
  }
}

const cheerNotes: Record<Cheer, number[]> = {
  applause: [],
  cheer: [392, 523, 659, 784],
  confetti: [659, 880, 1175],
  spotlight: [330, 494],
  gasp: [440, 587],
  boo: [196, 175],
};

/** Crowd sounds for a viewer's cheer; a bigger crowd plays louder, never longer. */
export function cheerCue(kind: Cheer, intensity = 1) {
  const ctx = context;
  if (!ctx || !getSettings().sound || document.hidden) return;
  const level = Math.min(0.05 + intensity * 0.01, 0.12) * sfxLevel();
  if (level <= 0) return;
  if (kind === "applause" || kind === "boo") {
    const length = Math.floor(ctx.sampleRate * 0.6);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // A steady pseudo-noise keeps the sound the same on every device.
    let seed = 12345;
    for (let i = 0; i < length; i += 1) {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      data[i] = (seed / 4294967296 - 0.5) * (1 - i / length);
    }
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    gain.gain.value = level * (kind === "boo" ? 0.7 : 1);
    source.buffer = buffer;
    source.connect(gain).connect(ctx.destination);
    source.start();
    return;
  }
  cheerNotes[kind].forEach((hz, i) => {
    const start = ctx.currentTime + i * 0.09;
    const end = start + 0.2;
    const tone = ctx.createOscillator();
    const gain = ctx.createGain();
    tone.type = "sine";
    tone.frequency.value = hz;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(level, start + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    tone.connect(gain).connect(ctx.destination);
    tone.start(start);
    tone.stop(end + 0.01);
  });
}

/** Plays a warm Vietnamese pentatonic regional chime when landing on a Vietnam city. */
export function speakGreeting(
  _text: string,
  region: "north" | "central" | "south" = "north",
) {
  const level = sfxLevel();
  if (level <= 0) return;
  const ctx = ensureContext();
  if (ctx?.state !== "running") return;
  // Distinct pentatonic motifs for North, Central, and South Vietnam.
  const notes =
    region === "north"
      ? [523.25, 659.25, 783.99]
      : region === "central"
        ? [440.0, 523.25, 659.25]
        : [392.0, 493.88, 587.33];
  notes.forEach((hz, i) => {
    const start = ctx.currentTime + i * 0.085;
    const end = start + 0.22;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(level * 0.22, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(end + 0.01);
  });
}

/** Crisp two-note chime when it becomes the local player's turn. */
export function playYourTurnChime() {
  const level = sfxLevel();
  if (level <= 0) return;
  const ctx = ensureContext();
  if (!ctx || ctx.state !== "running") return;
  [523.25, 659.25].forEach((hz, i) => {
    const start = ctx.currentTime + i * 0.09;
    const end = start + 0.18;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(level * 0.28, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(end + 0.01);
  });
}

/** Two-tone police siren when a player is arrested and escorted to prison. */
export function playPoliceSiren() {
  const level = sfxLevel();
  if (level <= 0) return;
  const ctx = ensureContext();
  if (!ctx || ctx.state !== "running") return;
  const notes = [680, 940, 680, 940];
  notes.forEach((hz, i) => {
    const start = ctx.currentTime + i * 0.16;
    const end = start + 0.15;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(hz, start);
    osc.frequency.linearRampToValueAtTime(i % 2 === 0 ? 940 : 680, end);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(level * 0.12, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(end + 0.01);
  });
}

/** Metallic "keng" when iron prison bars slam shut. */
export function playPrisonClang() {
  const level = sfxLevel();
  if (level <= 0) return;
  const ctx = ensureContext();
  if (!ctx || ctx.state !== "running") return;
  [390, 615, 980].forEach((hz, i) => {
    const start = ctx.currentTime;
    const end = start + 0.32;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = i === 0 ? "triangle" : "sine";
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(level * (0.22 / (i + 1)), start);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(end + 0.01);
  });
}

/** Bright celebratory fanfare when released from prison. */
export function playFreedomFanfare() {
  const level = sfxLevel();
  if (level <= 0) return;
  const ctx = ensureContext();
  if (!ctx || ctx.state !== "running") return;
  [523.25, 659.25, 783.99, 1046.5].forEach((hz, i) => {
    const start = ctx.currentTime + i * 0.08;
    const end = start + 0.28;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(level * 0.25, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(end + 0.01);
  });
}
