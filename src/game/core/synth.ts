import Phaser from 'phaser';

// ============================================================================
// ПРОЦЕДУРНЫЕ ЗВУКИ
// Короткие эффекты синтезируются в браузере через Web Audio API, без файлов:
// это даёт вариацию от выстрела к выстрелу и не тянет за собой лицензии.
//
// Сигнал идёт в отдельную шину, которая подключена к destination менеджера
// звука Phaser. Значит, общая громкость, «выключить звук» и ползунок эффектов
// действуют и на синтез.
// ============================================================================

export type SynthKey =
  | 'shot'
  | 'kill'
  | 'pickup'
  | 'flash'
  | 'dash'
  | 'buy'
  | 'achievement'
  | 'boonOffer'
  | 'bossDeath'
  | 'bossIntro'
  | 'floor'
  | 'noMana';

/** Больше голосов одновременно не запускаем: защита от спама выстрелами. */
const MAX_VOICES = 12;

let bus: GainNode | null = null;
let busContext: AudioContext | null = null;
let busGain = 0.3;
let noiseBuffer: AudioBuffer | null = null;
let voices = 0;

/** Громкость шины синтеза. Вызывается из audio.ts при смене настроек. */
export function setSynthGain(value: number): void {
  busGain = Phaser.Math.Clamp(value, 0, 1);
  if (bus) bus.gain.value = busGain;
}

interface ToneOptions {
  type?: OscillatorType;
  /** Начальная частота, Гц. */
  from: number;
  /** Конечная частота, Гц. Если не задана — тон ровный. */
  to?: number;
  dur: number;
  gain: number;
  attack?: number;
  delay?: number;
}

interface NoiseOptions {
  filter: BiquadFilterType;
  from: number;
  to?: number;
  q?: number;
  dur: number;
  gain: number;
  delay?: number;
}

function getManager(scene: Phaser.Scene): Phaser.Sound.WebAudioSoundManager | null {
  const manager = scene.sound as Phaser.Sound.WebAudioSoundManager;
  // У NoAudioSoundManager нет ни context, ни destination — тогда просто молчим.
  if (!manager || !manager.context || !manager.destination) return null;
  return manager;
}

function ensureBus(manager: Phaser.Sound.WebAudioSoundManager): GainNode {
  if (!bus || busContext !== manager.context) {
    bus?.disconnect();
    bus = manager.context.createGain();
    bus.gain.value = busGain;
    bus.connect(manager.destination);
    busContext = manager.context;
    noiseBuffer = null;
  }
  return bus;
}

/** Белый шум на секунду создаётся один раз и переиспользуется всеми звуками. */
function getNoise(context: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === context.sampleRate) return noiseBuffer;

  const buffer = context.createBuffer(1, Math.floor(context.sampleRate), context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

  noiseBuffer = buffer;
  return buffer;
}

function tone(context: AudioContext, out: AudioNode, options: ToneOptions): void {
  const start = context.currentTime + (options.delay ?? 0);
  const attack = options.attack ?? 0.005;
  const peak = Math.max(0.0002, options.gain);

  const osc = context.createOscillator();
  const env = context.createGain();

  osc.type = options.type ?? 'sine';
  osc.frequency.setValueAtTime(options.from, start);
  if (options.to !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, options.to), start + options.dur);
  }

  env.gain.setValueAtTime(0.0001, start);
  env.gain.linearRampToValueAtTime(peak, start + attack);
  env.gain.exponentialRampToValueAtTime(0.0001, start + options.dur);

  osc.connect(env).connect(out);
  osc.start(start);
  osc.stop(start + options.dur + 0.02);
  osc.onended = () => {
    osc.disconnect();
    env.disconnect();
  };
}

function noise(context: AudioContext, out: AudioNode, options: NoiseOptions): void {
  const start = context.currentTime + (options.delay ?? 0);

  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const env = context.createGain();

  source.buffer = getNoise(context);
  filter.type = options.filter;
  filter.frequency.setValueAtTime(options.from, start);
  if (options.to !== undefined) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, options.to), start + options.dur);
  }
  filter.Q.value = options.q ?? 1;

  env.gain.setValueAtTime(0.0001, start);
  env.gain.linearRampToValueAtTime(Math.max(0.0002, options.gain), start + 0.008);
  env.gain.exponentialRampToValueAtTime(0.0001, start + options.dur);

  source.connect(filter).connect(env).connect(out);
  source.start(start);
  source.stop(start + options.dur + 0.02);
  source.onended = () => {
    source.disconnect();
    filter.disconnect();
    env.disconnect();
  };
}

/**
 * Каждый звук возвращает свою длительность в секундах — по ней освобождается
 * голос. Громкости подобраны так, чтобы синтез не перекрывал сэмплы.
 */
const SOUNDS: Record<SynthKey, (context: AudioContext, out: AudioNode) => number> = {
  shot: (context, out) => {
    // Небольшой разброс высоты: одинаковый выстрел 5 раз в секунду быстро приедается.
    const pitch = 1 + (Math.random() * 2 - 1) * 0.04;
    tone(context, out, { type: 'sawtooth', from: 900 * pitch, to: 300 * pitch, dur: 0.12, gain: 0.22 });
    tone(context, out, { type: 'sine', from: 300 * pitch, to: 150, dur: 0.09, gain: 0.1, delay: 0.01 });
    return 0.15;
  },

  kill: (context, out) => {
    noise(context, out, { filter: 'lowpass', from: 900, to: 200, dur: 0.16, gain: 0.1 });
    tone(context, out, { type: 'sine', from: 150, to: 70, dur: 0.12, gain: 0.09 });
    return 0.18;
  },

  pickup: (context, out) => {
    const pitch = 1 + (Math.random() * 2 - 1) * 0.05;
    tone(context, out, { type: 'sine', from: 880 * pitch, to: 1320 * pitch, dur: 0.07, gain: 0.14 });
    return 0.1;
  },

  flash: (context, out) => {
    noise(context, out, { filter: 'highpass', from: 400, to: 2600, dur: 0.5, gain: 0.16, q: 0.7 });
    tone(context, out, { type: 'sine', from: 120, to: 45, dur: 0.45, gain: 0.26 });
    return 0.55;
  },

  dash: (context, out) => {
    noise(context, out, { filter: 'bandpass', from: 900, to: 1900, q: 0.8, dur: 0.12, gain: 0.1 });
    tone(context, out, { type: 'sine', from: 240, to: 120, dur: 0.1, gain: 0.08 });
    return 0.14;
  },

  buy: (context, out) => {
    tone(context, out, { type: 'triangle', from: 660, to: 660, dur: 0.09, gain: 0.16 });
    tone(context, out, { type: 'triangle', from: 990, to: 990, dur: 0.14, gain: 0.14, delay: 0.08 });
    return 0.25;
  },

  achievement: (context, out) => {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((frequency, index) => {
      tone(context, out, {
        type: 'triangle',
        from: frequency,
        to: frequency,
        dur: 0.18,
        gain: 0.13,
        delay: index * 0.09,
      });
    });
    return notes.length * 0.09 + 0.2;
  },

  boonOffer: (context, out) => {
    // Карточки даров появляются, игра замирает — мягкий подъём без удара.
    tone(context, out, { type: 'sine', from: 392, to: 523.25, dur: 0.8, gain: 0.14, attack: 0.12 });
    tone(context, out, {
      type: 'sine',
      from: 587.33,
      to: 783.99,
      dur: 0.8,
      gain: 0.1,
      attack: 0.18,
      delay: 0.05,
    });
    noise(context, out, { filter: 'bandpass', from: 1200, to: 3000, q: 0.8, dur: 0.6, gain: 0.04 });
    return 0.9;
  },

  bossDeath: (context, out) => {    noise(context, out, { filter: 'lowpass', from: 1800, to: 180, dur: 0.9, gain: 0.2 });
    tone(context, out, { type: 'sawtooth', from: 180, to: 40, dur: 0.9, gain: 0.18 });
    return 0.95;
  },

  bossIntro: (context, out) => {
    // Низкий гул под рёвом: появляется медленно и не спорит с сэмплом.
    tone(context, out, { type: 'sine', from: 55, to: 38, dur: 2.2, gain: 0.34, attack: 0.35 });
    noise(context, out, { filter: 'lowpass', from: 300, to: 90, dur: 2, gain: 0.09 });
    return 2.3;
  },

  floor: (context, out) => {
    tone(context, out, { type: 'sine', from: 196, to: 147, dur: 0.6, gain: 0.16 });
    tone(context, out, { type: 'sine', from: 392, to: 294, dur: 0.5, gain: 0.07, delay: 0.02 });
    return 0.65;
  },

  noMana: (context, out) => {
    tone(context, out, { type: 'square', from: 110, to: 90, dur: 0.05, gain: 0.05 });
    return 0.07;
  },
};

/**
 * Играет синтезированный звук. Если Web Audio недоступен, звук выключен или
 * закончился лимит голосов, вызов молча игнорируется.
 */
export function playSynth(scene: Phaser.Scene, key: SynthKey, delay = 0): void {
  if (busGain <= 0.001) return;

  if (delay > 0) {
    window.setTimeout(() => playSynth(scene, key), delay * 1000);
    return;
  }

  const manager = getManager(scene);
  if (!manager) return;
  if (voices >= MAX_VOICES) return;

  voices++;
  const duration = SOUNDS[key](manager.context, ensureBus(manager));
  window.setTimeout(() => {
    voices = Math.max(0, voices - 1);
  }, duration * 1000 + 80);
}
