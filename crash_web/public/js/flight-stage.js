/* Canvas port of FlightStage.gd — calm design, local mult drawing */

const MAX_M = 25;
const MILESTONES = [2, 3, 5, 10, 15, 25];
const TAU = Math.PI * 2;

export class FlightStage {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.reducedMotion = false;
    this.mult = 1;
    this.crashed = false;
    this.phase = 0; // 0 prep, 1 bet, 2 fly, 3 crash, 4 stopped
    this.countFrac = 1;
    this.countSecs = 0;
    this._disp = 1;
    this._t = 0;
    this._nextMs = 0;
    this._bannerText = "";
    this._bannerAge = 99;
    this._bannerGood = false;
    this._marks = [];
    this._tint = 0;
    this._stars = [];
    this._clouds = [];
    this._w = 0;
    this._h = 0;
    this.milestoneTexts = ["NICE!", "GREAT!", "AMAZING!", "INCREDIBLE!", "LEGENDARY!", "MAXIMUM!"];
    this.cashedPrefix = "CASHED OUT";
    this.onMilestone = null;
    this._buildWorld();
    this._resize();
    window.addEventListener("resize", () => this._resize());
  }

  _resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = this.canvas.getBoundingClientRect();
    this._w = Math.max(1, r.width);
    this._h = Math.max(1, r.height);
    this.canvas.width = this._w * dpr;
    this.canvas.height = this._h * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  _buildWorld() {
    this._stars = [];
    for (let i = 0; i < 80; i++) {
      this._stars.push({
        x: Math.random(),
        y: Math.random() * 0.88,
        r: 0.7 + Math.random() * 1.5,
        ph: Math.random() * TAU,
        sp: 0.6 + Math.random() * 2,
      });
    }
    this._clouds = [];
    for (let i = 0; i < 8; i++) {
      this._clouds.push({
        x: Math.random() * 1.4 - 0.2,
        y: 0.15 + Math.random() * 0.4,
        s: 0.7 + Math.random() * 1.1,
        sp: 0.01 + Math.random() * 0.02,
        a: 0.35 + Math.random() * 0.4,
      });
    }
  }

  setMult(m, isCrashed = false) {
    if (this.phase === 3 && this.crashed && !isCrashed) return;
    const was = this.crashed;
    this.mult = Math.max(1, m);
    this.crashed = isCrashed;
    if (this.crashed && !was) this._onCrash();
    if (!this.crashed) {
      while (this._nextMs < MILESTONES.length && this.mult >= MILESTONES[this._nextMs]) {
        this._bannerText = this.milestoneTexts[this._nextMs];
        this._bannerAge = 0;
        this._bannerGood = false;
        if (this.onMilestone) this.onMilestone(this._nextMs);
        this._nextMs++;
      }
    }
  }

  reset() {
    this.mult = 1;
    this.crashed = false;
    this._disp = 1;
    this._nextMs = 0;
    this._marks = [];
    this._bannerAge = 99;
    this._tint = 0;
  }

  setPhase(p) {
    this.phase = p;
  }

  setCountdown(frac, secs = 0) {
    this.countFrac = Math.max(0, Math.min(1, frac));
    this.countSecs = secs;
  }

  markCashout(m) {
    this._marks.push(m);
    this._bannerText = `${this.cashedPrefix} ${m.toFixed(2)}x`;
    this._bannerAge = 0;
    this._bannerGood = true;
  }

  banner(text) {
    this._bannerText = text;
    this._bannerAge = 0;
    this._bannerGood = false;
  }

  _onCrash() {
    this._bannerAge = 99;
  }

  _norm(m) {
    return Math.min(1, Math.max(0, Math.log(Math.max(m, 1)) / Math.log(MAX_M)));
  }

  _posFor(m) {
    const t = Math.pow(this._norm(m), 0.82);
    return {
      x: this._w * (0.09 + 0.8 * t),
      y: this._h * (0.76 - 0.56 * t),
    };
  }

  tick(dt) {
    this._t += dt;
    // smooth display mult
    const target = this.crashed ? this.mult : this.mult;
    this._disp += (target - this._disp) * Math.min(1, dt * 7);
    if (this.crashed) {
      this._tint = Math.min(1, this._tint + dt / 0.5);
    } else {
      this._tint = Math.max(0, this._tint - dt * 2);
    }
    if (this._bannerAge < 10) this._bannerAge += dt;
    this.draw();
  }

  draw() {
    const ctx = this.ctx;
    const w = this._w;
    const h = this._h;
    if (w < 10 || h < 10) return;

    // sky gradient by altitude
    const skyT = this._norm(this._disp);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    if (skyT < 0.3) {
      g.addColorStop(0, "#1a66eb");
      g.addColorStop(1, "#99d9ff");
    } else if (skyT < 0.62) {
      const k = (skyT - 0.3) / 0.32;
      g.addColorStop(0, lerpC("#1a66eb", "#0a0d38", k));
      g.addColorStop(1, lerpC("#99d9ff", "#572688", k));
    } else {
      const k = (skyT - 0.62) / 0.38;
      g.addColorStop(0, lerpC("#0a0d38", "#01020a", k));
      g.addColorStop(1, lerpC("#572688", "#0d0d33", k));
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // stars
    const starA = Math.min(1, Math.max(0, (skyT - 0.35) * 2));
    if (starA > 0.02) {
      for (const s of this._stars) {
        let tw = 0.75;
        if (!this.reducedMotion) tw = 0.75 + 0.25 * Math.sin(this._t * s.sp * 0.5 + s.ph);
        ctx.beginPath();
        ctx.fillStyle = `rgba(184,199,230,${0.35 * starA * tw})`;
        ctx.arc(s.x * w, s.y * h, s.r, 0, TAU);
        ctx.fill();
      }
    }

    // clouds (low altitude)
    const cloudA = Math.max(0, 1 - skyT * 2.2);
    if (cloudA > 0.02) {
      for (const c of this._clouds) {
        const x = ((c.x + this._t * c.sp) % 1.4) * w;
        const y = c.y * h * 0.5;
        ctx.fillStyle = `rgba(255,255,255,${c.a * cloudA * 0.5})`;
        blob(ctx, x, y, 40 * c.s);
        blob(ctx, x + 30 * c.s, y + 8, 28 * c.s);
        blob(ctx, x - 25 * c.s, y + 6, 24 * c.s);
      }
    }

    // ground / mountains
    const groundY = h * (0.82 + 0.1 * skyT);
    ctx.fillStyle = `rgba(20,35,60,${0.9 - skyT * 0.5})`;
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, groundY);
    for (let i = 0; i <= 12; i++) {
      const x = (i / 12) * w;
      const yy = groundY - Math.sin(i * 0.9 + 1) * 28 * (1 - skyT);
      ctx.lineTo(x, yy);
    }
    ctx.lineTo(w, h);
    ctx.fill();

    // flight path ribbon
    if (this._disp > 1.006 && this.phase !== 0 && this.phase !== 1) {
      const pts = [];
      const steps = 48;
      const top = Math.max(this._disp, 1.0001);
      for (let i = 0; i <= steps; i++) {
        const s = i / steps;
        const m = Math.pow(top, s);
        pts.push(this._posFor(m));
      }
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      // wide glow
      ctx.strokeStyle = "rgba(91,200,240,0.12)";
      ctx.lineWidth = 18;
      strokePts(ctx, pts);
      ctx.strokeStyle = "rgba(91,200,240,0.35)";
      ctx.lineWidth = 6;
      strokePts(ctx, pts);
      ctx.strokeStyle = "rgba(180,230,255,0.85)";
      ctx.lineWidth = 2.5;
      strokePts(ctx, pts);
    }

    // cashout marks
    for (const m of this._marks) {
      const p = this._posFor(m);
      ctx.fillStyle = "rgba(95,201,176,0.35)";
      ctx.beginPath();
      ctx.arc(p.x, p.y, 14, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#5FC9B0";
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, TAU);
      ctx.fill();
    }

    // plane
    if (!this.crashed) {
      const p = this._posFor(this._disp);
      const ang = -0.35 + this._norm(this._disp) * 0.5;
      drawPlane(ctx, p.x, p.y, ang, Math.min(w, h) / 360);
    }

    // crash overlay
    if (this._tint > 0.005) {
      ctx.fillStyle = `rgba(23,26,31,${0.62 * this._tint})`;
      ctx.fillRect(0, 0, w, h);
    }

    // multiplier
    const txt = (this.crashed ? this.mult : this._disp).toFixed(2) + "x";
    let col = "rgba(191,217,242,0.55)";
    if (this.crashed) col = "#8C9AAE";
    else if (this.phase === 2) col = "#9FE8FF";
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const fit = Math.min(w / 760, h / 360, 1.15);
    ctx.font = `bold ${Math.round(96 * fit)}px system-ui, sans-serif`;
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.fillText(txt, w * 0.5 + 2, h * 0.27 + 3);
    ctx.fillStyle = col;
    ctx.fillText(txt, w * 0.5, h * 0.27);
    ctx.restore();

    // banner
    if (this._bannerAge < 1.7 && this._bannerText) {
      const a = Math.max(0, Math.min(1, 1 - (this._bannerAge - 1.1) / 0.6));
      const s = 0.85 + 0.15 * Math.min(1, this._bannerAge / 0.3);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(w * 0.5, h * (0.5 + 0.02 * this._bannerAge));
      ctx.scale(s, s);
      ctx.font = "bold 30px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(0,0,0,0.4)";
      ctx.fillText(this._bannerText, 2, 3);
      ctx.fillStyle = this._bannerGood ? "#7FD8C8" : "#BFE6F5";
      ctx.fillText(this._bannerText, 0, 0);
      ctx.restore();
    }

    // countdown ring
    if (this.phase === 0 || this.phase === 1) {
      const ctr = { x: w * 0.5, y: h * 0.52 };
      const r = Math.min(w, h) * 0.11;
      ctx.strokeStyle = "rgba(255,255,255,0.1)";
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(ctr.x, ctr.y, r, 0, TAU);
      ctx.stroke();
      if (this.countFrac > 0.01) {
        const col =
          this.phase === 1
            ? lerpC("#8FB3E8", "#5BA8F0", this.countFrac)
            : "#5BA8F0";
        ctx.strokeStyle = col;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(ctr.x, ctr.y, r, -Math.PI / 2, -Math.PI / 2 + TAU * this.countFrac);
        ctx.stroke();
      }
      ctx.fillStyle = "rgba(255,255,255,0.92)";
      ctx.font = "bold 28px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(this.countSecs.toFixed(1), ctr.x, ctr.y);
    }
  }
}

function blob(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

function strokePts(ctx, pts) {
  if (pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.stroke();
}

function drawPlane(ctx, x, y, ang, sc) {
  sc = Math.max(0.8, Math.min(1.7, sc)) * 1.15;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  // glow
  ctx.fillStyle = "rgba(91,200,240,0.15)";
  ctx.beginPath();
  ctx.arc(0, 0, 28 * sc, 0, TAU);
  ctx.fill();
  // body
  ctx.fillStyle = "#e8f4ff";
  ctx.beginPath();
  ctx.moveTo(22 * sc, 0);
  ctx.lineTo(-12 * sc, -7 * sc);
  ctx.lineTo(-8 * sc, 0);
  ctx.lineTo(-12 * sc, 7 * sc);
  ctx.closePath();
  ctx.fill();
  // wing
  ctx.fillStyle = "#7ec8f0";
  ctx.beginPath();
  ctx.moveTo(4 * sc, 0);
  ctx.lineTo(-10 * sc, -16 * sc);
  ctx.lineTo(-6 * sc, 0);
  ctx.lineTo(-10 * sc, 16 * sc);
  ctx.closePath();
  ctx.fill();
  // exhaust
  ctx.strokeStyle = "rgba(91,200,240,0.5)";
  ctx.lineWidth = 3 * sc;
  ctx.beginPath();
  ctx.moveTo(-12 * sc, 0);
  ctx.lineTo(-28 * sc, 0);
  ctx.stroke();
  ctx.restore();
}

function lerpC(a, b, t) {
  const pa = hex(a);
  const pb = hex(b);
  const r = Math.round(pa[0] + (pb[0] - pa[0]) * t);
  const g = Math.round(pa[1] + (pb[1] - pa[1]) * t);
  const bl = Math.round(pa[2] + (pb[2] - pa[2]) * t);
  return `rgb(${r},${g},${bl})`;
}

function hex(h) {
  const s = h.replace("#", "");
  return [
    parseInt(s.slice(0, 2), 16),
    parseInt(s.slice(2, 4), 16),
    parseInt(s.slice(4, 6), 16),
  ];
}
