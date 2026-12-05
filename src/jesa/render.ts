// 제사상 훔쳐 먹기 — 캔버스 그리기.
// 256×320 월드를 1배 크기 캔버스에 도트로 그린 뒤, 화면 크기에 맞춰 픽셀 그대로 확대한다.
// 시야 부채꼴은 logic과 같은 cone 값·같은 가림막(conePolygon)으로 그려 판정과 화면이 어긋나지 않는다.

import { FOCUS, FOODS, PROXIMITY, SUSPICION, type FoodType } from './config';
import { loadDadArt, loadMomArt, loadPlayerArt, type MomArt, type SpriteSet } from './characters';
import { CRUMB, drawCarriedFruit, drawCarriedJeon, drawDecor, drawGlint, drawPlate, oval, px } from './foodArt';
import { conePolygon, lineOfSight, type Cone } from './geometry';
import { dadActive, dirFromAngle, isRoaming, proximityOn, type Dir, type Sim, type Speaker, type Walker } from './logic';
import { CANDLES, GRIDDLE, MAT, PROPS, SIGHT_BLOCKERS, TABLE, TABLE_DECOR, WALL_H, WORLD, type Prop } from './map';
import { drawProp } from './propArt';

type G = CanvasRenderingContext2D;

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: string;
  size: number;
  text?: string;
}

const FONT = '11px "Galmuri11", "Noto Sans KR", sans-serif';

const ok = (i: HTMLImageElement) => i.complete && i.naturalWidth > 0;

export class Renderer {
  private off = document.createElement('canvas');
  private g: G;
  private bg: HTMLCanvasElement | null = null;
  private scale = 1;
  private ox = 0;
  private oy = 0;
  private cw = 1;
  private ch = 1;
  private mom: MomArt | null = null;
  private player: SpriteSet | null = null;
  private dad: SpriteSet | null = null;
  private parts: Particle[] = [];
  private last = 0;
  private puffT = 0;
  private chewT = 0;

  constructor(private canvas: HTMLCanvasElement) {
    this.off.width = WORLD.W;
    this.off.height = WORLD.H;
    this.g = this.off.getContext('2d')!;
    this.g.imageSmoothingEnabled = false;
    void loadMomArt().then((m) => (this.mom = m));
    void loadPlayerArt().then((p) => (this.player = p));
    void loadDadArt().then((d) => (this.dad = d));
  }

  resize(cssW: number, cssH: number) {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.canvas.width = Math.max(1, Math.round(cssW * dpr));
    this.canvas.height = Math.max(1, Math.round(cssH * dpr));
    this.cw = this.canvas.width;
    this.ch = this.canvas.height;
    const s = Math.min(this.cw / WORLD.W, this.ch / WORLD.H);
    // 크게 확대될 때만 정수 배율로 (도트가 고르게), 그 밖에는 화면 너비를 꽉 채운다
    this.scale = s >= 4 ? Math.floor(s) : s;
    this.ox = Math.round((this.cw - WORLD.W * this.scale) / 2);
    this.oy = Math.round((this.ch - WORLD.H * this.scale) / 2);
  }

  /** 월드 좌표 → 무대(DOM) 비율 좌표 */
  frac(x: number, y: number) {
    return { x: (this.ox + x * this.scale) / this.cw, y: (this.oy + y * this.scale) / this.ch };
  }
  momHeadFrac(sim: Sim) {
    const m = sim.mom;
    return this.frac(m.x, m.y - (m.posture === 'sit' ? 34 : 36));
  }
  playerFrac(sim: Sim) {
    return this.frac(sim.player.x, sim.player.y - 34);
  }
  dadHeadFrac(sim: Sim) {
    return this.frac(sim.dad.x, sim.dad.y - 38);
  }
  /** 말한 사람 머리 위 (말풍선 위치) */
  speakerFrac(sim: Sim, who: Speaker) {
    return who === 'dad' ? this.dadHeadFrac(sim) : who === 'player' ? this.playerFrac(sim) : this.momHeadFrac(sim);
  }

  // ───────── 효과 ─────────

  burst(kind: 'bite' | 'hot' | 'busted' | 'place', x: number, y: number, food?: FoodType) {
    const n = kind === 'busted' ? 18 : kind === 'place' ? 6 : 7;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 15 + Math.random() * 30;
      this.parts.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 20,
        life: 0.5 + Math.random() * 0.3,
        max: 0.8,
        color: kind === 'busted' ? '#ff5040' : kind === 'place' ? '#fff0a8' : CRUMB[food ?? 'jeon'],
        size: kind === 'busted' ? 2 : 1,
      });
    }
    if (kind === 'hot') this.text('앗뜨!', x, y - 30, '#ff5a3c');
  }

  text(text: string, x: number, y: number, color: string) {
    this.parts.push({ x, y, vx: 0, vy: -14, life: 0.9, max: 0.9, color, size: 0, text });
  }

  private stepParts(dt: number) {
    for (const p of this.parts) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (!p.text) p.vy += 90 * dt;
    }
    this.parts = this.parts.filter((p) => p.life > 0);
  }

  // ───────── 배경 (한 번만) ─────────

  private buildBg() {
    const c = document.createElement('canvas');
    c.width = WORLD.W;
    c.height = WORLD.H;
    const g = c.getContext('2d')!;
    // 마루 바닥
    for (let y = WALL_H; y < WORLD.H; y += 8) {
      const row = (y - WALL_H) / 8;
      px(g, 0, y, WORLD.W, 8, row % 2 ? '#d8a868' : '#d29e5e');
      px(g, 0, y + 7, WORLD.W, 1, '#a8743c');
      for (let x = (row * 37) % 64; x < WORLD.W; x += 64) px(g, x, y, 1, 7, '#b0804a');
      for (let k = 0; k < 6; k++) px(g, ((row * 53 + k * 47) % WORLD.W) | 0, y + 2 + (k % 4), 5 + (k % 3) * 2, 1, '#c89458');
    }
    // 뒷벽: 창호문
    px(g, 0, 0, WORLD.W, WALL_H, '#5a3828');
    px(g, 0, 0, WORLD.W, 4, '#6e4638');
    for (let d = 0; d < 4; d++) {
      const x0 = 8 + d * 62;
      px(g, x0, 6, 56, 24, '#8a5a3c');
      px(g, x0 + 2, 8, 52, 20, '#fff6e6');
      for (let x = x0 + 2; x < x0 + 54; x += 7) px(g, x, 8, 1, 20, '#b08060');
      for (let y = 8; y < 28; y += 5) px(g, x0 + 2, y, 52, 1, '#b08060');
      px(g, x0 + 2, 8, 52, 2, 'rgba(255,220,150,.45)');
    }
    px(g, 0, 30, WORLD.W, 6, '#6e4638');
    px(g, 0, 30, WORLD.W, 1, '#8a5a3c');
    px(g, 0, WALL_H, WORLD.W, 2, 'rgba(40,20,10,.35)');
    // 엄마 돗자리 (짚 무늬)
    px(g, MAT.x, MAT.y, MAT.w, MAT.h, '#c8a05a');
    px(g, MAT.x + 2, MAT.y + 2, MAT.w - 4, MAT.h - 4, '#e2c08c');
    for (let y = MAT.y + 3; y < MAT.y + MAT.h - 3; y += 3) px(g, MAT.x + 3, y, MAT.w - 6, 1, '#d4ac6c');
    px(g, MAT.x + 2, MAT.y + 2, MAT.w - 4, 1, '#f0d9a8');
    // 상 밑 그림자
    px(g, TABLE.x + 2, TABLE.y + TABLE.h, TABLE.w - 2, 4, 'rgba(60,30,10,.28)');
    this.bg = c;
  }

  // ───────── 개별 그림 ─────────

  private drawTable(sim: Sim, t: number) {
    const g = this.g;
    const { x, y, w, h } = TABLE;
    px(g, x - 1, y - 1, w + 2, h + 4, '#3a1810');
    px(g, x, y + h, w, 3, '#5a2416');
    px(g, x, y, w, h, '#7a3420');
    px(g, x + 2, y + 2, w - 4, h - 4, '#8e4428');
    px(g, x + 2, y + 2, w - 4, 1, '#b0603a');
    px(g, x + 2, y + h - 3, w - 4, 1, '#6a2a18');
    // 다리
    for (const lx of [x + 4, x + w - 8]) px(g, lx, y + h, 4, 3, '#4a1e12');
    // 촛대 (상 뒤 양끝)
    for (const c of CANDLES) {
      oval(g, c.x, c.y + 2, 3, 2, '#8a5a1c');
      px(g, c.x - 1, c.y - 8, 3, 10, '#e0a83c');
      px(g, c.x - 1, c.y - 13, 3, 6, '#fffaf0');
      const f = Math.sin(t * 9 + c.x) > 0 ? 1 : 0;
      px(g, c.x, c.y - 16 - f, 1, 3 + f, '#ffb84a');
      px(g, c.x, c.y - 15, 1, 1, '#fff0a0');
    }
    // 먹을 수 없는 차림 (나무 제기)
    for (const d of TABLE_DECOR) drawDecor(g, d.art, d.x, d.y, d.variant ?? 0);
    // 먹을 수 있는 음식 (놋 제기) + 가끔 반짝
    sim.plates.forEach((p, i) => {
      drawPlate(g, p.def.art, p.def.x, p.def.y, p.count, p.initial);
      if (p.count <= 0) return;
      const ph = (t + i * 0.37) % 2.6;
      drawGlint(g, p.def.x, p.def.y, ph < 0.4 ? Math.sin((Math.PI * ph) / 0.4) : 0);
    });
  }

  private drawSteam(sim: Sim, t: number) {
    const g = this.g;
    sim.plates.forEach((p, idx) => {
      if (!FOODS[p.def.food].hot || p.count <= 0) return;
      for (let i = 0; i < 4; i++) {
        const ph = (t / 1.5 + i / 4 + idx * 0.13) % 1;
        const x = p.def.x + Math.sin(ph * 6 + i * 2) * 3 + (i - 1.5) * 3;
        const y = p.def.y - 3 - ph * 16;
        g.globalAlpha = 0.7 * Math.sin(Math.PI * ph);
        px(g, x, y, ph < 0.5 ? 2 : 3, 1, '#fffaf3');
        px(g, x + 1, y - 1, 1, 1, '#fffaf3');
      }
    });
    g.globalAlpha = 1;
  }

  private drawGriddle(sim: Sim, t: number) {
    const g = this.g;
    const { x, y } = GRIDDLE;
    const cooking = sim.mom.mode === 'cook' || (sim.mom.mode === 'refill' && sim.mom.posture === 'sit' && sim.mom.carrying === false);
    // 화로 + 불
    px(g, x - 16, y + 4, 32, 10, '#6a4a4a');
    px(g, x - 15, y + 5, 30, 8, '#8a6a64');
    for (let i = -2; i <= 2; i++) {
      const h = 3 + Math.round(2 * Math.abs(Math.sin(t * 8 + i * 1.7)));
      px(g, x + i * 5 - 1, y + 12 - h, 3, h, i % 2 ? '#ff9a3c' : '#ec5030');
    }
    g.globalAlpha = 0.25 + 0.1 * Math.sin(t * 11);
    oval(g, x, y + 2, 24, 12, '#ff9a3c');
    g.globalAlpha = 1;
    // 솥뚜껑 불판
    oval(g, x, y, 20, 11, '#1e181c');
    oval(g, x, y, 19, 10, '#3a3036');
    oval(g, x, y - 1, 15, 7, '#4a3e44');
    px(g, x - 11, y - 6, 8, 1, '#7a6a70');
    // 부치는 전 3장
    const jeons = [[-8, 1], [3, -2], [7, 3]];
    jeons.forEach(([dx, dy], i) => {
      oval(g, x + dx, y + dy, 4, 2, '#a8641c');
      oval(g, x + dx, y + dy, 3, 2, i === 1 ? '#f6d06c' : '#f2c25a');
    });
    // 지글지글 기름 방울
    if (cooking || sim.mom.mode === 'telegraph') {
      for (let i = 0; i < 6; i++) {
        const ph = (t * 1.1 + i / 6) % 1;
        g.globalAlpha = Math.sin(Math.PI * ph);
        px(g, x - 12 + i * 5 + Math.sin(ph * 6 + i) * 2, y - 2 - ph * 12, 1, 1, i % 2 ? '#fffaf3' : '#ffe2b0');
      }
      g.globalAlpha = 1;
      if (Math.random() < 0.08) this.parts.push({ x: x + (Math.random() - 0.5) * 30, y: y - 2, vx: (Math.random() - 0.5) * 40, vy: -40, life: 0.35, max: 0.35, color: '#ffd070', size: 1 });
    }
    // 전 뒤집기: 뒤집개 위로 전이 휙 날아올랐다 떨어짐
    const f = sim.mom.flipT;
    if (cooking && f < 0.45) {
      const q = f / 0.45;
      const fx = x + 3 + q * 4;
      const fy = y - 2 - Math.sin(Math.PI * q) * 14;
      const w = Math.max(1, Math.round(4 * Math.abs(Math.cos(q * 9))));
      px(g, fx - w, fy - 1, w * 2, 2, '#f6c458');
      px(g, fx - w, fy + 1, w * 2, 1, '#d69a34');
    }
    // 반죽 그릇 · 다 부친 전 소쿠리
    oval(g, x - 18, y - 22, 6, 4, '#6a5a6c');
    oval(g, x - 18, y - 22, 5, 3, '#f6e0a0');
    oval(g, x + 18, y - 22, 8, 5, '#a8763c');
    oval(g, x + 18, y - 22, 7, 4, '#d8a858');
    px(g, x + 14, y - 23, 4, 2, '#f2c25a');
    px(g, x + 19, y - 22, 4, 2, '#f6d06c');
  }

  private sprite(c: HTMLCanvasElement, x: number, y: number, clipH = 32) {
    this.g.drawImage(c, 0, 0, 32, clipH, Math.round(x - 16), Math.round(y - 30), 32, clipH);
  }

  private drawMom(sim: Sim, t: number) {
    const g = this.g;
    const m = sim.mom;
    const art = this.mom;
    const focus = m.mode === 'focus';
    const ending = sim.ending;
    const angry = !ending && (focus || sim.mood === 2 || sim.endReason === 'busted');
    const seatedAtWork = m.posture === 'sit' && m.rise <= 0 && (m.mode === 'cook' || m.mode === 'refill' || m.mode === 'patrol');
    const dir: Dir = seatedAtWork ? 0 : dirFromAngle(m.cone.angle);
    oval(g, m.x, m.y + 1, 9, 2, 'rgba(60,30,10,.3)');
    const shake = angry && focus ? Math.round(Math.sin(t * 40)) : 0;
    const x = m.x + shake;
    if (!art) {
      oval(g, x, m.y - 12, 9, 11, '#ffd2d3');
      return;
    }
    // 들고 있는 전 (뒤돌아 걸을 땐 몸에 가려 먼저 그림)
    if (m.carrying && dir === 3) drawCarriedJeon(g, x, m.y - 14);
    if (m.posture === 'sit' && m.rise <= 0) {
      if (dir === 0) {
        const im = angry ? art.seatedAngry : art.seated;
        const bob = m.mode === 'cook' && Math.sin(t * 6) > 0.6 ? 1 : 0;
        if (ok(im)) g.drawImage(im, Math.round(x - 16), Math.round(m.y - 37 + bob));
      } else {
        // 앉은 채 고개를 돌림: 서기 프레임 윗부분 + 치마
        this.sprite(art.set.idle[dir], x, m.y + 7, 24);
        oval(g, x, m.y - 2, 12, 6, '#6e4638');
        oval(g, x, m.y - 2, 11, 5, '#fff6e6');
        px(g, x - 9, m.y - 4, 18, 1, '#ece2d0');
      }
    } else {
      const walking = m.posture === 'walk';
      const frame = walking ? art.set.walk[dir][Math.floor((m.walkT * 1000) / art.set.frameMs) % 4] : art.set.idle[dir];
      const sink = Math.round((1 - m.rise) * 6);
      this.sprite(frame, x, m.y + sink);
    }
    if (m.carrying && dir !== 3) drawCarriedJeon(g, x + (dir === 1 ? -6 : dir === 2 ? 6 : 0), m.y - 12);
    // 머리 위 표시
    const hy = m.y - (m.posture === 'sit' ? 42 : 40);
    if (ending) this.endingMark(x, hy, ending.mood, t);
    else if (m.mode === 'telegraph') this.mark(x, hy, '?', '#5a4c8c');
    else if (focus) this.mark(x, hy, '!', '#d8463c');
    else if (m.mode === 'watch') this.eyes(x, hy + 3);
    if (angry) {
      const k = 1 + Math.round(Math.abs(Math.sin(t * 9)));
      const vx = x + 9;
      const vy = m.y - 30;
      px(g, vx - k, vy, k * 2 + 1, 1, '#e0262a');
      px(g, vx, vy - k, 1, k * 2 + 1, '#e0262a');
    }
  }

  /** 히든 엔딩: 긴장(빨간 !) → 웃음(하트) */
  private endingMark(x: number, y: number, mood: 'tense' | 'happy', t: number) {
    if (mood === 'tense') {
      const jump = Math.round(Math.abs(Math.sin(t * 10)) * 2);
      this.mark(x, y - jump, '!', '#e0262a');
    } else this.heart(x, y - Math.round(Math.sin(t * 4) * 1.5));
  }

  private heart(x: number, y: number) {
    const g = this.g;
    const o = '#3b2620';
    const c = '#f0506e';
    px(g, x - 4, y - 3, 3, 1, o);
    px(g, x + 1, y - 3, 3, 1, o);
    px(g, x - 5, y - 2, 11, 3, o);
    px(g, x - 4, y + 1, 9, 1, o);
    px(g, x - 3, y + 2, 7, 1, o);
    px(g, x - 2, y + 3, 5, 1, o);
    px(g, x - 1, y + 4, 3, 1, o);
    px(g, x - 4, y - 2, 3, 1, c);
    px(g, x + 1, y - 2, 3, 1, c);
    px(g, x - 4, y - 1, 9, 2, c);
    px(g, x - 3, y + 1, 7, 1, c);
    px(g, x - 2, y + 2, 5, 1, c);
    px(g, x - 1, y + 3, 3, 1, c);
    px(g, x - 3, y - 2, 1, 1, '#ffd0dc');
  }

  /** 아빠 돼지 (남색 조끼·상투) */
  private drawDad(sim: Sim, t: number) {
    const d = sim.dad;
    // 아직 안 왔거나 이미 나간 아빠는 그리지 않는다 (화면 가장자리에 걸치지 않게)
    if (!d.present || d.mode === 'away' || d.x - 16 >= WORLD.W) return;
    const g = this.g;
    const set = this.dad;
    const dir: Dir = dirFromAngle(d.cone.angle);
    oval(g, d.x, d.y + 1, 9, 2, 'rgba(60,30,10,.3)');
    if (!set) {
      oval(g, d.x, d.y - 12, 9, 11, '#3e5c92');
      return;
    }
    if (d.carrying && dir === 3) drawCarriedFruit(g, d.x, d.y - 14);
    const frame = d.posture === 'walk' ? set.walk[dir][Math.floor((d.walkT * 1000) / set.frameMs) % 4] : set.idle[dir];
    this.sprite(frame, d.x, d.y);
    if (d.carrying && dir !== 3) drawCarriedFruit(g, d.x + (dir === 1 ? -6 : dir === 2 ? 6 : 0), d.y - 12);
    const hy = d.y - 44;
    if (sim.ending) this.endingMark(d.x, hy, sim.ending.mood, t + 0.3);
  }

  /** 말풍선 모양 작은 표시 (? !) */
  private mark(x: number, y: number, s: string, color: string) {
    const g = this.g;
    px(g, x - 5, y - 7, 10, 11, '#3b2620');
    px(g, x - 4, y - 6, 8, 9, '#fffaf0');
    px(g, x - 1, y + 4, 2, 2, '#3b2620');
    g.fillStyle = color;
    g.font = FONT;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(s, x, y - 1);
  }
  private eyes(x: number, y: number) {
    const g = this.g;
    px(g, x - 6, y - 3, 5, 4, '#3b2620');
    px(g, x + 1, y - 3, 5, 4, '#3b2620');
    px(g, x - 5, y - 2, 3, 2, '#fffaf0');
    px(g, x + 2, y - 2, 3, 2, '#fffaf0');
    px(g, x - 4, y - 2, 1, 1, '#3b2620');
    px(g, x + 3, y - 2, 1, 1, '#3b2620');
  }

  private drawPlayer(sim: Sim, t: number, dt: number) {
    const g = this.g;
    const p = sim.player;
    const set = this.player;
    oval(g, p.x, p.y + 1, 8, 2, 'rgba(60,30,10,.3)');
    if (!set) return;
    const focus = sim.mom.mode === 'focus' && sim.phase === 'play';
    const ending = sim.ending;
    let dir = p.dir;
    let bob = 0;
    const eating = p.progress > 0;
    if (eating) bob = Math.floor(t * 8) % 2;
    else if (p.chew > 0) bob = Math.floor(t * 5) % 2;
    // 집중 감시 중 가만히: 시치미 (딴 곳 보며 흥얼)
    const innocent = focus && !p.moving;
    if (innocent) dir = Math.floor(t / 0.8) % 2 ? 1 : 2;
    const frame = p.moving ? set.walk[dir][Math.floor((p.walkT * 1000) / set.frameMs) % 4] : set.idle[dir];
    this.sprite(frame, p.x, p.y - bob);

    const plate = p.eatPlate >= 0 ? sim.plates[p.eatPlate] : null;
    const hot = plate && FOODS[plate.def.food].hot;
    // 뜨거운 음식: 후후 불기
    if (eating && hot) {
      this.puffT += dt;
      if (this.puffT > 0.22) {
        this.puffT = 0;
        const tx = plate!.def.x;
        const ty = plate!.def.y;
        const mx = p.x;
        const my = p.y - 14;
        this.parts.push({ x: mx, y: my, vx: (tx - mx) * 1.6, vy: (ty - my) * 1.6, life: 0.45, max: 0.45, color: '#ffffff', size: 2 });
      }
      if (Math.floor(t * 2) % 3 === 0) this.label('후~', p.x + 12, p.y - 30, '#5a4c8c');
    }
    if (!eating && p.chew > 0) {
      this.chewT += dt;
      if (Math.floor(t * 3) % 2 === 0) this.label('냠', p.x + 11, p.y - 30, '#a8322b');
    }
    if (ending && ending.mood === 'tense' && ending.stage !== 'freeze') {
      // 얼어붙어 식은땀
      for (let i = 0; i < 2; i++) {
        const ph = (t * 1.4 + i * 0.5) % 1;
        const sx = p.x + (i ? 9 : -9);
        const sy = p.y - 26 + ph * 8;
        g.globalAlpha = 1 - ph;
        px(g, sx, sy, 1, 2, '#6ab4f0');
        px(g, sx, sy + 2, 2, 1, '#3a84d0');
      }
      g.globalAlpha = 1;
    } else if (ending && ending.mood === 'happy') this.heart(p.x, p.y - 40 - Math.round(Math.sin(t * 4 + 1) * 1.5));
    if (innocent) {
      const ph = (t * 0.9) % 1;
      g.globalAlpha = Math.sin(Math.PI * ph);
      this.note(p.x + 8 + Math.sin(ph * 6) * 3, p.y - 30 - ph * 12);
      g.globalAlpha = 1;
    }
    // 섭취 게이지
    if (eating) {
      const w = 22;
      const bx = Math.round(p.x - w / 2);
      const by = Math.round(p.y - 38);
      px(g, bx - 1, by - 1, w + 2, 5, '#3b2620');
      px(g, bx, by, w, 3, '#fff8ec');
      px(g, bx, by, Math.round(w * Math.min(1, p.progress)), 3, hot ? '#ff7a3c' : '#e0a83c');
    }
  }

  private note(x: number, y: number) {
    const g = this.g;
    px(g, x, y - 5, 1, 6, '#3b2d6b');
    px(g, x - 2, y, 3, 2, '#3b2d6b');
    px(g, x + 1, y - 5, 2, 1, '#3b2d6b');
    px(g, x + 3, y - 4, 1, 2, '#3b2d6b');
  }

  private label(s: string, x: number, y: number, color: string) {
    const g = this.g;
    g.font = FONT;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#fffaf0';
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) g.fillText(s, Math.round(x + dx), Math.round(y + dy));
    g.fillStyle = color;
    g.fillText(s, Math.round(x), Math.round(y));
  }

  private conePath(c: Cone) {
    const g = this.g;
    const poly = conePolygon(c, SIGHT_BLOCKERS, 56);
    g.beginPath();
    poly.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
    g.closePath();
  }

  /** 엄마 시야: 주황 (집중 감시는 빨강) */
  private drawCone(sim: Sim) {
    const g = this.g;
    const m = sim.mom;
    const focus = m.mode === 'focus';
    this.conePath(m.cone);
    const roam = isRoaming(m);
    const seen = sim.seenBy.mom;
    g.fillStyle = focus
      ? 'rgba(220,40,30,.28)'
      : seen
        ? 'rgba(255,120,40,.32)'
        : roam
          ? 'rgba(255,160,60,.26)'
          : m.mode === 'watch'
            ? 'rgba(255,190,90,.26)'
            : 'rgba(255,210,140,.18)';
    g.fill();
    g.strokeStyle = focus ? 'rgba(200,20,20,.75)' : seen ? 'rgba(230,90,30,.75)' : 'rgba(230,140,50,.55)';
    g.lineWidth = 1;
    g.stroke();
  }

  /** 아빠 시야: 파랑 (겹쳐도 화면이 너무 어두워지지 않게 옅게) */
  private drawDadCone(sim: Sim) {
    const g = this.g;
    this.conePath(sim.dad.cone);
    const seen = sim.seenBy.dad;
    g.fillStyle = seen ? 'rgba(70,130,240,.26)' : 'rgba(90,150,240,.16)';
    g.fill();
    g.strokeStyle = seen ? 'rgba(40,90,210,.8)' : 'rgba(60,110,210,.5)';
    g.lineWidth = 1;
    g.stroke();
  }

  /** 인기척 감지 범위: 옅은 점선 원 (높은 가구 너머는 안 그린다) */
  private drawProximity(w: Walker, color: string, t: number) {
    const g = this.g;
    const r = PROXIMITY.RADIUS;
    g.save();
    g.beginPath();
    const n = 40;
    let pen = false;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      const p = { x: w.x + Math.cos(a) * r, y: w.y + Math.sin(a) * r };
      const vis = lineOfSight(w, p, SIGHT_BLOCKERS);
      if (vis && pen) g.lineTo(p.x, p.y);
      else if (vis) g.moveTo(p.x, p.y);
      pen = vis;
    }
    g.setLineDash([2, 3]);
    g.lineDashOffset = -Math.floor(t * 6);
    g.strokeStyle = color;
    g.lineWidth = 1;
    g.stroke();
    g.restore();
  }

  /** 엄마가 돌아다니는 동안: 제사상 위험 구역 (여기 있으면 발견 즉시 크게 의심) */
  private drawDanger(t: number) {
    const g = this.g;
    const m = SUSPICION.DANGER_ZONE;
    const x = TABLE.x - m + 0.5;
    const y = TABLE.y - m + 0.5;
    const w = TABLE.w + m * 2 - 1;
    const h = TABLE.h + m * 2 - 1;
    g.save();
    g.beginPath();
    if (typeof g.roundRect === 'function') g.roundRect(x, y, w, h, m);
    else g.rect(x, y, w, h);
    g.fillStyle = `rgba(220,60,40,${0.07 + 0.04 * Math.sin(t * 5)})`;
    g.fill();
    g.setLineDash([3, 3]);
    g.lineDashOffset = -Math.floor(t * 8);
    g.strokeStyle = 'rgba(200,40,30,.55)';
    g.lineWidth = 1;
    g.stroke();
    g.restore();
  }

  private drawTarget(sim: Sim, t: number) {
    if (sim.target < 0 || sim.phase !== 'play') return;
    const g = this.g;
    const p = sim.plates[sim.target].def;
    const blocked = sim.mom.mode === 'focus';
    const on = Math.floor(t * 4) % 2 === 0;
    const c = blocked ? '#d8463c' : on ? '#fff0a0' : '#e0a83c';
    const rx = 14;
    const ry = 10;
    px(g, p.x - rx, p.y - ry, 4, 1, c);
    px(g, p.x - rx, p.y - ry, 1, 4, c);
    px(g, p.x + rx - 3, p.y - ry, 4, 1, c);
    px(g, p.x + rx, p.y - ry, 1, 4, c);
    px(g, p.x - rx, p.y + ry, 4, 1, c);
    px(g, p.x - rx, p.y + ry - 3, 1, 4, c);
    px(g, p.x + rx - 3, p.y + ry, 4, 1, c);
    px(g, p.x + rx, p.y + ry - 3, 1, 4, c);
  }

  // ───────── 한 장면 ─────────

  draw(sim: Sim, now = performance.now()) {
    const t = now / 1000;
    const dt = this.last ? Math.min(0.05, t - this.last) : 0;
    this.last = t;
    if (!sim.paused) this.stepParts(dt);
    if (!this.bg) this.buildBg();
    const g = this.g;
    g.drawImage(this.bg!, 0, 0);

    // 히든 엔딩·결과 화면에서는 시야·인기척 표시를 모두 지운다
    const showCone = sim.phase === 'countdown' || sim.phase === 'play' || (sim.phase === 'end' && sim.endReason !== 'happy');
    if (showCone && sim.phase === 'play' && isRoaming(sim.mom)) this.drawDanger(t);
    if (showCone && dadActive(sim.dad)) this.drawDadCone(sim);
    if (showCone) this.drawCone(sim);
    if (showCone && sim.phase === 'play') {
      if (proximityOn(sim.mom)) this.drawProximity(sim.mom, sim.seenBy.mom ? 'rgba(220,90,30,.85)' : 'rgba(200,120,50,.5)', t);
      if (dadActive(sim.dad) && proximityOn(sim.dad)) this.drawProximity(sim.dad, sim.seenBy.dad ? 'rgba(40,90,210,.85)' : 'rgba(60,110,210,.5)', t);
    }

    const items: { y: number; d: () => void }[] = [];
    items.push({ y: TABLE.y + 10, d: () => this.drawTable(sim, t) });
    items.push({ y: GRIDDLE.y, d: () => this.drawGriddle(sim, t) });
    // 방석은 바닥에 깔려 있어 늘 가장 먼저
    PROPS.forEach((o: Prop) => items.push({ y: o.kind === 'cushion' ? -1 : o.box.y + o.box.h, d: () => drawProp(g, o) }));
    items.push({ y: sim.mom.y, d: () => this.drawMom(sim, t) });
    items.push({ y: sim.dad.y + 0.2, d: () => this.drawDad(sim, t) });
    items.push({ y: sim.player.y + 0.5, d: () => this.drawPlayer(sim, t, sim.paused ? 0 : dt) });
    items.sort((a, b) => a.y - b.y).forEach((i) => i.d());

    this.drawSteam(sim, t);
    this.drawTarget(sim, t);

    for (const p of this.parts) {
      g.globalAlpha = Math.min(1, p.life / (p.max * 0.5));
      if (p.text) this.label(p.text, p.x, p.y, p.color);
      else px(g, p.x, p.y, p.size || 1, p.size || 1, p.color);
    }
    g.globalAlpha = 1;

    // 집중 감시: 화면 가장자리 붉게
    if (sim.mom.mode === 'focus' && sim.phase === 'play') {
      const a = 0.18 + 0.08 * Math.sin(t * 8);
      g.fillStyle = `rgba(200,20,20,${a})`;
      g.fillRect(0, 0, WORLD.W, 4);
      g.fillRect(0, WORLD.H - 4, WORLD.W, 4);
      g.fillRect(0, 0, 4, WORLD.H);
      g.fillRect(WORLD.W - 4, 0, 4, WORLD.H);
    }

    // 화면에 옮기기
    const c = this.canvas.getContext('2d')!;
    c.imageSmoothingEnabled = false;
    c.fillStyle = '#3a2418';
    c.fillRect(0, 0, this.cw, this.ch);
    c.drawImage(this.off, this.ox, this.oy, Math.round(WORLD.W * this.scale), Math.round(WORLD.H * this.scale));
  }
}

/** 의심도 → 게이지 색 */
export function suspicionColor(v: number): 'green' | 'yellow' | 'red' {
  return v < SUSPICION.CURIOUS_AT ? 'green' : v < SUSPICION.ANGRY_AT ? 'yellow' : 'red';
}
export const FOCUS_DURATION = FOCUS.DURATION;
