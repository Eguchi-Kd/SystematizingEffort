// 記録した時の音と振動。外部の音源は使わず、Web Audio で短い音を作る。
// 何を記録したか(やった/記録なし、clear/not_clear)で音を変えない。だから記録の内容は受け取らない

export interface Tone {
  /** 周波数(Hz) */
  freq: number;
  /** 長さ(ミリ秒) */
  ms: number;
}

/** 上がっていく短い2音 */
export const RECORDED_TONES: readonly Tone[] = [
  { freq: 523, ms: 60 },
  { freq: 784, ms: 60 },
];
export const RECORDED_VIBRATION = 8;
const VOLUME = 0.08;

export interface FeedbackSettings {
  sound?: boolean;
  haptics?: boolean;
}

export interface FeedbackDeps {
  playTones: (tones: readonly Tone[]) => void;
  vibrate: (pattern: number) => void;
}

let audio: AudioContext | undefined;

function playTonesWithWebAudio(tones: readonly Tone[]): void {
  const Ctx = globalThis.AudioContext;
  if (!Ctx) return;
  audio ??= new Ctx();
  // ブラウザは操作の後でないと音を出さない。記録はボタンを押した時なので resume できる
  void audio.resume();
  let at = audio.currentTime;
  for (const tone of tones) {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = "sine";
    osc.frequency.value = tone.freq;
    gain.gain.setValueAtTime(VOLUME, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + tone.ms / 1000);
    osc.connect(gain).connect(audio.destination);
    osc.start(at);
    osc.stop(at + tone.ms / 1000);
    at += tone.ms / 1000;
  }
}

const browserDeps: FeedbackDeps = {
  playTones: playTonesWithWebAudio,
  // iOS Safari には navigator.vibrate がない。なければ何もしない
  vibrate: (pattern) => void globalThis.navigator?.vibrate?.(pattern),
};

/** 何かを記録した瞬間に呼ぶ。既定は音も振動もオン */
export function emitRecorded(settings: FeedbackSettings | undefined, deps: FeedbackDeps = browserDeps): void {
  if (settings?.sound !== false) {
    try {
      deps.playTones(RECORDED_TONES);
    } catch {
      // 音が出せなくても記録は終わっている
    }
  }
  if (settings?.haptics !== false) {
    try {
      deps.vibrate(RECORDED_VIBRATION);
    } catch {
      // 同上
    }
  }
}
