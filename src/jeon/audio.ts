// 효과음을 Web Audio로 직접 합성한다 (외부 음원 없음).
// 배경음악 없이, 지글지글 기름 소리 + 째깍째깍 초시계 + 상황별 효과음으로 긴장감을 만든다.
// 모바일 자동재생 제한 때문에 '게임 시작' 버튼을 누른 뒤에만 소리가 난다. 볼륨은 constants.ts의 AUDIO.

import { AUDIO } from './constants';

export type JeonSound =
  | 'tick' // 카운트다운
  | 'start'
  | 'clock' // 초시계 째깍
  | 'heartbeat' // 집중 감시 중 심장 박동
  | 'nibble' // 조용한 전 먹기 (오물)
  | 'chew' // 작은 소리 나는 전 (쩝)
  | 'crunch' // 바삭한 전 (바삭)
  | 'swallow'
  | 'focus' // 뒤집개 멈춤
  | 'refill' // 전 더 얹기 (뿅)
  | 'success' // 집중 감시 회피
  | 'whistle' // 휘파람 시치미
  | 'caught' // 적발: 깜짝
  | 'step' // 오빠 발걸음
  | 'tattle' // 오빠 고자질
  | 'momLine' // 엄마 혼잣말 "흠"
  | 'hide' // 의심도 게이지 숨김
  | 'end'
  | 'gameover'
  | 'newBest'
  | 'warn' // 짧은 경고음 (엄마가 본다 / 의심해)
  | 'doorbell' // 딩동 (손님)
  | 'fever'
  | 'combo'
  | 'blow' // 호호
  | 'bribe' // 오빠에게 전 건네기
  | 'empty' // 접시가 텅
  | 'mission';

const V = AUDIO.VOLUME;

class JeonAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private ambient!: GainNode;
  private noiseBuffer!: AudioBuffer;
  private enabled = true;
  private playing = false;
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

    // 지글지글: 높은 대역 잡음을 잔잔하게 (게임 중에만 들림)
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3200;
    const sizzle = ctx.createGain();
    sizzle.gain.value = V.sizzle;
    src.connect(hp).connect(sizzle).connect(this.ambient);
    src.start();

    // 기름 튀는 톡톡 + 보글보글
    const crackle = () => {
      this.crackleTimer = window.setTimeout(crackle, 110 + Math.random() * 380);
      if (!this.ctx || !this.enabled || !this.playing || this.ctx.state !== 'running') return;
      if (Math.random() < 0.6) this.noise(0.03, 4000 + Math.random() * 3000, V.bubble * 2, 0, this.ambient);
      else this.tone(320 + Math.random() * 200, 0.05, 'sine', V.bubble, 0, 520 + Math.random() * 200, this.ambient);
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

  /** 게임 중일 때만 배경 지글지글 소리를 켠다 (일시정지·종료 시 끔) */
  setPlaying(on: boolean) {
    this.playing = on;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.ambient.gain.cancelScheduledValues(t);
    this.ambient.gain.setTargetAtTime(on ? 1 : 0, t, 0.15);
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

  private noise(dur: number, freq: number, vol: number, delay = 0, out?: AudioNode) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(out ?? this.master);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  private tickTock = false;

  /** level: 콤보처럼 단계가 있는 소리의 단계 (높을수록 높고 화려하게) */
  play(name: JeonSound, level = 1) {
    if (!this.ctx || !this.enabled || this.ctx.state !== 'running') return;
    switch (name) {
      case 'tick':
        this.tone(660, 0.08, 'square', 0.04);
        break;
      case 'start':
        this.tone(880, 0.18, 'square', 0.045);
        break;
      case 'clock':
        // 째깍째깍: 높은 '째' · 조금 낮은 '깍'을 번갈아
        this.tickTock = !this.tickTock;
        this.noise(0.025, this.tickTock ? 5200 : 3800, V.tick * 2.4);
        this.tone(this.tickTock ? 2100 : 1700, 0.02, 'square', V.tick * 0.5);
        break;
      case 'heartbeat':
        this.tone(62, 0.13, 'sine', V.heartbeat, 0, 44);
        this.tone(58, 0.16, 'sine', V.heartbeat * 0.7, 0.2, 40);
        break;
      case 'nibble':
        this.tone(500, 0.05, 'triangle', V.nibble * 0.6, 0, 380);
        break;
      case 'chew':
        this.tone(320, 0.07, 'square', V.nibble, 0, 200);
        this.tone(380, 0.07, 'square', V.nibble * 0.7, 0.12, 240);
        break;
      case 'crunch':
        // 바삭: 짧은 잡음 두세 번
        for (let i = 0; i < 3; i++) this.noise(0.045, 2600 + Math.random() * 1600, V.crunch * (1 - i * 0.25), i * 0.06);
        break;
      case 'swallow':
        this.tone(260, 0.12, 'triangle', V.swallow, 0, 140);
        break;
      case 'focus':
        // 뒤집개를 '딱' 내려놓는 소리
        this.tone(1568, 0.04, 'square', 0.025);
        this.noise(0.05, 900, 0.08);
        break;
      case 'refill':
        this.tone(1320, 0.06, 'triangle', 0.035, 0.05);
        this.tone(1760, 0.08, 'triangle', 0.03, 0.11);
        break;
      case 'success':
        [784, 988, 1318].forEach((f, i) => this.tone(f, 0.12, 'square', V.success, i * 0.07));
        break;
      case 'whistle': {
        // 휘이~ 휘: 사인파를 올렸다 내림
        const ctx = this.ctx;
        const t = ctx.currentTime + 0.15;
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(1200, t);
        o.frequency.linearRampToValueAtTime(1650, t + 0.22);
        o.frequency.linearRampToValueAtTime(1350, t + 0.5);
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(V.whistle, t + 0.05);
        g.gain.linearRampToValueAtTime(0, t + 0.55);
        o.connect(g).connect(this.master);
        o.start(t);
        o.stop(t + 0.6);
        break;
      }
      case 'caught':
        // 깜짝: 위로 튀는 음 + 짧은 잡음
        this.tone(520, 0.12, 'square', V.caught, 0, 1100);
        this.noise(0.08, 1800, 0.12, 0.02);
        this.tone(330, 0.22, 'triangle', V.caught * 0.8, 0.14, 220);
        break;
      case 'step':
        this.noise(0.05, 260, V.step);
        break;
      case 'tattle':
        // 얄미운 "얼레리 꼴레리" 느낌의 두 음 반복
        [880, 740, 880, 740].forEach((f, i) => this.tone(f, 0.1, 'square', V.tattle, i * 0.12));
        break;
      case 'momLine':
        this.tone(200, 0.3, 'triangle', 0.06, 0, 260);
        break;
      case 'hide':
        [660, 520, 440].forEach((f, i) => this.tone(f, 0.14, 'triangle', 0.05, i * 0.1));
        break;
      case 'end':
        [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.07, i * 0.1));
        break;
      case 'gameover':
        [392, 349.23, 293.66, 220].forEach((f, i) => this.tone(f, 0.28, 'square', 0.05, i * 0.16));
        break;
      case 'warn':
        this.tone(1175, 0.07, 'square', 0.04);
        this.tone(1175, 0.07, 'square', 0.04, 0.12);
        break;
      case 'doorbell':
        // 딩~ 동~
        this.tone(1318.5, 0.45, 'sine', 0.09);
        this.tone(1046.5, 0.6, 'sine', 0.09, 0.42);
        break;
      case 'fever':
        [659.25, 784, 1046.5, 1318.5].forEach((f, i) => this.tone(f, 0.12, 'square', 0.045, i * 0.06));
        break;
      case 'combo': {
        // 콤보가 높을수록 한 음씩 올라가고, 5콤보 이상은 화음 한 번 더
        const up = Math.pow(2, Math.max(0, level - 2) / 6);
        this.tone(988 * up, 0.06, 'square', 0.03);
        this.tone(1318.5 * up, 0.08, 'square', 0.03, 0.06);
        if (level >= 5) this.tone(1760 * up, 0.12, 'square', 0.028, 0.12);
        break;
      }
      case 'blow':
        this.noise(0.12, 1400, 0.06);
        break;
      case 'bribe':
        [523.25, 659.25, 784].forEach((f, i) => this.tone(f, 0.1, 'triangle', 0.05, i * 0.08));
        break;
      case 'empty':
        this.tone(440, 0.18, 'triangle', 0.06, 0, 220);
        break;
      case 'mission':
        [784, 1046.5, 1318.5, 1568].forEach((f, i) => this.tone(f, 0.12, 'triangle', 0.06, i * 0.07));
        break;
      case 'newBest':
        [523.25, 587.33, 659.25, 784, 880, 1046.5].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.08, i * 0.09));
        break;
    }
  }
}

export const jeonAudio = new JeonAudio();
