export const W = 900;
export const H = 400;
const GROUND = 335;

export type Status = "ready" | "playing" | "over";

interface Obstacle {
  kind: "cactus" | "rock" | "bird";
  x: number;
  y: number; // top
  w: number;
  h: number;
  n?: number;
}
interface Coin {
  x: number;
  y: number;
  taken: boolean;
}
interface Cloud {
  x: number;
  y: number;
  s: number;
}
interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: string;
  size: number;
}
interface Popup {
  x: number;
  y: number;
  text: string;
  life: number;
}

export interface EngineCallbacks {
  onStatus: (s: Status, score: number, coins: number) => void;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mix = (c1: number[], c2: number[], t: number) =>
  `rgb(${Math.round(lerp(c1[0], c2[0], t))},${Math.round(lerp(c1[1], c2[1], t))},${Math.round(lerp(c1[2], c2[2], t))})`;
const rand = (a: number, b: number) => a + Math.random() * (b - a);

export class Game {
  ctx: CanvasRenderingContext2D;
  status: Status = "ready";
  raf = 0;
  last = 0;
  time = 0;
  speed = 380;
  distance = 0;
  bonus = 0;
  coinCount = 0;
  best = 0;
  muted = false;
  shake = 0;
  flash = 0;

  // player
  y = 0; // height above ground
  vy = 0;
  jumps = 0;
  ducking = false;
  holdingJump = false;
  wasAir = false;
  runPhase = 0;

  obstacles: Obstacle[] = [];
  coins: Coin[] = [];
  clouds: Cloud[] = [];
  particles: Particle[] = [];
  popups: Popup[] = [];
  gap = 600;
  stars: { x: number; y: number; r: number }[] = [];
  audio: AudioContext | null = null;
  overAt = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    private cb: EngineCallbacks,
  ) {
    this.ctx = canvas.getContext("2d")!;
    try {
      this.best = Number(localStorage.getItem("sokea-run-best") || 0);
    } catch {
      this.best = 0;
    }
    for (let i = 0; i < 60; i++) this.stars.push({ x: Math.random() * W, y: Math.random() * 220, r: Math.random() * 1.5 + 0.3 });
    for (let i = 0; i < 5; i++) this.clouds.push({ x: rand(0, W), y: rand(30, 150), s: rand(0.6, 1.2) });
    this.resize();
  }

  get score() {
    return Math.floor(this.distance / 12) + this.bonus;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = this.canvas.getBoundingClientRect();
    const cw = rect.width || W;
    this.canvas.width = Math.round(cw * dpr);
    this.canvas.height = Math.round(cw * (H / W) * dpr);
    this.ctx.setTransform((cw * dpr) / W, 0, 0, (cw * dpr) / W, 0, 0);
  }

  start() {
    this.ensureAudio();
    this.status = "playing";
    this.speed = 380;
    this.distance = 0;
    this.bonus = 0;
    this.coinCount = 0;
    this.y = 0;
    this.vy = 0;
    this.jumps = 0;
    this.ducking = false;
    this.obstacles = [];
    this.coins = [];
    this.particles = [];
    this.popups = [];
    this.gap = 700;
    this.flash = 0;
    this.cb.onStatus("playing", 0, 0);
  }

  run() {
    this.last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min((now - this.last) / 1000, 0.033);
      this.last = now;
      this.update(dt);
      this.draw();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.audio?.close().catch(() => {});
  }

  // ---------- audio ----------
  ensureAudio() {
    if (!this.audio) {
      try {
        const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.audio = new AC();
      } catch {
        this.audio = null;
      }
    }
    this.audio?.resume().catch(() => {});
  }
  beep(f1: number, f2: number, dur: number, type: OscillatorType = "square", vol = 0.05) {
    if (this.muted || !this.audio) return;
    const a = this.audio;
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f1, a.currentTime);
    o.frequency.exponentialRampToValueAtTime(f2, a.currentTime + dur);
    g.gain.setValueAtTime(vol, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
    o.connect(g).connect(a.destination);
    o.start();
    o.stop(a.currentTime + dur);
  }

  // ---------- input ----------
  jump() {
    if (this.status !== "playing") return;
    if (this.jumps >= 2) return;
    this.vy = this.jumps === 0 ? 840 : 760;
    this.jumps++;
    this.holdingJump = true;
    this.ducking = false;
    this.beep(this.jumps === 1 ? 380 : 520, this.jumps === 1 ? 760 : 980, 0.15);
    for (let i = 0; i < 6; i++) this.dust(110 + rand(-10, 10), GROUND - this.y);
  }
  releaseJump() {
    this.holdingJump = false;
  }
  duck(on: boolean) {
    if (this.status !== "playing") return;
    this.ducking = on;
    if (on && this.y > 0) this.vy = Math.min(this.vy, -400); // fast fall
  }

  dust(x: number, y: number) {
    this.particles.push({
      x,
      y,
      vx: rand(-90, -20),
      vy: rand(-80, -10),
      life: 0,
      max: rand(0.3, 0.6),
      color: "rgba(255,255,255,0.6)",
      size: rand(2, 5),
    });
  }

  // ---------- update ----------
  update(dt: number) {
    this.time += dt;
    const playing = this.status === "playing";
    const sp = playing ? this.speed : 120;

    if (playing) {
      this.speed = Math.min(380 + this.distance * 0.028, 920);
      this.distance += this.speed * dt;

      // physics
      const g = this.holdingJump || this.vy < 0 ? 2300 : 3600;
      if (this.y > 0 || this.vy > 0) {
        this.vy -= g * dt;
        this.y += this.vy * dt;
        if (this.y <= 0) {
          this.y = 0;
          this.vy = 0;
          this.jumps = 0;
          if (this.wasAir) {
            for (let i = 0; i < 8; i++) this.dust(110 + rand(-14, 14), GROUND);
            this.beep(160, 90, 0.08, "triangle", 0.06);
          }
        }
      }
      this.wasAir = this.y > 0;
      this.runPhase += dt * (10 + this.speed / 60);
      if (this.y === 0 && Math.random() < 0.3) this.dust(96, GROUND);

      // spawn
      this.gap -= this.speed * dt;
      if (this.gap <= 0) this.spawn();

      // move
      for (const o of this.obstacles) o.x -= this.speed * dt;
      for (const c of this.coins) c.x -= this.speed * dt;
      this.obstacles = this.obstacles.filter((o) => o.x + o.w > -50);
      this.coins = this.coins.filter((c) => c.x > -50 && !c.taken);

      // bird anim handled in draw; collision
      const pr = this.playerRect();
      for (const o of this.obstacles) {
        const s = o.kind === "bird" ? 6 : 5;
        if (pr.x + pr.w - 4 > o.x + s && pr.x + 4 < o.x + o.w - s && pr.y + pr.h - 4 > o.y + s && pr.y + 4 < o.y + o.h - s) {
          this.die();
          break;
        }
      }
      for (const c of this.coins) {
        if (!c.taken && c.x > pr.x - 14 && c.x < pr.x + pr.w + 14 && c.y > pr.y - 14 && c.y < pr.y + pr.h + 14) {
          c.taken = true;
          this.coinCount++;
          this.bonus += 10;
          this.popups.push({ x: c.x, y: c.y, text: "+10", life: 0 });
          this.beep(880, 1480, 0.12, "sine", 0.06);
          for (let i = 0; i < 6; i++)
            this.particles.push({ x: c.x, y: c.y, vx: rand(-120, 120), vy: rand(-140, 60), life: 0, max: 0.5, color: "#fde047", size: rand(2, 4) });
        }
      }
    }

    // effects
    this.shake = Math.max(0, this.shake - dt * 30);
    this.flash = Math.max(0, this.flash - dt * 2.5);
    for (const p of this.particles) {
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 300 * dt;
    }
    this.particles = this.particles.filter((p) => p.life < p.max);
    for (const p of this.popups) {
      p.life += dt;
      p.y -= 40 * dt;
    }
    this.popups = this.popups.filter((p) => p.life < 0.8);
    for (const c of this.clouds) {
      c.x -= (sp * 0.05 + 8) * c.s * dt;
      if (c.x < -120) {
        c.x = W + rand(20, 200);
        c.y = rand(30, 150);
        c.s = rand(0.6, 1.2);
      }
    }
    if (!playing) this.runPhase += dt * 9;
    this.scroll = (this.scroll + sp * dt) % 100000;
  }
  scroll = 0;

  spawn() {
    const r = Math.random();
    const x = W + 40;
    let width = 30;
    if (this.distance > 2500 && r < 0.25) {
      // bird: low (jump) or mid (duck)
      const low = Math.random() < 0.45;
      this.obstacles.push({ kind: "bird", x, y: low ? GROUND - 34 : GROUND - 74, w: 46, h: 28 });
      width = 46;
    } else if (r < 0.65) {
      const n = Math.random() < 0.3 && this.distance > 1200 ? 2 : 1;
      const h = rand(46, 76);
      width = n === 1 ? rand(24, 34) : 62;
      this.obstacles.push({ kind: "cactus", x, y: GROUND - h, w: width, h, n });
    } else {
      const h = rand(30, 44);
      width = rand(44, 62);
      this.obstacles.push({ kind: "rock", x, y: GROUND - h, w: width, h });
    }
    const last = this.obstacles[this.obstacles.length - 1];
    // coins
    const cr = Math.random();
    if (cr < 0.5 && last.kind !== "bird") {
      const cx = x + width / 2;
      for (let i = -2; i <= 2; i++) {
        const arc = GROUND - 120 - (1 - Math.abs(i) / 2) * 34;
        this.coins.push({ x: cx + i * 34, y: arc, taken: false });
      }
    } else if (cr < 0.75) {
      for (let i = 0; i < 3; i++) this.coins.push({ x: x + 260 + i * 34, y: GROUND - 28, taken: false });
    }
    this.gap = this.speed * rand(0.85, 1.4) + width;
  }

  playerRect() {
    const h = this.ducking && this.y === 0 ? 32 : 58;
    const w = this.ducking && this.y === 0 ? 52 : 36;
    return { x: 90, y: GROUND - this.y - h, w, h };
  }

  die() {
    this.status = "over";
    this.shake = 12;
    this.flash = 1;
    this.overAt = performance.now();
    this.beep(300, 50, 0.5, "sawtooth", 0.08);
    const pr = this.playerRect();
    for (let i = 0; i < 24; i++)
      this.particles.push({
        x: pr.x + pr.w / 2,
        y: pr.y + pr.h / 2,
        vx: rand(-260, 260),
        vy: rand(-320, 80),
        life: 0,
        max: rand(0.5, 1),
        color: ["#f43f5e", "#fb923c", "#fde047", "#fff"][Math.floor(Math.random() * 4)],
        size: rand(2, 6),
      });
    const sc = this.score;
    if (sc > this.best) {
      this.best = sc;
      try {
        localStorage.setItem("sokea-run-best", String(sc));
      } catch {
        /* ignore */
      }
    }
    this.cb.onStatus("over", sc, this.coinCount);
  }

  // ---------- draw ----------
  draw() {
    const c = this.ctx;
    const night = Math.pow(Math.sin(this.distance / 5500 - 0.3) * 0.5 + 0.5, 1.5);
    c.save();
    if (this.shake > 0) c.translate(rand(-this.shake, this.shake) * 0.5, rand(-this.shake, this.shake) * 0.5);

    // sky
    const sky = c.createLinearGradient(0, 0, 0, GROUND);
    sky.addColorStop(0, mix([56, 189, 248], [10, 14, 40], night));
    sky.addColorStop(1, mix([254, 240, 200], [67, 56, 140], night));
    c.fillStyle = sky;
    c.fillRect(-20, -20, W + 40, H + 40);

    // stars
    if (night > 0.2) {
      c.fillStyle = `rgba(255,255,255,${(night - 0.2) * 1.1})`;
      for (const s of this.stars) {
        c.globalAlpha = 0.5 + 0.5 * Math.sin(this.time * 2 + s.x);
        c.beginPath();
        c.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        c.fill();
      }
      c.globalAlpha = 1;
    }

    // sun / moon
    const sx = 760 - Math.sin(this.distance / 9000) * 30;
    const sy = 80 + night * 10;
    if (night < 0.55) {
      c.fillStyle = "rgba(253,224,71,0.25)";
      c.beginPath();
      c.arc(sx, sy, 56, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#fde047";
      c.beginPath();
      c.arc(sx, sy, 34, 0, Math.PI * 2);
      c.fill();
    } else {
      c.fillStyle = "#f1f5f9";
      c.beginPath();
      c.arc(sx, sy, 28, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = mix([10, 14, 40], [67, 56, 140], 0.3);
      c.beginPath();
      c.arc(sx + 12, sy - 6, 24, 0, Math.PI * 2);
      c.fill();
    }

    // clouds
    c.fillStyle = `rgba(255,255,255,${0.85 - night * 0.6})`;
    for (const cl of this.clouds) {
      c.beginPath();
      c.ellipse(cl.x, cl.y, 40 * cl.s, 14 * cl.s, 0, 0, Math.PI * 2);
      c.ellipse(cl.x + 22 * cl.s, cl.y - 8 * cl.s, 26 * cl.s, 14 * cl.s, 0, 0, Math.PI * 2);
      c.ellipse(cl.x - 22 * cl.s, cl.y - 4 * cl.s, 22 * cl.s, 11 * cl.s, 0, 0, Math.PI * 2);
      c.fill();
    }

    // mountains (parallax)
    this.mountains(c, 0.08, 250, 70, mix([125, 160, 200], [40, 40, 90], night), 0.0031);
    this.mountains(c, 0.18, 290, 50, mix([74, 140, 120], [24, 30, 70], night), 0.0052);

    // ground
    c.fillStyle = mix([94, 74, 54], [30, 25, 50], night);
    c.fillRect(-20, GROUND, W + 40, H - GROUND + 20);
    c.fillStyle = mix([74, 200, 100], [40, 120, 110], night);
    c.fillRect(-20, GROUND - 2, W + 40, 12);
    c.fillStyle = "rgba(0,0,0,0.18)";
    for (let i = -1; i < 20; i++) {
      const gx = i * 60 - (this.scroll % 60);
      const k = Math.floor((this.scroll + i * 60) / 60);
      const hsh = Math.abs(Math.sin(k * 12.9898) * 43758.5453) % 1;
      c.fillRect(gx + hsh * 30, GROUND + 22 + hsh * 24, 10 + hsh * 20, 3);
    }

    // coins
    for (const co of this.coins) {
      const squash = Math.abs(Math.cos(this.time * 5 + co.x * 0.02));
      c.fillStyle = "#f59e0b";
      c.beginPath();
      c.ellipse(co.x, co.y, 11 * Math.max(squash, 0.25), 11, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#fde047";
      c.beginPath();
      c.ellipse(co.x, co.y, 8 * Math.max(squash, 0.2), 8, 0, 0, Math.PI * 2);
      c.fill();
    }

    // obstacles
    for (const o of this.obstacles) this.drawObstacle(c, o);

    // shadow
    c.fillStyle = "rgba(0,0,0,0.25)";
    c.beginPath();
    const sh = Math.max(0.4, 1 - this.y / 260);
    c.ellipse(110, GROUND + 3, 24 * sh, 4 * sh, 0, 0, Math.PI * 2);
    c.fill();

    // player
    if (!(this.status === "over")) this.drawPlayer(c);

    // particles
    for (const p of this.particles) {
      c.globalAlpha = 1 - p.life / p.max;
      c.fillStyle = p.color;
      c.beginPath();
      c.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;

    // popups
    c.font = "800 18px Orbitron, sans-serif";
    c.textAlign = "center";
    for (const p of this.popups) {
      c.globalAlpha = 1 - p.life / 0.8;
      c.fillStyle = "#fde047";
      c.fillText(p.text, p.x, p.y);
    }
    c.globalAlpha = 1;

    // night tint overlay for vignette
    const vg = c.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, W * 0.65);
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(1, "rgba(0,0,0,0.28)");
    c.fillStyle = vg;
    c.fillRect(-20, -20, W + 40, H + 40);

    // HUD
    this.drawHud(c);

    if (this.flash > 0) {
      c.fillStyle = `rgba(255,255,255,${this.flash * 0.6})`;
      c.fillRect(-20, -20, W + 40, H + 40);
    }
    c.restore();
  }

  mountains(c: CanvasRenderingContext2D, par: number, base: number, amp: number, color: string, freq: number) {
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(-10, GROUND);
    const off = this.scroll * par;
    for (let x = -10; x <= W + 10; x += 10) {
      const wx = x + off;
      const y = base - (Math.sin(wx * freq) * 0.5 + 0.5) * amp - (Math.sin(wx * freq * 2.7 + 1) * 0.5 + 0.5) * amp * 0.35;
      c.lineTo(x, y);
    }
    c.lineTo(W + 10, GROUND);
    c.closePath();
    c.fill();
  }

  drawObstacle(c: CanvasRenderingContext2D, o: Obstacle) {
    if (o.kind === "cactus") {
      const n = o.n || 1;
      for (let i = 0; i < n; i++) {
        const w = n === 1 ? o.w : 26;
        const h = n === 1 ? o.h : o.h * (i === 0 ? 1 : 0.75);
        const x = o.x + i * 36;
        c.fillStyle = "#15803d";
        c.beginPath();
        c.roundRect(x, GROUND - h, w, h, 10);
        c.fill();
        // arms
        c.fillRect(x - 10, GROUND - h * 0.65, 12, 8);
        c.beginPath();
        c.roundRect(x - 12, GROUND - h * 0.65 - 18, 8, 26, 4);
        c.fill();
        c.fillRect(x + w - 2, GROUND - h * 0.5, 12, 8);
        c.beginPath();
        c.roundRect(x + w + 6, GROUND - h * 0.5 - 16, 8, 24, 4);
        c.fill();
        c.fillStyle = "#4ade80";
        c.fillRect(x + w * 0.3, GROUND - h + 8, 3, h - 14);
      }
    } else if (o.kind === "rock") {
      c.fillStyle = "#64748b";
      c.beginPath();
      c.moveTo(o.x, GROUND);
      c.quadraticCurveTo(o.x + 2, o.y + 8, o.x + o.w * 0.35, o.y);
      c.quadraticCurveTo(o.x + o.w * 0.75, o.y - 4, o.x + o.w, GROUND);
      c.closePath();
      c.fill();
      c.fillStyle = "#94a3b8";
      c.beginPath();
      c.ellipse(o.x + o.w * 0.4, o.y + 10, o.w * 0.18, 5, -0.4, 0, Math.PI * 2);
      c.fill();
    } else {
      const flap = Math.sin(this.time * 18);
      const cx = o.x + o.w / 2;
      const cy = o.y + o.h / 2;
      c.fillStyle = "#e11d48";
      c.beginPath();
      c.ellipse(cx, cy, 20, 10, 0, 0, Math.PI * 2);
      c.fill();
      // head
      c.beginPath();
      c.arc(cx - 18, cy - 3, 8, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#fbbf24";
      c.beginPath();
      c.moveTo(cx - 25, cy - 4);
      c.lineTo(cx - 36, cy);
      c.lineTo(cx - 25, cy + 1);
      c.fill();
      c.fillStyle = "#fff";
      c.beginPath();
      c.arc(cx - 20, cy - 5, 2.5, 0, Math.PI * 2);
      c.fill();
      // wing
      c.fillStyle = "#be123c";
      c.beginPath();
      c.moveTo(cx - 6, cy - 2);
      c.lineTo(cx + 8, cy - 2);
      c.lineTo(cx + 2, cy - 2 - flap * 22);
      c.closePath();
      c.fill();
      // tail
      c.fillStyle = "#e11d48";
      c.beginPath();
      c.moveTo(cx + 18, cy);
      c.lineTo(cx + 32, cy - 6);
      c.lineTo(cx + 32, cy + 6);
      c.fill();
    }
  }

  drawPlayer(c: CanvasRenderingContext2D) {
    const air = this.y > 0;
    const duck = this.ducking && !air;
    const feet = GROUND - this.y;
    const cx = 110;
    const t = this.runPhase;
    const hipY = feet - (duck ? 14 : 24);
    const torsoTop = hipY - (duck ? 20 : 26);
    const lean = duck ? 12 : air ? 4 : 2;

    c.lineCap = "round";
    c.lineJoin = "round";

    // back arm & leg
    const leg = (phase: number, color: string) => {
      let a = Math.sin(t + phase) * 0.9;
      if (air) a = phase === 0 ? 0.9 : -0.5;
      if (duck) a *= 0.7;
      const L = duck ? 14 : 24;
      const kx = cx + Math.sin(a) * L;
      const ky = hipY + Math.cos(a) * L * (air ? 0.85 : 1);
      c.strokeStyle = color;
      c.lineWidth = 8;
      c.beginPath();
      c.moveTo(cx, hipY);
      c.lineTo(kx, Math.min(ky, feet));
      c.stroke();
      c.fillStyle = "#111827";
      c.beginPath();
      c.ellipse(kx + 4, Math.min(ky, feet) , 8, 4, 0, 0, Math.PI * 2);
      c.fill();
    };
    const arm = (phase: number, color: string) => {
      let a = Math.sin(t + phase) * 1.0;
      if (air) a = phase === 0 ? -2.2 : -1.6;
      const sx = cx + lean * 0.6;
      const sy = torsoTop + 8;
      c.strokeStyle = color;
      c.lineWidth = 6;
      c.beginPath();
      c.moveTo(sx, sy);
      c.lineTo(sx + Math.sin(a) * 18, sy + Math.cos(a) * 16 + (duck ? 2 : 0));
      c.stroke();
    };

    arm(Math.PI, "#d97706");
    leg(Math.PI, "#1e3a8a");

    // torso (shirt)
    c.fillStyle = "#ef4444";
    c.beginPath();
    c.roundRect(cx - 12 + lean * 0.3, torsoTop, 24, hipY - torsoTop + 4, 8);
    c.fill();
    c.fillStyle = "#fde047";
    c.fillRect(cx - 12 + lean * 0.3, torsoTop + 12, 24, 4);

    leg(0, "#2563eb");

    // head
    const hx = cx + lean;
    const hy = torsoTop - 12;
    c.fillStyle = "#f5c08a";
    c.beginPath();
    c.arc(hx, hy, 13, 0, Math.PI * 2);
    c.fill();
    // hair
    c.fillStyle = "#1f2937";
    c.beginPath();
    c.arc(hx - 1, hy - 2, 13, Math.PI * 1.05, Math.PI * 2.05);
    c.fill();
    // headband
    c.fillStyle = "#fde047";
    c.fillRect(hx - 13, hy - 5, 26, 4);
    c.strokeStyle = "#fde047";
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(hx - 13, hy - 3);
    c.lineTo(hx - 24, hy - 3 + Math.sin(this.time * 14) * 3 + 3);
    c.stroke();
    // eye
    c.fillStyle = "#111827";
    c.beginPath();
    c.arc(hx + 5, hy + 1, 2, 0, Math.PI * 2);
    c.fill();
    // smile
    c.strokeStyle = "#9a3412";
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(hx + 5, hy + 5, 3, 0.1, Math.PI - 0.3);
    c.stroke();

    arm(0, "#f59e0b");
  }

  drawHud(c: CanvasRenderingContext2D) {
    c.textBaseline = "alphabetic";
    c.textAlign = "right";
    c.font = "900 26px Orbitron, sans-serif";
    c.fillStyle = "rgba(0,0,0,0.35)";
    c.fillText(String(this.score).padStart(5, "0"), W - 18, 43);
    c.fillStyle = "#fff";
    c.fillText(String(this.score).padStart(5, "0"), W - 20, 41);
    c.font = "700 13px Orbitron, sans-serif";
    c.fillStyle = "rgba(255,255,255,0.85)";
    c.fillText("HI " + String(Math.max(this.best, this.status === "playing" ? 0 : this.best)).padStart(5, "0"), W - 20, 62);

    // coins
    c.textAlign = "left";
    c.fillStyle = "#f59e0b";
    c.beginPath();
    c.arc(30, 34, 11, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#fde047";
    c.beginPath();
    c.arc(30, 34, 7.5, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#fff";
    c.font = "900 22px Orbitron, sans-serif";
    c.fillText("x " + this.coinCount, 48, 42);

    // speed bar
    const sp = (this.speed - 380) / (920 - 380);
    c.fillStyle = "rgba(255,255,255,0.25)";
    c.fillRect(20, 58, 110, 6);
    c.fillStyle = mix([74, 222, 128], [239, 68, 68], sp);
    c.fillRect(20, 58, 110 * Math.max(0.05, sp), 6);
  }
}
