/*
 * Flipper Fever — table layout + pinball physics. No drawing, no DOM.
 *
 * Table space: 180×270 logical px, origin top-left, y down.
 * Ball vs line segments (with optional radius), circles (pop bumpers) and
 * tapered capsules (flippers, whose angular velocity is imparted on impact).
 * The world is integrated in SUBSTEPS per frame so the ball never moves more
 * than ~2 px per step (no tunnelling through 0-thickness walls).
 */
(function (root) {
  "use strict";

  var TW = 180;
  var TH = 270;
  var BALL_R = 4;
  var GRAVITY = 470;
  var SUBSTEPS = 10;
  var MAX_SPEED = 1050;
  var FLIP_UP_SPEED = 25; // rad/s
  var FLIP_DOWN_SPEED = 13;
  var FLIP_E = 0.32;
  var SHOOTER_X = 167;
  var PLUNGER_Y = 254;
  var PLUNGER_TRAVEL = 12;
  var BUMPER_KICK = 320;
  var SLING_KICK = 240;
  var LANES = [72, 90, 108];
  var BUMPERS = [
    { x: 68, y: 80, r: 9 },
    { x: 112, y: 80, r: 9 },
    { x: 90, y: 106, r: 9 },
  ];
  var SAUCER = { x: 24, y: 124 };
  var TARGET_Y = 150;
  var TARGET_X = [65, 75, 85, 95];
  var TARGET_W = 8;

  var HIT = { impact: 0, nx: 0, ny: 0, t: 0 };

  function makeSeg(x1, y1, x2, y2, o) {
    o = o || {};
    var dx = x2 - x1;
    var dy = y2 - y1;
    var l = Math.sqrt(dx * dx + dy * dy) || 1;
    return {
      x1: x1, y1: y1, x2: x2, y2: y2, dx: dx, dy: dy, l2: dx * dx + dy * dy || 1,
      nx: -dy / l, ny: dx / l,
      e: o.e == null ? 0.45 : o.e,
      rad: o.rad || 0,
      kind: o.kind || "wall",
      id: o.id == null ? -1 : o.id,
      oneWay: !!o.oneWay,
      on: true,
      style: o.style || "outer",
    };
  }

  function arcPoints(cx, cy, r, a0, a1, n) {
    var pts = [];
    for (var i = 0; i <= n; i++) {
      var a = a0 + ((a1 - a0) * i) / n;
      pts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    return pts;
  }

  /** Static layout. Shared by physics and rendering. */
  function layout() {
    var segs = [];
    var polys = []; // for drawing: { pts, style }
    function seg(x1, y1, x2, y2, o) {
      var s = makeSeg(x1, y1, x2, y2, o);
      segs.push(s);
      return s;
    }
    function poly(pts, o) {
      polys.push({ pts: pts, style: (o && o.style) || "outer" });
      for (var i = 0; i + 3 < pts.length; i += 2) seg(pts[i], pts[i + 1], pts[i + 2], pts[i + 3], o);
    }

    // Outer shell: left wall, domed top, right wall (outside of the shooter lane).
    // The left wall has a kink above the outlane so balls returning from the
    // orbit are fed into the inlane instead of draining.
    // The side walls have a soft, dead kink above each outlane so balls rolling
    // down the walls (orbit returns) are steered into the inlanes.
    poly([6, TH + 4, 6, 166], { e: 0.5, style: "outer" });
    poly([6, 166, 12, 152, 6, 130], { e: 0.12, style: "outer" });
    var outer = [6, 130, 6, 92].concat(arcPoints(90, 92, 84, Math.PI, Math.PI * 2, 30)).concat([174, TH + 4]);
    poly(outer, { e: 0.5, style: "outer" });
    // Shooter lane divider (with the mirrored kink) + one-way gate at its top.
    poly([160, TH + 4, 160, 166], { e: 0.45, rad: 1, style: "outer" });
    poly([160, 166, 154, 152, 160, 130], { e: 0.12, rad: 1, style: "outer" });
    poly([160, 130, 160, 112], { e: 0.45, rad: 1, style: "outer" });
    var gate = seg(174, 100, 160, 112, { oneWay: true, e: 0.3, kind: "gate", style: "gate" });

    // Top lane posts.
    var posts = [63, 81, 99, 117];
    for (var i = 0; i < posts.length; i++) poly([posts[i], 26, posts[i], 40], { rad: 1.3, e: 0.5, style: "post" });

    // Inlane guides.
    poly([16, 170, 16, 204, 55.1, 233.1], { rad: 1, e: 0.4, style: "guide" });
    poly([149, 170, 149, 204, 110.8, 233.15], { rad: 1, e: 0.4, style: "guide" });

    // Slingshots: two passive edges + a kicking face.
    var slings = [
      { a: [31, 172], b: [31, 200], c: [45, 210] },
      { a: [135, 172], b: [135, 200], c: [121, 210] },
    ];
    for (i = 0; i < 2; i++) {
      var s = slings[i];
      seg(s.a[0], s.a[1], s.b[0], s.b[1], { rad: 1.5, e: 0.5, style: "sling" });
      seg(s.b[0], s.b[1], s.c[0], s.c[1], { rad: 1.5, e: 0.5, style: "sling" });
      s.face = seg(s.c[0], s.c[1], s.a[0], s.a[1], { rad: 1.5, e: 0.55, kind: "sling", id: i, style: "sling" });
    }

    // Drop targets.
    var targets = [];
    for (i = 0; i < TARGET_X.length; i++) {
      targets.push(seg(TARGET_X[i], TARGET_Y, TARGET_X[i] + TARGET_W, TARGET_Y, { rad: 1.6, e: 0.3, kind: "target", id: i, style: "target" }));
    }

    var bumpers = BUMPERS.map(function (b, k) {
      return { x: b.x, y: b.y, r: b.r, e: 0.5, id: k, cool: 0 };
    });

    var flippers = [
      { x: 53, y: 236, len: 24, r0: 4.6, r1: 2.6, rest: 0.52, up: -0.45, ang: 0.52, w: 0, side: 0 },
      { x: 113, y: 236, len: 24, r0: 4.6, r1: 2.6, rest: Math.PI - 0.52, up: Math.PI + 0.45, ang: Math.PI - 0.52, w: 0, side: 1 },
    ];

    return { segs: segs, polys: polys, gate: gate, slings: slings, targets: targets, bumpers: bumpers, flippers: flippers, posts: posts };
  }

  // ------------------------------------------------------------------ collisions
  function collideSeg(b, s) {
    var t = ((b.x - s.x1) * s.dx + (b.y - s.y1) * s.dy) / s.l2;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    var cx = s.x1 + s.dx * t;
    var cy = s.y1 + s.dy * t;
    var ex = b.x - cx;
    var ey = b.y - cy;
    var rr = b.r + s.rad;
    var d2 = ex * ex + ey * ey;
    if (d2 >= rr * rr) return false;
    var d = Math.sqrt(d2);
    var nx, ny;
    if (d < 1e-6) {
      nx = s.nx;
      ny = s.ny;
    } else {
      nx = ex / d;
      ny = ey / d;
    }
    var vn = b.vx * nx + b.vy * ny;
    if (s.oneWay && ((b.x - s.x1) * s.nx + (b.y - s.y1) * s.ny < 0 || vn > 0)) return false;
    b.x = cx + nx * rr;
    b.y = cy + ny * rr;
    HIT.nx = nx;
    HIT.ny = ny;
    HIT.t = t;
    HIT.impact = 0;
    if (vn < 0) {
      var e = -vn < 28 ? 0 : s.e;
      var tx = -ny;
      var ty = nx;
      var vt = b.vx * tx + b.vy * ty;
      if (-vn > 60) vt *= 0.97;
      var vn2 = -vn * e;
      b.vx = tx * vt + nx * vn2;
      b.vy = ty * vt + ny * vn2;
      HIT.impact = -vn;
    }
    return true;
  }

  function collideCircle(b, c) {
    var ex = b.x - c.x;
    var ey = b.y - c.y;
    var rr = b.r + c.r;
    var d2 = ex * ex + ey * ey;
    if (d2 >= rr * rr) return false;
    var d = Math.sqrt(d2) || 1e-4;
    var nx = ex / d;
    var ny = ey / d;
    b.x = c.x + nx * rr;
    b.y = c.y + ny * rr;
    var vn = b.vx * nx + b.vy * ny;
    HIT.nx = nx;
    HIT.ny = ny;
    HIT.impact = 0;
    if (vn < 0) {
      b.vx -= (1 + c.e) * vn * nx;
      b.vy -= (1 + c.e) * vn * ny;
      HIT.impact = -vn;
    }
    return true;
  }

  function flipperTip(f) {
    return { x: f.x + Math.cos(f.ang) * f.len, y: f.y + Math.sin(f.ang) * f.len };
  }

  function collideFlipper(b, f) {
    var dx = Math.cos(f.ang) * f.len;
    var dy = Math.sin(f.ang) * f.len;
    var t = ((b.x - f.x) * dx + (b.y - f.y) * dy) / (f.len * f.len);
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    var cx = f.x + dx * t;
    var cy = f.y + dy * t;
    var rf = f.r0 + (f.r1 - f.r0) * t;
    var ex = b.x - cx;
    var ey = b.y - cy;
    var rr = b.r + rf;
    var d2 = ex * ex + ey * ey;
    if (d2 >= rr * rr) return false;
    var d = Math.sqrt(d2);
    var nx, ny;
    if (d < 1e-6) {
      nx = 0;
      ny = -1;
    } else {
      nx = ex / d;
      ny = ey / d;
    }
    b.x = cx + nx * rr;
    b.y = cy + ny * rr;
    // Surface velocity of the flipper at the contact point: w × r.
    var px = cx + nx * rf - f.x;
    var py = cy + ny * rf - f.y;
    var svx = -f.w * py;
    var svy = f.w * px;
    var rvx = b.vx - svx;
    var rvy = b.vy - svy;
    var vn = rvx * nx + rvy * ny;
    HIT.nx = nx;
    HIT.ny = ny;
    HIT.t = t;
    HIT.impact = 0;
    if (vn < 0) {
      var e = -vn < 30 ? 0 : FLIP_E;
      rvx -= (1 + e) * vn * nx;
      rvy -= (1 + e) * vn * ny;
      b.vx = rvx + svx;
      b.vy = rvy + svy;
      HIT.impact = -vn;
    }
    return true;
  }

  function updateFlipper(f, held, h) {
    var target = held ? f.up : f.rest;
    var prev = f.ang;
    var sp = (held ? FLIP_UP_SPEED : FLIP_DOWN_SPEED) * h;
    if (f.ang < target) f.ang = Math.min(target, f.ang + sp);
    else if (f.ang > target) f.ang = Math.max(target, f.ang - sp);
    f.w = (f.ang - prev) / h;
  }

  /**
   * Plunger power → launch speed. Piecewise so the middle of the meter is a
   * wide "skill" band that drops the ball into the top lanes; a full pull
   * orbits the dome and feeds the left inlane.
   */
  var SKILL_LO = 0.35;
  var SKILL_HI = 0.65;
  function plungeSpeed(p) {
    p = p < 0 ? 0 : p > 1 ? 1 : p;
    if (p < SKILL_LO) return 420 + (p / SKILL_LO) * 72;
    if (p < SKILL_HI) return 492 + ((p - SKILL_LO) / (SKILL_HI - SKILL_LO)) * 20;
    return 512 + ((p - SKILL_HI) / (1 - SKILL_HI)) * 318;
  }

  function zoneOf(b) {
    if (b.y > 26 && b.y < 42) {
      for (var i = 0; i < LANES.length; i++) if (Math.abs(b.x - LANES[i]) < 7) return i;
      return -1;
    }
    if (b.y > 178 && b.y < 200) {
      if (b.x > 17 && b.x < 30) return 3;
      if (b.x > 136 && b.x < 149) return 4;
      if (b.x > 6 && b.x < 16) return 5;
      if (b.x > 149 && b.x < 160) return 6;
    }
    return -1;
  }

  // ------------------------------------------------------------------ table
  function Table(opts) {
    opts = opts || {};
    this.rand = opts.rand || Math.random;
    this.emit = opts.emit || function () {};
    var L = layout();
    this.segs = L.segs;
    this.polys = L.polys;
    this.gate = L.gate;
    this.slings = L.slings;
    this.targets = L.targets;
    this.bumpers = L.bumpers;
    this.flippers = L.flippers;
    this.posts = L.posts;
    this.balls = [];
    this.plunger = { pull: 0, seg: makeSeg(160, PLUNGER_Y, 174, PLUNGER_Y, { e: 0.05 }) };
    this.saucer = { x: SAUCER.x, y: SAUCER.y, cool: 0, ball: null, hold: 0 };
    this.nextId = 1;
  }

  Table.prototype.reset = function () {
    this.balls.length = 0;
    for (var i = 0; i < this.targets.length; i++) this.targets[i].on = true;
    this.flippers.forEach(function (f) {
      f.ang = f.rest;
      f.w = 0;
    });
    this.plunger.pull = 0;
    this.saucer.ball = null;
    this.saucer.cool = 0;
  };

  Table.prototype.addBall = function (x, y, vx, vy) {
    var b = {
      id: this.nextId++, x: x, y: y, vx: vx || 0, vy: vy || 0, r: BALL_R, alive: true,
      zone: -1, still: 0, trail: [], spin: 0,
    };
    this.balls.push(b);
    return b;
  };

  /** Put a new ball on the plunger. */
  Table.prototype.serve = function () {
    return this.addBall(SHOOTER_X, PLUNGER_Y - BALL_R - 0.5, 0, 0);
  };

  Table.prototype.inShooter = function (b) {
    return b.alive && b.x > 160 && b.y > 112;
  };

  Table.prototype.ballOnPlunger = function () {
    var py = PLUNGER_Y + this.plunger.pull * PLUNGER_TRAVEL;
    for (var i = 0; i < this.balls.length; i++) {
      var b = this.balls[i];
      if (b.alive && b.x > 160 && b.y > py - BALL_R - 5 && b.y < py + 2) return b;
    }
    return null;
  };

  /** Release the plunger with power 0..1. Returns true if a ball was launched. */
  Table.prototype.launch = function (power) {
    var b = this.ballOnPlunger();
    this.plunger.pull = 0;
    this.plunger.seg.y1 = this.plunger.seg.y2 = PLUNGER_Y;
    if (!b) return false;
    b.y = Math.min(b.y, PLUNGER_Y - BALL_R - 0.5);
    b.vy = -plungeSpeed(power);
    b.vx = (this.rand() - 0.5) * 6;
    return true;
  };

  Table.prototype.liveCount = function () {
    var n = 0;
    for (var i = 0; i < this.balls.length; i++) if (this.balls[i].alive) n++;
    return n;
  };

  Table.prototype.resetTargets = function () {
    for (var i = 0; i < this.targets.length; i++) this.targets[i].on = true;
  };

  Table.prototype.step = function (dt, leftHeld, rightHeld) {
    var h = dt / SUBSTEPS;
    var balls = this.balls;
    var segs = this.segs;
    var ps = this.plunger.seg;
    var py = PLUNGER_Y + this.plunger.pull * PLUNGER_TRAVEL;
    ps.y1 = ps.y2 = py;
    for (var k = 0; k < this.bumpers.length; k++) if (this.bumpers[k].cool > 0) this.bumpers[k].cool -= dt;
    if (this.saucer.cool > 0) this.saucer.cool -= dt;

    // Saucer hold / eject.
    var sc = this.saucer;
    if (sc.ball) {
      sc.hold -= dt;
      var hb = sc.ball;
      hb.x = sc.x;
      hb.y = sc.y;
      hb.vx = hb.vy = 0;
      if (sc.hold <= 0 || !hb.alive) {
        if (hb.alive) {
          hb.vx = 150 + this.rand() * 50;
          hb.vy = -300 - this.rand() * 60;
          this.emit("eject", hb);
        }
        sc.ball = null;
        sc.cool = 0.7;
      }
    }

    for (var s = 0; s < SUBSTEPS; s++) {
      updateFlipper(this.flippers[0], leftHeld, h);
      updateFlipper(this.flippers[1], rightHeld, h);
      for (var i = 0; i < balls.length; i++) {
        var b = balls[i];
        if (!b.alive || b === sc.ball) continue;
        b.vy += GRAVITY * h;
        b.x += b.vx * h;
        b.y += b.vy * h;

        for (var j = 0; j < segs.length; j++) {
          var sg = segs[j];
          if (!sg.on) continue;
          if (collideSeg(b, sg)) {
            if (sg.kind === "sling") {
              if (HIT.impact > 25 && HIT.t > 0.08 && HIT.t < 0.92) {
                b.vx += HIT.nx * SLING_KICK;
                b.vy += HIT.ny * SLING_KICK;
                this.emit("sling", sg.id, b);
              }
            } else if (sg.kind === "target") {
              if (HIT.impact > 0) {
                sg.on = false;
                this.emit("target", sg.id, b);
              }
            } else if (HIT.impact > 140) {
              this.emit("wall", HIT.impact, b);
            }
          }
        }
        if (b.x > 158) collideSeg(b, ps);

        for (j = 0; j < this.bumpers.length; j++) {
          var bm = this.bumpers[j];
          if (collideCircle(b, bm)) {
            var vn = b.vx * HIT.nx + b.vy * HIT.ny;
            if (bm.cool <= 0) {
              if (vn < BUMPER_KICK) {
                b.vx += HIT.nx * (BUMPER_KICK - vn);
                b.vy += HIT.ny * (BUMPER_KICK - vn);
              }
              bm.cool = 0.06;
              this.emit("bumper", j, b);
            }
          }
        }

        for (j = 0; j < 2; j++) {
          var f = this.flippers[j];
          if (b.y > f.y - 30 && collideFlipper(b, f) && HIT.impact > 150) this.emit("flipperHit", j, HIT.impact);
        }

        // Saucer capture.
        if (!sc.ball && sc.cool <= 0) {
          var sx = b.x - sc.x;
          var sy = b.y - sc.y;
          if (sx * sx + sy * sy < 36 && b.vx * b.vx + b.vy * b.vy < 700 * 700) {
            sc.ball = b;
            sc.hold = 1.1;
            b.vx = b.vy = 0;
            this.emit("saucer", b);
          }
        }

        // Rollover sensors (fire on entry while travelling down).
        var z = zoneOf(b);
        if (z !== b.zone) {
          if (z >= 0 && b.vy > -20) this.emit("zone", z, b);
          b.zone = z;
        }

        var sp2 = b.vx * b.vx + b.vy * b.vy;
        if (sp2 > MAX_SPEED * MAX_SPEED) {
          var k2 = MAX_SPEED / Math.sqrt(sp2);
          b.vx *= k2;
          b.vy *= k2;
        }
      }

      // Ball vs ball (multiball).
      for (i = 0; i < balls.length; i++) {
        var a = balls[i];
        if (!a.alive) continue;
        for (j = i + 1; j < balls.length; j++) {
          var c = balls[j];
          if (!c.alive) continue;
          var ex = c.x - a.x;
          var ey = c.y - a.y;
          var d2 = ex * ex + ey * ey;
          var rr = a.r + c.r;
          if (d2 >= rr * rr || d2 < 1e-8) continue;
          var d = Math.sqrt(d2);
          var nx = ex / d;
          var ny = ey / d;
          var push = (rr - d) / 2;
          var aHeld = a === sc.ball;
          var cHeld = c === sc.ball;
          if (!aHeld) {
            a.x -= nx * push * (cHeld ? 2 : 1);
            a.y -= ny * push * (cHeld ? 2 : 1);
          }
          if (!cHeld) {
            c.x += nx * push * (aHeld ? 2 : 1);
            c.y += ny * push * (aHeld ? 2 : 1);
          }
          var rv = (c.vx - a.vx) * nx + (c.vy - a.vy) * ny;
          if (rv < 0) {
            var imp = (-(1 + 0.9) * rv) / 2;
            if (!aHeld) {
              a.vx -= imp * nx;
              a.vy -= imp * ny;
            }
            if (!cHeld) {
              c.vx += imp * nx;
              c.vy += imp * ny;
            }
          }
        }
      }
    }

    // Drains, escapes, trails.
    for (i = 0; i < balls.length; i++) {
      b = balls[i];
      if (!b.alive) continue;
      if (!(b.x === b.x) || !(b.y === b.y) || b.x < -12 || b.x > TW + 12 || b.y < -30) {
        // Numerical escape (should never happen): put it back in play.
        b.x = 90;
        b.y = 60;
        b.vx = 0;
        b.vy = 0;
        this.emit("rescue", b);
      }
      if (b.y > TH + 8) {
        b.alive = false;
        this.emit("drain", b);
        continue;
      }
      b.trail.push(b.x, b.y);
      if (b.trail.length > 16) b.trail.splice(0, 2);
      b.spin += (b.vx * dt) / 4;
    }
    // Drop dead balls.
    for (i = balls.length - 1; i >= 0; i--) if (!balls[i].alive) balls.splice(i, 1);
  };

  root.FlipperTable = {
    Table: Table,
    layout: layout,
    flipperTip: flipperTip,
    TW: TW,
    TH: TH,
    BALL_R: BALL_R,
    LANES: LANES,
    BUMPERS: BUMPERS,
    SAUCER: SAUCER,
    TARGET_X: TARGET_X,
    TARGET_Y: TARGET_Y,
    TARGET_W: TARGET_W,
    SHOOTER_X: SHOOTER_X,
    SKILL_LO: SKILL_LO,
    SKILL_HI: SKILL_HI,
    plungeSpeed: plungeSpeed,
    PLUNGER_Y: PLUNGER_Y,
    PLUNGER_TRAVEL: PLUNGER_TRAVEL,
  };
})(typeof window !== "undefined" ? window : globalThis);
