/**
 * 입금 알림음. 외부 음원 파일 없이 브라우저(WebAudio)로 만든다.
 * 선택한 소리·음량은 포스기 브라우저(localStorage)에 기억한다.
 */
export type AlertSoundId = "classic" | "ding" | "chime" | "bell" | "alarm";
export type AlertVolume = "low" | "mid" | "high";

type Note = { f: number; at: number; dur: number; type?: OscillatorType };

export const ALERT_SOUNDS: { id: AlertSoundId; label: string; notes: Note[] }[] = [
  { id: "classic", label: "기본(삐)", notes: [{ f: 880, at: 0, dur: 0.6 }] },
  {
    id: "ding",
    label: "띵동",
    notes: [
      { f: 880, at: 0, dur: 0.4 },
      { f: 660, at: 0.4, dur: 0.6 },
    ],
  },
  {
    id: "chime",
    label: "차임(올라가는 소리)",
    notes: [
      { f: 523, at: 0, dur: 0.3 },
      { f: 659, at: 0.25, dur: 0.3 },
      { f: 784, at: 0.5, dur: 0.6 },
    ],
  },
  {
    id: "bell",
    label: "벨(따르릉)",
    notes: [0, 0.22, 0.44, 0.9, 1.12, 1.34].map((at) => ({ f: 1200, at, dur: 0.16, type: "triangle" as const })),
  },
  {
    id: "alarm",
    label: "경보(크게 눈에 띔)",
    notes: [0, 0.3, 0.6, 0.9, 1.2, 1.5].map((at, i) => ({ f: i % 2 === 0 ? 880 : 660, at, dur: 0.28, type: "square" as const })),
  },
];

export const ALERT_VOLUMES: { id: AlertVolume; label: string; gain: number }[] = [
  { id: "low", label: "작게", gain: 0.12 },
  { id: "mid", label: "보통", gain: 0.3 },
  { id: "high", label: "크게", gain: 0.6 },
];

export const DEFAULT_SOUND: AlertSoundId = "classic";
export const DEFAULT_VOLUME: AlertVolume = "mid";

const KEY_SOUND = "deposit-alert-sound";
const KEY_VOLUME = "deposit-alert-volume";

export function parseSoundId(v: unknown): AlertSoundId {
  return ALERT_SOUNDS.some((s) => s.id === v) ? (v as AlertSoundId) : DEFAULT_SOUND;
}
export function parseVolume(v: unknown): AlertVolume {
  return ALERT_VOLUMES.some((s) => s.id === v) ? (v as AlertVolume) : DEFAULT_VOLUME;
}

export function loadSoundPrefs(): { sound: AlertSoundId; volume: AlertVolume } {
  try {
    return { sound: parseSoundId(localStorage.getItem(KEY_SOUND)), volume: parseVolume(localStorage.getItem(KEY_VOLUME)) };
  } catch {
    return { sound: DEFAULT_SOUND, volume: DEFAULT_VOLUME };
  }
}
export function saveSoundPrefs(sound: AlertSoundId, volume: AlertVolume) {
  try {
    localStorage.setItem(KEY_SOUND, sound);
    localStorage.setItem(KEY_VOLUME, volume);
  } catch {
    /* 저장이 막혀 있어도 소리는 낼 수 있다 */
  }
}

/** 선택한 소리를 재생한다. */
export function playAlertSound(ctx: AudioContext, sound: AlertSoundId, volume: AlertVolume) {
  const def = ALERT_SOUNDS.find((s) => s.id === sound) ?? ALERT_SOUNDS[0];
  const peak = (ALERT_VOLUMES.find((v) => v.id === volume) ?? ALERT_VOLUMES[1]).gain;
  const t0 = ctx.currentTime;
  for (const n of def.notes) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = n.type ?? "sine";
    o.frequency.value = n.f;
    g.gain.setValueAtTime(0.0001, t0 + n.at);
    g.gain.exponentialRampToValueAtTime(peak, t0 + n.at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + n.at + n.dur);
    o.connect(g).connect(ctx.destination);
    o.start(t0 + n.at);
    o.stop(t0 + n.at + n.dur + 0.05);
  }
}
