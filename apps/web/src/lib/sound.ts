/** Table sounds, synthesised so there is nothing to download. */
const MUTE_KEY = "mus:muted";

let context: AudioContext | null = null;
let muted = localStorage.getItem(MUTE_KEY) === "1";

export function isMuted(): boolean {
  return muted;
}

export function setMuted(next: boolean): void {
  muted = next;
  localStorage.setItem(MUTE_KEY, next ? "1" : "0");
}

/** iOS only lets audio start inside a tap. */
export function unlockSound(): void {
  context ??= new AudioContext();
  if (context.state !== "running") void context.resume().catch(() => undefined);
}

function ready(): AudioContext | null {
  return muted || context?.state !== "running" ? null : context;
}

function tone(frequency: number, at: number, length: number, volume: number): void {
  const audio = ready();
  if (!audio) return;
  const start = audio.currentTime + at;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.type = "triangle";
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start(start);
  oscillator.stop(start + length);
}

function flick(at: number): void {
  const audio = ready();
  if (!audio) return;
  const length = 0.05;
  const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * length), audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
  const source = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  const gain = audio.createGain();
  source.buffer = buffer;
  filter.type = "bandpass";
  filter.frequency.value = 2600;
  gain.gain.value = 0.22;
  source.connect(filter).connect(gain).connect(audio.destination);
  source.start(audio.currentTime + at);
}

export const sound = {
  deal: (cards: number) => {
    for (let i = 0; i < cards; i++) flick(i * 0.06);
  },
  turn: () => {
    tone(660, 0, 0.16, 0.07);
    tone(880, 0.09, 0.22, 0.07);
  },
  stone: () => {
    tone(1500, 0, 0.05, 0.08);
    tone(2100, 0.035, 0.06, 0.06);
  },
  ordago: () => {
    tone(110, 0, 0.7, 0.24);
    tone(165, 0.08, 0.7, 0.16);
  },
  win: () => {
    [523, 659, 784, 1047].forEach((note, i) => tone(note, i * 0.1, 0.35, 0.09));
  },
};
