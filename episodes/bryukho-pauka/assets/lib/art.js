/* Брюхо паука — shared drawing kit. Everything is a pure function of time. */
(function () {
  const C = {
    void: "#0d0b18",
    rockDeep: "#17132a",
    rock: "#241d3c",
    rockMid: "#342a52",
    rockLight: "#4a3d6e",
    mist: "#6a5a8e",
    amber: "#ffb04a",
    amberHot: "#ffd98a",
    amberDeep: "#e07a26",
    rust: "#8c4a28",
    rustMid: "#a95b30",
    rustLight: "#d0844a",
    rustDark: "#5a2e1b",
    iron: "#2b2235",
    skin: "#d99a6c",
    skinShade: "#b27552",
    hair: "#1b1424",
    scarf: "#b4422c",
    scarfDark: "#82301f",
    coat: "#2e2a3d",
    cream: "#f3e6cf",
    red: "#c4482d",
  };

  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const smooth = (k) => {
    k = clamp(k, 0, 1);
    return k * k * (3 - 2 * k);
  };
  const ease = {
    inOut: (k) => {
      k = clamp(k, 0, 1);
      return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    },
    out: (k) => 1 - Math.pow(1 - clamp(k, 0, 1), 3),
    in: (k) => Math.pow(clamp(k, 0, 1), 3),
    out4: (k) => 1 - Math.pow(1 - clamp(k, 0, 1), 4),
  };
  /** keyframed value: keys = [[t, v], ...], eased in-out between keys */
  function key(keys, t, fn) {
    fn = fn || ease.inOut;
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
      if (t < keys[i][0]) {
        const [t0, v0] = keys[i - 1];
        const [t1, v1] = keys[i];
        const k = fn((t - t0) / (t1 - t0));
        if (Array.isArray(v0)) return v0.map((x, j) => lerp(x, v1[j], k));
        return lerp(v0, v1, k);
      }
    }
    return keys[keys.length - 1][1];
  }
  /** global heartbeat pulse (60 bpm, beat on whole seconds), 0..1 */
  function pulse(globalT, stopAt) {
    if (stopAt !== undefined && globalT > stopAt) return 0;
    const f = globalT - Math.floor(globalT);
    return Math.exp(-f * 7) * (f < 0 ? 0 : 1);
  }

  function hex(c, a) {
    const n = parseInt(c.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }
  function vGrad(ctx, y0, y1, stops) {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    stops.forEach(([o, c]) => g.addColorStop(o, c));
    return g;
  }
  function glow(ctx, x, y, r, color, a) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, hex(color, a));
    g.addColorStop(0.35, hex(color, a * 0.45));
    g.addColorStop(1, hex(color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function vignette(ctx, W, H, a) {
    const g = ctx.createRadialGradient(W / 2, H * 0.48, H * 0.25, W / 2, H * 0.5, H * 0.75);
    g.addColorStop(0, "rgba(8,6,16,0)");
    g.addColorStop(1, `rgba(8,6,16,${a})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  /** drifting dust motes, deterministic in t */
  function dust(ctx, t, o) {
    const r = rng(o.seed || 7);
    const n = o.n || 80;
    const W = o.w || 1080,
      H = o.h || 1920;
    for (let i = 0; i < n; i++) {
      const bx = r() * W,
        by = r() * H,
        sp = 8 + r() * 30,
        sz = 1 + r() * (o.size || 3),
        ph = r() * 6.28,
        al = 0.15 + r() * 0.55;
      const x = (bx + Math.sin(t * 0.4 + ph) * 30 + (o.dx || 0) * t + W * 4) % W;
      const y = (by + (o.dy !== undefined ? o.dy : sp) * t + H * 4) % H;
      let a = al * (o.alpha || 1);
      if (o.lightX !== undefined) {
        const d = Math.hypot(x - o.lightX, y - o.lightY);
        a *= clamp(1.4 - d / (o.lightR || 600), 0, 1);
      }
      if (a <= 0.01) continue;
      ctx.fillStyle = hex(o.color || C.amberHot, a);
      ctx.beginPath();
      ctx.arc(x, y, sz, 0, 6.283);
      ctx.fill();
    }
  }
  function mistBand(ctx, W, y, h, color, a) {
    ctx.fillStyle = vGrad(ctx, y - h, y + h, [
      [0, hex(color, 0)],
      [0.5, hex(color, a)],
      [1, hex(color, 0)],
    ]);
    ctx.fillRect(0, y - h, W, h * 2);
  }
  /** jagged rock silhouette band; top edge if dir=-1 hangs from ceiling */
  function rockEdge(ctx, W, y, amp, seed, color, dir, offset) {
    const r = rng(seed);
    const pts = [];
    const step = 40;
    const off = offset || 0;
    const n = Math.ceil(W / step) + 4;
    const vals = [];
    for (let i = 0; i < 400; i++) vals.push(r());
    ctx.fillStyle = color;
    ctx.beginPath();
    const base = dir < 0 ? y - 3000 : y + 3000;
    ctx.moveTo(-step * 2, base);
    for (let i = -2; i < n; i++) {
      const gi = i + Math.floor(off / step);
      const v = vals[((gi % 400) + 400) % 400];
      const x = i * step - (off % step);
      pts.push([x, y + dir * v * amp]);
      ctx.lineTo(x, y + dir * v * amp);
    }
    ctx.lineTo(W + step * 2, base);
    ctx.closePath();
    ctx.fill();
  }

  /* ---------------- the Spider (side view, facing right) --------------- */
  function legPose(i, phase, near) {
    const base = [470, 210, -130, -420][i] + (near ? 0 : 70);
    const off = [0, 0.5, 0.25, 0.75][i] + (near ? 0 : 0.5);
    const stride = 220;
    const p = (((phase + off) % 1) + 1) % 1;
    if (p < 0.25) {
      const k = p / 0.25;
      return [base + stride * (-0.5 + ease.inOut(k)), -Math.sin(Math.PI * k) * 110];
    }
    const k = (p - 0.25) / 0.75;
    return [base + stride * (0.5 - k), 0];
  }
  const gyLift = (f) => f[2] || 0;
  function drawLeg(ctx, hip, foot, s, near, o) {
    const kx = hip[0] + (foot[0] - hip[0]) * 0.4;
    const ky = Math.min(hip[1], foot[1]) - 400 * s - gyLift(foot) * 0.25;
    const dark = near ? C.rustDark : "#3b2a3c";
    const mid = near ? C.rust : "#4d3546";
    const lite = near ? C.rustLight : "#6b4a55";
    // upper segment
    ctx.lineCap = "round";
    ctx.strokeStyle = dark;
    ctx.lineWidth = 46 * s;
    ctx.beginPath();
    ctx.moveTo(hip[0], hip[1]);
    ctx.lineTo(kx, ky);
    ctx.stroke();
    ctx.strokeStyle = mid;
    ctx.lineWidth = 32 * s;
    ctx.stroke();
    // lower segment, tapered
    const ang = Math.atan2(foot[1] - ky, foot[0] - kx);
    const nx = -Math.sin(ang),
      ny = Math.cos(ang);
    ctx.fillStyle = mid;
    ctx.beginPath();
    ctx.moveTo(kx + nx * 22 * s, ky + ny * 22 * s);
    ctx.lineTo(foot[0] + nx * 5 * s, foot[1] + ny * 5 * s);
    ctx.lineTo(foot[0] - nx * 5 * s, foot[1] - ny * 5 * s);
    ctx.lineTo(kx - nx * 22 * s, ky - ny * 22 * s);
    ctx.closePath();
    ctx.fill();
    // rim light on top edge
    ctx.strokeStyle = hex(lite, near ? 0.9 : 0.5);
    ctx.lineWidth = 4 * s;
    ctx.beginPath();
    ctx.moveTo(kx + nx * -20 * s, ky + ny * -20 * s);
    ctx.lineTo(foot[0] - nx * 5 * s, foot[1] - ny * 5 * s);
    ctx.stroke();
    // piston rod
    ctx.strokeStyle = hex("#d8c7a8", near ? 0.55 : 0.25);
    ctx.lineWidth = 6 * s;
    ctx.beginPath();
    ctx.moveTo(lerp(hip[0], kx, 0.25), lerp(hip[1], ky, 0.25) + 18 * s);
    ctx.lineTo(lerp(kx, foot[0], 0.3), lerp(ky, foot[1], 0.3));
    ctx.stroke();
    // knee joint
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.arc(kx, ky, 30 * s, 0, 6.283);
    ctx.fill();
    ctx.fillStyle = mid;
    ctx.beginPath();
    ctx.arc(kx, ky, 20 * s, 0, 6.283);
    ctx.fill();
    ctx.fillStyle = hex(C.amberHot, near ? 0.8 : 0.3);
    ctx.beginPath();
    ctx.arc(kx, ky, 6 * s, 0, 6.283);
    ctx.fill();
    if (o && o.label && near) {
      ctx.fillStyle = hex(C.cream, 0.85);
      ctx.font = `700 ${40 * s}px Oswald`;
      ctx.textAlign = "center";
      ctx.fillText(o.label, lerp(kx, foot[0], 0.35) + 34 * s, lerp(ky, foot[1], 0.35));
    }
    return [kx, ky];
  }
  /**
   * x, gy: body origin (between thorax and abdomen) and ground line.
   * o: { phase, eyes (0..1), windows (0..1), drill (rotation t), lightDim, labels }
   */
  function spider(ctx, x, gy, s, o) {
    o = o || {};
    const phase = o.phase || 0;
    const bob = Math.sin(phase * Math.PI * 4) * 6 * s;
    const by = gy - 420 * s + bob;
    const hips = [
      [x + 170 * s, by + 40 * s],
      [x + 80 * s, by + 55 * s],
      [x - 30 * s, by + 60 * s],
      [x - 130 * s, by + 55 * s],
    ];
    const feet = (near) =>
      hips.map((h, i) => {
        const [fx, fy] = legPose(i, phase, near);
        return [x + fx * s, gy + fy * s];
      });
    // far legs
    const ff = feet(false);
    hips.forEach((h, i) => drawLeg(ctx, [h[0] + 30 * s, h[1] - 20 * s], ff[i], s * 0.92, false));
    // abdomen
    const ax = x - 300 * s,
      ay = by - 70 * s;
    ctx.fillStyle = C.rustDark;
    ctx.beginPath();
    ctx.ellipse(ax, ay + 10 * s, 330 * s, 215 * s, -0.08, 0, 6.283);
    ctx.fill();
    ctx.fillStyle = C.rust;
    ctx.beginPath();
    ctx.ellipse(ax, ay, 320 * s, 200 * s, -0.08, 0, 6.283);
    ctx.fill();
    // top plates
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(ax, ay, 320 * s, 200 * s, -0.08, 0, 6.283);
    ctx.clip();
    ctx.fillStyle = C.rustMid;
    ctx.beginPath();
    ctx.ellipse(ax + 20 * s, ay - 70 * s, 290 * s, 130 * s, -0.08, 0, 6.283);
    ctx.fill();
    ctx.strokeStyle = hex(C.rustDark, 0.8);
    ctx.lineWidth = 5 * s;
    for (let k = -3; k <= 3; k++) {
      ctx.beginPath();
      ctx.ellipse(ax + k * 85 * s, ay, 40 * s, 240 * s, 0, 0, 6.283);
      ctx.stroke();
    }
    // underside shade
    ctx.fillStyle = hex("#1a0f14", 0.45);
    ctx.fillRect(ax - 400 * s, ay + 80 * s, 800 * s, 200 * s);
    // windows: rows of lit portholes (the 580 live here)
    const r = rng(58);
    const win = o.windows === undefined ? 1 : o.windows;
    for (let row = 0; row < 3; row++) {
      for (let c = 0; c < 9; c++) {
        const wx = ax - 240 * s + c * 58 * s + row * 18 * s;
        const wy = ay - 40 * s + row * 52 * s;
        const lit = r() < 0.78;
        const flick = 0.75 + 0.25 * Math.sin((o.t || 0) * 3 + c * 1.7 + row);
        ctx.fillStyle = "#1a1018";
        ctx.beginPath();
        ctx.arc(wx, wy, 13 * s, 0, 6.283);
        ctx.fill();
        if (lit && win > 0) {
          ctx.fillStyle = hex(C.amber, win * flick);
          ctx.beginPath();
          ctx.arc(wx, wy, 9 * s, 0, 6.283);
          ctx.fill();
          if (o.people && (c + row) % 2 === 0) {
            ctx.fillStyle = "#2a1610";
            ctx.beginPath();
            ctx.arc(wx + 1.5 * s, wy - 1.5 * s, 2.6 * s, 0, 6.283);
            ctx.fill();
            ctx.fillRect(wx - 2 * s, wy + 1 * s, 7 * s, 8 * s);
          }
        }
      }
    }
    // rivets
    ctx.fillStyle = hex(C.rustLight, 0.6);
    for (let k = 0; k < 26; k++) {
      const a = -2.9 + k * 0.11;
      ctx.beginPath();
      ctx.arc(ax + Math.cos(a) * 300 * s, ay + Math.sin(a) * 185 * s, 4 * s, 0, 6.283);
      ctx.fill();
    }
    ctx.restore();
    // rim light top
    ctx.strokeStyle = hex(C.rustLight, 0.9);
    ctx.lineWidth = 6 * s;
    ctx.beginPath();
    ctx.ellipse(ax, ay, 320 * s, 200 * s, -0.08, 3.6, 5.9);
    ctx.stroke();
    // chimneys / vents on top
    ctx.fillStyle = C.rustDark;
    [
      [-140, 70],
      [-60, 100],
      [40, 60],
    ].forEach(([dx, h]) => {
      ctx.fillRect(
        ax + dx * s,
        ay - 200 * s - h * s + Math.abs(dx) * 0.25 * s,
        22 * s,
        h * s + 20 * s,
      );
    });
    // thorax
    const tx = x + 90 * s,
      ty = by - 20 * s;
    ctx.fillStyle = C.rustDark;
    ctx.beginPath();
    ctx.ellipse(tx, ty + 8 * s, 190 * s, 125 * s, 0.05, 0, 6.283);
    ctx.fill();
    ctx.fillStyle = C.rustMid;
    ctx.beginPath();
    ctx.ellipse(tx, ty, 180 * s, 115 * s, 0.05, 0, 6.283);
    ctx.fill();
    ctx.strokeStyle = hex(C.rustLight, 0.9);
    ctx.lineWidth = 6 * s;
    ctx.beginPath();
    ctx.ellipse(tx, ty, 180 * s, 115 * s, 0.05, 3.8, 5.8);
    ctx.stroke();
    // drill head
    const dxp = tx + 170 * s,
      dyp = ty + 10 * s;
    const len = 260 * s;
    ctx.fillStyle = "#6e6a74";
    ctx.beginPath();
    ctx.moveTo(dxp, dyp - 95 * s);
    ctx.lineTo(dxp + len, dyp + 10 * s);
    ctx.lineTo(dxp, dyp + 105 * s);
    ctx.closePath();
    ctx.fill();
    ctx.save();
    ctx.clip();
    const rot = ((o.drill || 0) * 2.5) % 1;
    ctx.strokeStyle = "#3a3640";
    ctx.lineWidth = 14 * s;
    for (let k = -1; k < 7; k++) {
      const px = dxp + (k + rot) * 44 * s;
      ctx.beginPath();
      ctx.moveTo(px, dyp - 120 * s);
      ctx.lineTo(px + 40 * s, dyp + 130 * s);
      ctx.stroke();
    }
    ctx.fillStyle = hex("#ffffff", 0.18);
    ctx.fillRect(dxp, dyp - 100 * s, len, 40 * s);
    ctx.restore();
    // drill collar
    ctx.fillStyle = C.iron;
    ctx.fillRect(dxp - 20 * s, dyp - 110 * s, 34 * s, 220 * s);
    // eyes
    const eyes = o.eyes === undefined ? 1 : o.eyes;
    [
      [tx + 90 * s, ty - 60 * s, 18],
      [tx + 130 * s, ty - 40 * s, 14],
      [tx + 50 * s, ty - 72 * s, 11],
    ].forEach(([ex, ey, er]) => {
      ctx.fillStyle = "#140c12";
      ctx.beginPath();
      ctx.arc(ex, ey, er * 1.35 * s, 0, 6.283);
      ctx.fill();
      if (eyes > 0) {
        glow(ctx, ex, ey, er * 7 * s, C.amber, 0.55 * eyes);
        ctx.fillStyle = hex(C.amberHot, eyes);
        ctx.beginPath();
        ctx.arc(ex, ey, er * s, 0, 6.283);
        ctx.fill();
      }
    });
    // near legs
    const nf = feet(true);
    const knees = hips.map((h, i) =>
      drawLeg(ctx, h, nf[i], s, true, o.labels ? { label: String(i * 2 + 1) } : null),
    );
    return {
      hips,
      feet: nf,
      knees,
      abdomen: [ax, ay],
      thorax: [tx, ty],
      drill: [dxp + len, dyp + 10 * s],
    };
  }

  /* ---------------- Тая (close-up bust) ---------------- */
  function girl(ctx, cx, cy, s, o) {
    o = o || {};
    const look = o.lookUp || 0;
    const tilt = -look * 0.12 + (o.tilt || 0);
    const blink = o.blink || 0;
    const light = o.light === undefined ? 1 : o.light;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(s, s);
    // coat / shoulders
    ctx.fillStyle = C.coat;
    ctx.beginPath();
    ctx.moveTo(-330, 520);
    ctx.quadraticCurveTo(-300, 190, -40, 150);
    ctx.lineTo(40, 150);
    ctx.quadraticCurveTo(300, 190, 330, 520);
    ctx.closePath();
    ctx.fill();
    ctx.rotate(tilt);
    // neck
    ctx.fillStyle = C.skinShade;
    ctx.fillRect(-45, 40, 90, 120);
    // face
    ctx.fillStyle = C.skin;
    ctx.beginPath();
    ctx.moveTo(-120, -60);
    ctx.quadraticCurveTo(-125, 90, -40, 140);
    ctx.quadraticCurveTo(0, 160, 40, 140);
    ctx.quadraticCurveTo(125, 90, 120, -60);
    ctx.quadraticCurveTo(0, -150, -120, -60);
    ctx.fill();
    // shade side away from lamp
    ctx.fillStyle = hex(C.skinShade, 0.55 + 0.35 * (1 - light));
    ctx.beginPath();
    ctx.moveTo(30, 150);
    ctx.quadraticCurveTo(125, 90, 120, -60);
    ctx.lineTo(70, -60);
    ctx.quadraticCurveTo(90, 60, 30, 150);
    ctx.fill();
    // ears
    ctx.fillStyle = C.skinShade;
    ctx.beginPath();
    ctx.ellipse(-122, 10, 18, 30, 0, 0, 6.283);
    ctx.ellipse(122, 10, 18, 30, 0, 0, 6.283);
    ctx.fill();
    // eyes
    const ey = 10 - look * 4;
    [-52, 52].forEach((ex) => {
      ctx.fillStyle = "#f4eadb";
      ctx.beginPath();
      ctx.ellipse(ex, ey, 24, 17 * (1 - blink), 0, 0, 6.283);
      ctx.fill();
      if (blink < 0.8) {
        ctx.fillStyle = "#2a1a14";
        ctx.beginPath();
        ctx.arc(ex + 2, ey - look * 7, 12 * (1 - blink * 0.5), 0, 6.283);
        ctx.fill();
        ctx.fillStyle = hex(C.amberHot, 0.9 * light);
        ctx.beginPath();
        ctx.arc(ex - 3, ey - 4 - look * 7, 4, 0, 6.283);
        ctx.fill();
      }
      ctx.strokeStyle = "#3a2420";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(ex, ey, 25, 18 * (1 - blink) + 0.5, 0, 3.4, 6.0);
      ctx.stroke();
    });
    // brows
    ctx.strokeStyle = C.hair;
    ctx.lineWidth = 8;
    ctx.lineCap = "round";
    [-52, 52].forEach((ex) => {
      ctx.beginPath();
      ctx.moveTo(ex - 22, -26 - look * 8 + (ex < 0 ? 4 : 0));
      ctx.lineTo(ex + 22, -30 - look * 8 + (ex > 0 ? 4 : 0));
      ctx.stroke();
    });
    // nose
    ctx.strokeStyle = C.skinShade;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(4, 30);
    ctx.quadraticCurveTo(14, 60, 0, 66);
    ctx.stroke();
    // mouth
    ctx.strokeStyle = "#7a3a2c";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-18, 98);
    ctx.quadraticCurveTo(0, 94 + (o.mouth || 0) * 8, 18, 98);
    ctx.stroke();
    // hair
    ctx.fillStyle = C.hair;
    ctx.beginPath();
    ctx.moveTo(-138, 40);
    ctx.lineTo(-150, -40);
    ctx.lineTo(-130, -120);
    ctx.lineTo(-80, -170);
    ctx.lineTo(-10, -190);
    ctx.lineTo(70, -175);
    ctx.lineTo(130, -130);
    ctx.lineTo(152, -50);
    ctx.lineTo(140, 40);
    ctx.lineTo(118, -30);
    ctx.lineTo(96, -64);
    ctx.lineTo(70, -40);
    ctx.lineTo(56, -78);
    ctx.lineTo(28, -50);
    ctx.lineTo(8, -84);
    ctx.lineTo(-20, -48);
    ctx.lineTo(-46, -82);
    ctx.lineTo(-70, -44);
    ctx.lineTo(-96, -70);
    ctx.lineTo(-118, -26);
    ctx.closePath();
    ctx.fill();
    // goggles on forehead
    ctx.fillStyle = "#3d2a22";
    ctx.fillRect(-150, -112, 300, 26);
    [-58, 58].forEach((gx) => {
      ctx.fillStyle = "#7a5a3a";
      ctx.beginPath();
      ctx.arc(gx, -100, 50, 0, 6.283);
      ctx.fill();
      ctx.fillStyle = "#2b2a3c";
      ctx.beginPath();
      ctx.arc(gx, -100, 38, 0, 6.283);
      ctx.fill();
      ctx.fillStyle = hex(C.amberHot, 0.65 * light);
      ctx.beginPath();
      ctx.ellipse(gx - 12, -112, 14, 8, -0.6, 0, 6.283);
      ctx.fill();
    });
    // crack on the left lens
    ctx.strokeStyle = hex("#e8e0d0", 0.7);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-58, -100);
    ctx.lineTo(-40, -126);
    ctx.moveTo(-58, -100);
    ctx.lineTo(-30, -92);
    ctx.moveTo(-58, -100);
    ctx.lineTo(-70, -72);
    ctx.stroke();
    ctx.restore();
    // scarf (not tilted)
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(s, s);
    ctx.fillStyle = C.scarfDark;
    ctx.beginPath();
    ctx.ellipse(0, 175, 175, 62, 0, 0, 6.283);
    ctx.fill();
    ctx.fillStyle = C.scarf;
    ctx.beginPath();
    ctx.ellipse(0, 160, 160, 50, 0, 0, 6.283);
    ctx.fill();
    ctx.strokeStyle = hex(C.scarfDark, 0.8);
    ctx.lineWidth = 6;
    for (let k = -3; k <= 3; k++) {
      ctx.beginPath();
      ctx.moveTo(k * 40, 120);
      ctx.lineTo(k * 46, 205);
      ctx.stroke();
    }
    ctx.fillStyle = C.scarf;
    ctx.beginPath();
    ctx.moveTo(60, 190);
    ctx.lineTo(120, 190);
    ctx.lineTo(110, 380);
    ctx.lineTo(70, 380);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /** small person silhouette, feet at (x,y), height h */
  function person(ctx, x, y, h, color, o) {
    o = o || {};
    const w = h * 0.26;
    const sway = o.sway || 0;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x + sway, y - h * 0.9, h * 0.1, 0, 6.283);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x - w / 2 + sway, y - h * 0.78);
    ctx.lineTo(x + w / 2 + sway, y - h * 0.78);
    ctx.lineTo(x + w * 0.6, y - h * 0.3);
    ctx.lineTo(x + w * 0.35, y);
    ctx.lineTo(x - w * 0.35, y);
    ctx.lineTo(x - w * 0.6, y - h * 0.3);
    ctx.closePath();
    ctx.fill();
    if (o.armUp) {
      ctx.strokeStyle = color;
      ctx.lineWidth = h * 0.07;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x + w * 0.4 + sway, y - h * 0.75);
      ctx.lineTo(x + w * 0.5 + sway, y - h * (0.75 + 0.35 * o.armUp));
      ctx.stroke();
    }
  }

  window.ART = {
    C,
    rng,
    clamp,
    lerp,
    smooth,
    ease,
    key,
    pulse,
    hex,
    vGrad,
    glow,
    vignette,
    dust,
    mistBand,
    rockEdge,
    spider,
    girl,
    person,
  };
})();
