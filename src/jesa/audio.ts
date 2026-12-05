// 효과음 — 기존 '전 몰래 먹기'의 Web Audio 합성 방식을 그대로 이어 쓴다 (외부 음원 없음).
// 배경: 지글지글 기름 소리 + 톡톡 튀는 소리. 모바일 자동재생 제한 때문에 첫 터치 뒤에만 소리가 난다.

import { AUDIO, type FoodSpec } from './config';

export type JesaSound =
  | 'tick'
  | 'start'
  | 'clock'
  | 'flip'
  | FoodSpec['sound']
  | 'hot'
  | 'swallow'
  | 'telegraph'
  | 'watch'
  | 'warn'
  | 'focusStart'
  | 'focusEnd'
  | 'refill'
  | 'step'
  | 'hide'
  | 'busted'
  | 'timeUp'
  | 'newBest'
  | 'surprise'
  | 'happy';

class JesaAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private ambient!: GainNode;
  private noiseBuffer!: AudioBuffer;
  private enabled = true;
  private playing = false;
  private sizzleOn = true;
  private crackleTimer: number | null = null;

  unlock() {
    if (!this.enabled) return;
    try {
      if (!this.ctx) this.init();
      if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
    } catch {
      /* Web Audio 미지원: 소리 없이 진행 */
    }
  }

  private init() {
    const AC: typeof AudioContext | undefined =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = AUDIO.MASTER;
    this.master.connect(ctx.destination);
    this.ambient = ctx.createGain();
    this.ambient.gain.value = 0;
    this.ambient.connect(this.master);

    const len = ctx.sampleRate * 2;
    this.noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3200;
    const sizzle = ctx.createGain();
    sizzle.gain.value = AUDIO.SIZZLE;
    src.connect(hp).connect(sizzle).connect(this.ambient);
    src.start();

    const crackle = () => {
      this.crackleTimer = window.setTimeout(crackle, 110 + Math.random() * 380);
      if (!this.ctx || !this.enabled || !this.playing || !this.sizzleOn || this.ctx.state !== 'running') return;
      if (Math.random() < 0.6) this.noise(0.03, 4000 + Math.random() * 3000, AUDIO.BUBBLE * 2, 0, this.ambient);
      else this.tone(320 + Math.random() * 200, 0.05, 'sine', AUDIO.BUBBLE, 0, 520 + Math.random() * 200, this.ambient);
    };
    if (this.crackleTimer == null) crackle();
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(on ? AUDIO.MASTER : 0, t, 0.05);
    if (on && this.ctx.state === 'suspended') void this.ctx.resume();
  }

  /** 게임 중일 때만 배경 지글지글 */
  setPlaying(on: boolean) {
    this.playing = on;
    this.applyAmbient();
  }
  /** 엄마가 불판 앞에 있을 때만 지글지글이 크게 */
  setSizzle(on: boolean) {
    if (this.sizzleOn === on) return;
    this.sizzleOn = on;
    this.applyAmbient();
  }
  private applyAmbient() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.ambient.gain.cancelScheduledValues(t);
    this.ambient.gain.setTargetAtTime(this.playing ? (this.sizzleOn ? 1 : 0.35) : 0, t, 0.15);
  }

  setHidden(hidden: boolean) {
    if (!this.ctx) return;
    if (hidden) void this.ctx.suspend();
    else if (this.enabled) void this.ctx.resume();
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, delay = 0, slideTo?: number, out?: AudioNode) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out ?? this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noise(dur: number, freq: number, vol: number, delay = 0, out?: AudioNode, type: BiquadFilterType = 'bandpass') {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(out ?? this.master);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  private tickTock = false;

  play(name: JesaSound) {
    if (!this.ctx || !this.enabled || this.ctx.state !== 'running') return;
    switch (name) {
      case 'tick':
        this.tone(660, 0.08, 'square', 0.04);
        break;
      case 'start':
        this.tone(880, 0.18, 'square', 0.045);
        break;
      case 'clock':
        this.tickTock = !this.tickTock;
        this.noise(0.025, this.tickTock ? 5200 : 3800, 0.12);
        this.tone(this.tickTock ? 2100 : 1700, 0.02, 'square', 0.025);
        break;
      case 'flip':
        // 뒤집개로 전 뒤집기: 탁 + 치익
        this.tone(1300, 0.03, 'square', 0.02);
        this.noise(0.25, 5200, 0.05, 0.03, undefined, 'highpass');
        break;
      // ── 음식별 먹는 소리 ──
      case 'crunch':
        for (let i = 0; i < 3; i++) this.noise(0.045, 2600 + Math.random() * 1600, 0.12 * (1 - i * 0.25), i * 0.06);
        break;
      case 'slurp': {
        // 후루룩: 낮은 잡음을 위로 쓸어올림
        const ctx = this.ctx;
        const t = ctx.currentTime;
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const f = ctx.createBiquadFilter();
        f.type = 'bandpass';
        f.Q.value = 6;
        f.frequency.setValueAtTime(400, t);
        f.frequency.exponentialRampToValueAtTime(1800, t + 0.35);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.22, t + 0.05);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
        src.connect(f).connect(g).connect(this.master);
        src.start(t, Math.random());
        src.stop(t + 0.45);
        break;
      }
      case 'chew':
        this.tone(320, 0.07, 'square', 0.05, 0, 200);
        this.tone(380, 0.07, 'square', 0.035, 0.12, 240);
        break;
      case 'mochi':
        // 쫀득: 낮고 둥근 소리 두 번
        this.tone(180, 0.12, 'sine', 0.12, 0, 120);
        this.tone(200, 0.12, 'sine', 0.1, 0.14, 130);
        break;
      case 'crisp':
        // 사각: 높고 짧은 잡음
        this.noise(0.05, 6000, 0.1);
        this.noise(0.04, 5200, 0.07, 0.07);
        break;
      case 'crumble':
        this.noise(0.03, 3400, 0.08);
        this.tone(700, 0.04, 'triangle', 0.03, 0.03, 500);
        break;
      case 'hot':
        // 앗뜨: 위로 튀는 짧은 음
        this.tone(700, 0.08, 'square', 0.035, 0, 1300);
        break;
      case 'swallow':
        this.tone(260, 0.12, 'triangle', 0.05, 0, 140);
        break;
      case 'telegraph':
        // 뒤집개를 '딱' 내려놓는 소리 (감시 예고)
        this.tone(1568, 0.04, 'square', 0.025);
        this.noise(0.05, 900, 0.08);
        break;
      case 'watch':
        // 감시 시작: 낮은 두 음
        this.tone(392, 0.12, 'triangle', 0.06);
        this.tone(523, 0.16, 'triangle', 0.06, 0.12);
        break;
      case 'warn':
        // 의심도 상승 경고
        [988, 784, 988].forEach((f, i) => this.tone(f, 0.08, 'square', 0.04, i * 0.1));
        break;
      case 'focusStart':
        // 집중 감시: 사이렌처럼
        [660, 880, 660, 880].forEach((f, i) => this.tone(f, 0.14, 'sawtooth', 0.04, i * 0.15));
        this.noise(0.1, 1800, 0.1);
        break;
      case 'focusEnd':
        [784, 988, 1318].forEach((f, i) => this.tone(f, 0.12, 'square', 0.04, i * 0.07));
        break;
      case 'refill':
        this.tone(1320, 0.06, 'triangle', 0.035, 0.05);
        this.tone(1760, 0.08, 'triangle', 0.03, 0.11);
        break;
      case 'step':
        this.noise(0.05, 260, 0.08);
        break;
      case 'hide':
        [660, 520, 440].forEach((f, i) => this.tone(f, 0.14, 'triangle', 0.05, i * 0.1));
        break;
      case 'busted':
        this.tone(520, 0.12, 'square', 0.08, 0, 1100);
        this.noise(0.08, 1800, 0.12, 0.02);
        [392, 349.23, 293.66, 220].forEach((f, i) => this.tone(f, 0.28, 'square', 0.05, 0.25 + i * 0.16));
        break;
      case 'timeUp':
        // 징 + 상승음
        this.tone(110, 1.2, 'sine', 0.14, 0, 98);
        this.tone(220, 0.9, 'triangle', 0.05);
        [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.06, 0.2 + i * 0.1));
        break;
      case 'surprise':
        // 히든 엔딩: 깜짝 놀람 (짧게 치솟는 두 음)
        this.tone(880, 0.09, 'square', 0.07, 0, 1760);
        this.tone(1175, 0.14, 'square', 0.06, 0.1);
        break;
      case 'happy':
        // 긴장이 풀리는 따뜻한 화음
        [523.25, 659.25, 784, 1046.5].forEach((f, i) => this.tone(f, 0.35, 'triangle', 0.06, i * 0.12));
        break;
      case 'newBest':
        [523.25, 587.33, 659.25, 784, 880, 1046.5].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.08, i * 0.09));
        break;
    }
  }
}

export const jesaAudio = new JesaAudio();
