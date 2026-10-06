/* Pixel Racer — procedural art: sprites, background layers, logo. */
(function (global) {
  "use strict";

  var W = 320, H = 180, HORIZON = 84;

  var C = {
    night: "#1a0b2e", plum: "#3a1c5c", pink: "#ff4f7b", orange: "#ffb36b", yellow: "#ffe66d", cyan: "#2de2e6",
    white: "#fff4f8", ink: "#12081f", fog: "#e0607c",
  };
  var SKY = ["#1a0b2e", "#231038", "#2d1444", "#3a1c5c", "#4e2068", "#68266e", "#862c72", "#a83474", "#cc3e76", "#ef4a78", "#ff5c78", "#ff7774", "#ff9470", "#ffb36b"];

  function mulberry(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hex(c) {
    var n = parseInt(c.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function mix(a, b, t) {
    var A = hex(a), B = hex(b);
    var r = Math.round(A[0] + (B[0] - A[0]) * t), g = Math.round(A[1] + (B[1] - A[1]) * t), bl = Math.round(A[2] + (B[2] - A[2]) * t);
    return "#" + ((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1);
  }
  function rgba(c, a) {
    var A = hex(c);
    return "rgba(" + A[0] + "," + A[1] + "," + A[2] + "," + a + ")";
  }
  function cnv(w, h) {
    var c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }
  function painter(x) {
    return function (a, b, w, h, col) {
      if (w <= 0 || h <= 0) return;
      x.fillStyle = col;
      x.fillRect(a, b, w, h);
    };
  }

  function bands(x, x0, y0, w, h, cols) {
    var n = cols.length, bh = h / n;
    for (var i = 0; i < n; i++) {
      var a = Math.round(y0 + i * bh), b = Math.round(y0 + (i + 1) * bh);
      x.fillStyle = cols[i];
      x.fillRect(x0, a, w, b - a);
    }
    for (i = 1; i < n; i++) {
      var y = Math.round(y0 + i * bh);
      x.fillStyle = cols[i];
      for (var xx = 0; xx < w; xx += 2) x.fillRect(x0 + xx, y - 1, 1, 1);
      x.fillStyle = cols[i - 1];
      for (xx = 1; xx < w; xx += 2) x.fillRect(x0 + xx, y, 1, 1);
    }
  }

  function radial(size, col, a0, a1) {
    var c = cnv(size, size), x = c.getContext("2d");
    var r = size / 2;
    var g = x.createRadialGradient(r, r, 0, r, r, r);
    g.addColorStop(0, rgba(col, a0));
    g.addColorStop(0.4, rgba(col, a1 == null ? a0 * 0.4 : a1));
    g.addColorStop(1, rgba(col, 0));
    x.fillStyle = g;
    x.fillRect(0, 0, size, size);
    return c;
  }

  // ------------------------------------------------------------- cars
  var TY = "#15101b", TT = "#2f2839", TS = "#433a50";

  function makeCar(p, lean, wing, phase) {
    var c = cnv(64, 32), x = c.getContext("2d"), R = painter(x);
    function M(a, b, w, h, col, off) {
      off = off || 0;
      R(a + off, b, w, h, col);
      R(64 - a - w + off, b, w, h, col);
    }
    var co = lean * 2, bo = lean;
    // shadow
    x.fillStyle = "rgba(12,4,24,0.55)";
    x.fillRect(4, 28, 56, 3);
    x.fillRect(1, 29, 62, 2);
    // tyres
    var lt = lean > 0 ? 1 : 0, rt = lean < 0 ? 1 : 0;
    R(2 + lt, 19, 11 - lt, 11, TY);
    R(51, 19, 11 - rt, 11, TY);
    for (var yy = 20 + phase; yy < 29; yy += 2) {
      R(3 + lt, yy, 9 - lt, 1, TT);
      R(52, yy, 9 - rt, 1, TT);
    }
    if (lean < 0) R(61, 20, 2, 9, TS);
    if (lean > 0) R(1, 20, 2, 9, TS);
    // lower body + diffuser
    R(4, 21, 56, 4, p.deep);
    R(14, 23, 36, 4, "#1d1424");
    for (var fx = 17; fx < 48; fx += 4) R(fx, 24, 1, 3, "#3b2c44");
    M(15, 24, 5, 2, "#d8d0e0");
    M(16, 25, 3, 1, "#2a2030");
    // rear face
    R(2, 13, 60, 9, p.body);
    R(2, 13, 60, 1, p.light);
    R(2, 20, 60, 2, p.dark);
    if (lean < 0) { R(62, 12, 2, 10, p.dark); R(62, 12, 2, 1, p.body); }
    if (lean > 0) { R(0, 12, 2, 10, p.dark); R(0, 12, 2, 1, p.body); }
    // tail-light band with slats
    R(5, 14, 54, 5, "#1a0812");
    M(6, 14, 12, 5, "#c80e28");
    M(7, 15, 10, 3, "#ff4848");
    M(9, 16, 6, 1, "#ffd27a");
    R(19, 15, 26, 1, "#3a1222");
    R(19, 17, 26, 1, "#3a1222");
    // plate
    R(27, 19, 10, 4, "#f2ead6");
    R(27, 19, 10, 1, "#9a8a9a");
    R(29, 21, 1, 1, "#4a3a4a");
    R(31, 21, 2, 1, "#4a3a4a");
    R(34, 21, 1, 1, "#4a3a4a");
    // deck
    R(5 + bo, 11, 54, 2, p.body);
    R(6 + bo, 11, 52, 1, p.light);
    // cabin + rear glass
    for (var y = 3; y <= 10; y++) {
      var k = (y - 3) / 7;
      var half = Math.round(11 + k * 5);
      R(32 - half + co, y, half * 2, 1, y === 3 ? p.hi : y === 4 ? p.light : p.body);
      if (y >= 5) {
        var gh = half - 2;
        R(32 - gh + co, y, gh * 2, 1, y === 5 ? "#46345e" : "#221834");
      }
    }
    R(37 + co, 6, 2, 1, "#2de2e6");
    R(36 + co, 7, 2, 1, "#2de2e6");
    R(35 + co, 8, 2, 1, "#1a9aa6");
    R(41 + co, 6, 1, 1, "#9af4f4");
    if (wing) {
      R(3 + co, 8, 58, 2, p.dark);
      R(3 + co, 8, 58, 1, p.light);
      R(3 + co, 6, 3, 6, p.deep);
      R(58 + co, 6, 3, 6, p.deep);
      R(18 + co, 10, 2, 2, "#1a0812");
      R(44 + co, 10, 2, 2, "#1a0812");
    }
    return c;
  }

  function makeVan(p, phase) {
    var c = cnv(64, 44), x = c.getContext("2d"), R = painter(x);
    x.fillStyle = "rgba(12,4,24,0.55)";
    x.fillRect(4, 40, 56, 3);
    x.fillRect(2, 41, 60, 2);
    R(5, 31, 11, 11, TY);
    R(48, 31, 11, 11, TY);
    for (var yy = 32 + phase; yy < 41; yy += 2) {
      R(6, yy, 9, 1, TT);
      R(49, yy, 9, 1, TT);
    }
    R(4, 3, 56, 30, p.body);
    R(5, 2, 54, 1, p.light);
    R(4, 3, 56, 1, p.light);
    R(57, 3, 3, 30, p.dark);
    R(4, 3, 1, 30, p.light);
    R(9, 7, 19, 9, "#221834");
    R(36, 7, 19, 9, "#221834");
    R(9, 7, 19, 1, "#46345e");
    R(36, 7, 19, 1, "#46345e");
    R(12, 9, 3, 1, "#2de2e6");
    R(11, 10, 3, 1, "#2de2e6");
    R(39, 9, 3, 1, "#2de2e6");
    R(38, 10, 3, 1, "#2de2e6");
    R(31, 4, 2, 29, p.dark);
    R(4, 21, 56, 2, p.stripe);
    R(26, 18, 3, 1, "#d8d0e0");
    R(35, 18, 3, 1, "#d8d0e0");
    R(5, 17, 4, 11, "#c80e28");
    R(6, 18, 2, 9, "#ff4848");
    R(6, 20, 2, 3, "#ffd27a");
    R(55, 17, 4, 11, "#c80e28");
    R(56, 18, 2, 9, "#ff4848");
    R(56, 20, 2, 3, "#ffd27a");
    R(3, 32, 58, 4, "#2a2030");
    R(3, 32, 58, 1, "#4a405a");
    R(27, 27, 10, 4, "#f2ead6");
    R(27, 27, 10, 1, "#9a8a9a");
    return c;
  }

  // ------------------------------------------------------------- roadside
  var FR = "#1f7a70", FD = "#0f4646", FL = "#4cc8ae";
  var TR = "#6b3550", TRD = "#45203e", TRL = "#b0606e";

  function makePalm(seed, h, bend) {
    var w = 64, c = cnv(w, h), x = c.getContext("2d"), r = mulberry(seed);
    var crownY = 18, baseX = 32, topX = 32 + bend;
    for (var y = h - 1; y >= crownY; y--) {
      var t = (h - 1 - y) / (h - 1 - crownY);
      var cx = baseX + (topX - baseX) * t * t;
      var tw = Math.round(7 - t * 3);
      var l = Math.round(cx - tw / 2);
      x.fillStyle = (h - y) % 5 === 0 ? TRD : TR;
      x.fillRect(l, y, tw, 1);
      x.fillStyle = TRL;
      x.fillRect(l + tw - 2, y, 1, 1);
      x.fillStyle = TRD;
      x.fillRect(l, y, 1, 1);
    }
    var nf = 9;
    for (var i = 0; i < nf; i++) {
      var a = -Math.PI * 0.98 + (i / (nf - 1)) * Math.PI * 0.96 + (r() - 0.5) * 0.2;
      var len = 20 + r() * 9, droop = 10 + r() * 9;
      for (var s = 0; s <= len; s++) {
        var k = s / len;
        var fx = topX + Math.cos(a) * s;
        var fy = crownY + Math.sin(a) * s * 0.55 + droop * k * k;
        var th = k < 0.7 ? 2 : 1;
        if (s > 3 && s % 2 === 0) {
          x.fillStyle = FD;
          x.fillRect(Math.round(fx), Math.round(fy) + th, 1, 2 + Math.round(k * 4));
        }
        x.fillStyle = FR;
        x.fillRect(Math.round(fx), Math.round(fy), th, th);
        if (s < len * 0.65) {
          x.fillStyle = FL;
          x.fillRect(Math.round(fx), Math.round(fy), 1, 1);
        }
      }
    }
    x.fillStyle = "#4a1e3a";
    x.fillRect(topX - 3, crownY + 1, 3, 3);
    x.fillRect(topX + 1, crownY + 2, 3, 3);
    x.fillStyle = "#8a4a64";
    x.fillRect(topX - 3, crownY + 1, 1, 1);
    x.fillRect(topX + 1, crownY + 2, 1, 1);
    return c;
  }

  function makeBoard(label, c1, c2) {
    var w = 72, h = 46, c = cnv(w, h), x = c.getContext("2d"), R = painter(x);
    R(13, 26, 4, 20, "#2a1838");
    R(55, 26, 4, 20, "#2a1838");
    R(14, 26, 1, 20, "#5a3a6a");
    R(56, 26, 1, 20, "#5a3a6a");
    R(0, 0, w, 28, "#ffe66d");
    R(1, 1, w - 2, 26, "#2a1040");
    R(2, 2, w - 4, 24, "#1a0b2e");
    for (var i = 2; i < w - 2; i += 4) {
      R(i, 0, 2, 1, i % 8 ? "#fff6c8" : "#ff9a4a");
      R(i, 27, 2, 1, i % 8 ? "#ff9a4a" : "#fff6c8");
    }
    // horizon motif
    R(4, 19, w - 8, 1, c2);
    R(4, 21, w - 8, 1, rgba(c2, 0.5));
    global.Arcade.text(x, label, w / 2, 7, { color: c1, shadow: c2, align: "center" });
    return c;
  }

  function makeGate(label, accent, checker) {
    var w = 240, h = 84, c = cnv(w, h), x = c.getContext("2d"), R = painter(x);
    for (var y = 20; y < h - 2; y++) {
      var st = Math.floor((y - 20) / 6) % 2;
      x.fillStyle = st ? accent : "#fff0f4";
      x.fillRect(2, y, 9, 1);
      x.fillRect(w - 11, y, 9, 1);
    }
    R(2, 20, 2, h - 22, "rgba(0,0,0,0.25)");
    R(w - 4, 20, 2, h - 22, "rgba(0,0,0,0.25)");
    R(0, h - 3, 13, 3, "#2a1838");
    R(w - 13, h - 3, 13, 3, "#2a1838");
    R(0, 0, w, 21, "#1a0b2e");
    R(0, 0, w, 2, accent);
    R(0, 19, w, 2, accent);
    if (checker) {
      for (var cy = 2; cy < 19; cy += 4) {
        for (var cx = 0; cx < 40; cx += 4) {
          if (((cx + cy) / 4) % 2 === 0) {
            R(4 + cx, cy + 1, 4, 4, "#fff4f8");
            R(w - 44 + cx, cy + 1, 4, 4, "#fff4f8");
          }
        }
      }
    }
    for (var i = 3; i < w; i += 6) R(i, 0, 2, 2, "#ffe66d");
    global.Arcade.text(x, label, w / 2, 4, { scale: 2, color: "#ffe66d", shadow: accent, align: "center" });
    return c;
  }

  function makeChevron(right) {
    var c = cnv(16, 26), x = c.getContext("2d"), R = painter(x);
    R(7, 11, 2, 15, "#4a3a5a");
    R(7, 11, 1, 15, "#6a5a7a");
    R(0, 0, 16, 12, "#1a0b2e");
    R(1, 1, 14, 10, "#ffe66d");
    var pts = [[0, 0], [1, 1], [2, 2], [3, 3], [2, 4], [1, 5], [0, 6]];
    for (var j = 0; j < 2; j++) {
      for (var k = 0; k < pts.length; k++) {
        var px = 3 + j * 5 + pts[k][0];
        if (!right) px = 15 - px;
        R(px, 2 + pts[k][1], 1, 1, "#1a0b2e");
        R(px + (right ? -1 : 1), 2 + pts[k][1], 1, 1, "#1a0b2e");
      }
    }
    return c;
  }

  function makeRock(seed) {
    var c = cnv(32, 20), x = c.getContext("2d"), r = mulberry(seed);
    for (var y = 0; y < 20; y++) {
      var k = (y - 13) / 13;
      var half = Math.round(Math.sqrt(Math.max(0, 1 - k * k)) * 15 + (r() - 0.5) * 1.5);
      if (y > 17) half = 15;
      var l = 16 - half;
      x.fillStyle = y < 6 ? "#8e4a6e" : y < 14 ? "#6a3058" : "#4a1c44";
      x.fillRect(l, y, half * 2, 1);
      x.fillStyle = "#3a1438";
      x.fillRect(l + half * 2 - 3, y, 3, 1);
      x.fillStyle = "#b0687e";
      if (y > 1 && y < 9) x.fillRect(l + 2, y, 2, 1);
    }
    return c;
  }

  function makeTuft(seed) {
    var c = cnv(20, 9), x = c.getContext("2d"), r = mulberry(seed);
    for (var i = 0; i < 9; i++) {
      var bx = 1 + i * 2, bh = 3 + Math.floor(r() * 6);
      x.fillStyle = i % 2 ? FD : FR;
      x.fillRect(bx, 9 - bh, 1, bh);
      if (i % 3 === 0) {
        x.fillStyle = FL;
        x.fillRect(bx, 9 - bh, 1, 1);
      }
    }
    return c;
  }

  function makeLamp(dir) {
    var c = cnv(40, 90), x = c.getContext("2d"), R = painter(x);
    R(19, 12, 2, 78, "#3a3050");
    R(19, 12, 1, 78, "#5a5070");
    R(17, 86, 6, 4, "#2a2038");
    var ax = dir > 0 ? 20 : 4;
    R(ax, 11, 16, 2, "#3a3050");
    var hx = dir > 0 ? 32 : 2;
    R(hx, 12, 6, 2, "#d8d0e8");
    R(hx, 14, 6, 1, "#2de2e6");
    return c;
  }

  // ------------------------------------------------------------- background
  var sky, sun, sunGlow, clouds, mtnFar, mtnNear, haze, duskShade, stars, vignette, titleShade;

  function periodicRidge(w, seed, terms) {
    var r = mulberry(seed);
    var ph = terms.map(function () { return r() * Math.PI; });
    return function (x) {
      var v = 0;
      for (var i = 0; i < terms.length; i++) {
        var s = Math.abs(Math.sin((Math.PI * terms[i][0] * x) / w + ph[i]));
        v += terms[i][1] * Math.pow(1 - s, terms[i][2] || 1);
      }
      return v;
    };
  }

  function makeMountains() {
    var w = 640, h = 48, c = cnv(w, h), x = c.getContext("2d");
    var f = periodicRidge(w, 11, [[3, 0.55, 1.6], [5, 0.35, 1.4], [11, 0.18, 1.2], [23, 0.08, 1]]);
    var tops = [];
    for (var i = 0; i < w; i++) tops.push(Math.round(h - 6 - f(i) * 40));
    for (i = 0; i < w; i++) {
      var top = tops[i];
      x.fillStyle = "#5c2170";
      x.fillRect(i, top, 1, h - top);
      var prev = tops[(i - 1 + w) % w];
      // sunlit slopes facing left-up get a rim
      if (top <= prev) {
        x.fillStyle = "#a8448a";
        x.fillRect(i, top, 1, 2);
      } else {
        x.fillStyle = "#7a2c7e";
        x.fillRect(i, top, 1, 1);
      }
    }
    // striations
    var r = mulberry(4);
    for (i = 0; i < 70; i++) {
      var sx = Math.floor(r() * w), sy = tops[sx] + 3 + Math.floor(r() * 10);
      x.fillStyle = "#4a1a60";
      x.fillRect(sx, sy, 1, 4 + Math.floor(r() * 6));
    }
    return c;
  }

  function makeNearHills() {
    var w = 640, h = 22, c = cnv(w, h), x = c.getContext("2d");
    var f = periodicRidge(w, 23, [[4, 0.6, 0.5], [9, 0.3, 0.7], [19, 0.1, 1]]);
    var r = mulberry(8);
    for (var i = 0; i < w; i++) {
      var top = Math.round(h - 3 - f(i) * 14);
      x.fillStyle = "#3a1650";
      x.fillRect(i, top, 1, h - top);
      x.fillStyle = "#5a2468";
      x.fillRect(i, top, 1, 1);
      if (r() < 0.05 && top < h - 5) {
        x.fillStyle = r() < 0.5 ? "#2de2e6" : "#ffe66d";
        x.fillRect(i, top + 2 + Math.floor(r() * (h - top - 4)), 1, 1);
      }
    }
    return c;
  }

  function makeClouds() {
    var w = 640, h = 44, c = cnv(w, h), x = c.getContext("2d"), r = mulberry(31);
    for (var i = 0; i < 16; i++) {
      var y = 2 + Math.floor(r() * 38);
      var cx = Math.floor(r() * w);
      var len = 24 + Math.floor(r() * 90);
      var th = y > 26 ? 1 + Math.floor(r() * 2) : 2 + Math.floor(r() * 2);
      for (var k = -1; k <= 1; k++) {
        var x0 = cx + k * w;
        x.fillStyle = "#c2407a";
        x.fillRect(x0 + 1, y + th, len - 2, 1);
        x.fillStyle = y > 22 ? "#ff8a8a" : "#ff6f8f";
        x.fillRect(x0, y, len, th);
        x.fillStyle = "#ffc0a8";
        x.fillRect(x0 + 2, y, Math.max(2, len - 6), 1);
      }
    }
    return c;
  }

  function makeSun(r) {
    var d = r * 2 + 1, c = cnv(d, d), x = c.getContext("2d");
    var cut = new Uint8Array(d);
    var yy = Math.round(r * 0.95), gap = 1, spc = 6;
    while (yy < d) {
      for (var k = 0; k < gap && yy + k < d; k++) cut[yy + k] = 1;
      yy += gap + spc;
      spc = Math.max(2, spc - 1);
      gap = Math.min(5, gap + 1);
    }
    for (var y = 0; y < d; y++) {
      if (cut[y]) continue;
      var dy = y - r;
      if (r * r - dy * dy < 0) continue;
      var span = Math.floor(Math.sqrt(r * r - dy * dy));
      var t = y / d;
      var col = t < 0.32 ? mix("#fff3a0", "#ffe66d", t / 0.32) : t < 0.62 ? mix("#ffe66d", "#ffb36b", (t - 0.32) / 0.3) : mix("#ffb36b", "#ff4f7b", (t - 0.62) / 0.38);
      x.fillStyle = col;
      x.fillRect(r - span, y, span * 2 + 1, 1);
    }
    return c;
  }

  function makeStars() {
    var r = mulberry(77), out = [];
    for (var i = 0; i < 46; i++) out.push({ x: Math.floor(r() * W), y: Math.floor(r() * 44), p: r() * 6, b: r() < 0.2 });
    return out;
  }

  function makeVignette() {
    var c = cnv(W, H), x = c.getContext("2d");
    var g = x.createRadialGradient(W / 2, H * 0.55, 90, W / 2, H * 0.55, 210);
    g.addColorStop(0, "rgba(10,4,20,0)");
    g.addColorStop(1, "rgba(10,4,20,0.42)");
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);
    return c;
  }

  function makeTitleShade() {
    var c = cnv(W, H), x = c.getContext("2d");
    var g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "rgba(18,8,31,0.62)");
    g.addColorStop(0.36, "rgba(18,8,31,0.12)");
    g.addColorStop(0.62, "rgba(18,8,31,0.05)");
    g.addColorStop(0.82, "rgba(18,8,31,0.35)");
    g.addColorStop(1, "rgba(18,8,31,0.7)");
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);
    return c;
  }

  function tint(src, col) {
    var c = cnv(src.width, src.height), x = c.getContext("2d");
    x.drawImage(src, 0, 0);
    x.globalCompositeOperation = "source-in";
    x.fillStyle = col;
    x.fillRect(0, 0, c.width, c.height);
    return c;
  }

  function makeLogo() {
    var txt = "PIXEL RACER", sc = 4;
    var tw = global.Arcade.textWidth(txt, sc), th = 7 * sc;
    var pd = 3, w = tw + pd * 2, h = th + pd * 2;
    var mask = cnv(w, h);
    global.Arcade.text(mask.getContext("2d"), txt, pd, pd, { scale: sc, color: "#ffffff" });
    // gradient fill, banded like the sun
    var grad = cnv(w, h), gx = grad.getContext("2d");
    var cols = ["#fff6c0", "#ffe66d", "#ffcf6b", "#ffb36b", "#ff8a72", "#ff6a78", "#ff4f7b"];
    for (var y = 0; y < h; y++) {
      var t = Math.max(0, Math.min(0.999, (y - pd) / th));
      gx.fillStyle = cols[Math.floor(t * cols.length)];
      gx.fillRect(0, y, w, 1);
    }
    var fill = cnv(w, h), fx = fill.getContext("2d");
    fx.drawImage(mask, 0, 0);
    fx.globalCompositeOperation = "source-in";
    fx.drawImage(grad, 0, 0);
    fx.globalCompositeOperation = "destination-out";
    [0.6, 0.76, 0.9].forEach(function (k) { fx.fillRect(0, Math.round(pd + th * k), w, 1); });
    fx.globalCompositeOperation = "source-atop";
    fx.fillStyle = "rgba(255,255,255,0.85)";
    fx.fillRect(0, pd, w, 1);
    // compose: cyan drop shadow, ink outline, fill
    var out = cnv(w + 4, h + 4), ox = out.getContext("2d");
    var shadow = tint(mask, "#2de2e6"), ink = tint(mask, "#12081f");
    ox.drawImage(shadow, 3, 4);
    for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) ox.drawImage(ink, 1 + dx, 1 + dy);
    ox.drawImage(ink, 2, 3);
    ox.drawImage(fill, 1, 1);
    var fillOnly = cnv(out.width, out.height);
    fillOnly.getContext("2d").drawImage(fill, 1, 1);
    api.logoFill = shearCopy(fillOnly);
    api.shine = cnv(api.logoFill.width, api.logoFill.height);
    return shearCopy(out);
  }

  // Italic shear, row by row for crisp pixels.
  function shearCopy(src) {
    var shear = 0.25, extra = Math.ceil(src.height * shear);
    var fin = cnv(src.width + extra, src.height), fz = fin.getContext("2d");
    for (var y = 0; y < src.height; y++) {
      var off = Math.round((src.height - y) * shear);
      fz.drawImage(src, 0, y, src.width, 1, off, y, src.width, 1);
    }
    return fin;
  }

  /** Logo shine: a slanted light band clipped to the letter fill. */
  function drawShine(ctx, lx, ly, u) {
    var sh = api.shine, x = sh.getContext("2d"), f = api.logoFill;
    x.globalCompositeOperation = "source-over";
    x.clearRect(0, 0, sh.width, sh.height);
    x.drawImage(f, 0, 0);
    x.globalCompositeOperation = "source-atop";
    var bx = -20 + u * (sh.width + 40);
    for (var y = 0; y < sh.height; y++) {
      var px = Math.round(bx + (sh.height - y) * 0.25);
      x.fillStyle = "rgba(255,255,255,0.85)";
      x.fillRect(px, y, 3, 1);
      x.fillStyle = "rgba(255,255,255,0.4)";
      x.fillRect(px + 4, y, 2, 1);
    }
    ctx.drawImage(sh, lx, ly);
  }

  function makeFlame(big) {
    var c = cnv(7, 8), x = c.getContext("2d"), R = painter(x);
    R(2, 0, 3, big ? 7 : 5, "#ff6a3a");
    R(1, 1, 5, big ? 4 : 3, "#ffb36b");
    R(2, 1, 3, big ? 3 : 2, "#fff3a0");
    if (big) R(3, 7, 1, 1, "#ff4f7b");
    return c;
  }

  // ------------------------------------------------------------- registry
  var K = {
    PALM_A: 0, PALM_B: 1, BOARD0: 2, BOARD1: 3, BOARD2: 4, BOARD3: 5, CHEV_L: 6, CHEV_R: 7,
    ROCK: 8, TUFT: 9, GATE_START: 10, GATE_CP: 11, LAMP_L: 12, LAMP_R: 13,
  };
  var SPR = [];
  var TRAFFIC = [];
  var api = {
    W: W, H: H, HORIZON: HORIZON, C: C, K: K, SPR: SPR, TRAFFIC: TRAFFIC,
    mulberry: mulberry, mix: mix, rgba: rgba,
    player: [],
    drawShine: drawShine,
  };

  api.build = function () {
    var PL = { body: "#e8233f", dark: "#a0122c", deep: "#6a0a20", light: "#ff5d72", hi: "#ffb3bf" };
    // frames: 0 = left, 1 = straight, 2 = right; two wheel phases each
    [-1, 0, 1].forEach(function (lean) {
      api.player.push(makeCar(PL, lean, true, 0), makeCar(PL, lean, true, 1));
    });
    var coupes = [
      { body: "#24bcc8", dark: "#127080", deep: "#0a4050", light: "#7af0f2", hi: "#c8ffff" },
      { body: "#f2c23e", dark: "#a8761e", deep: "#6a4612", light: "#fff09a", hi: "#fffad8" },
      { body: "#dcd2ec", dark: "#8a80a4", deep: "#5a5274", light: "#ffffff", hi: "#ffffff" },
      { body: "#8150d8", dark: "#4a2a88", deep: "#2c1658", light: "#b892ff", hi: "#e0d0ff" },
    ];
    coupes.forEach(function (p) {
      TRAFFIC.push({ img: makeCar(p, 0, false, 0), img2: makeCar(p, 0, false, 1), half: 0.19, van: false, lightX: 20, lightY: 16 });
    });
    var vans = [
      { body: "#ffb36b", dark: "#b06a3a", light: "#ffd8b0", stripe: "#ff4f7b" },
      { body: "#3f8fd8", dark: "#22508a", light: "#8ac4ff", stripe: "#ffe66d" },
    ];
    vans.forEach(function (p) {
      TRAFFIC.push({ img: makeVan(p, 0), img2: makeVan(p, 1), half: 0.2, van: true, lightX: 25, lightY: 21 });
    });

    SPR[K.PALM_A] = { img: makePalm(3, 112, 5), w: 720, cw: 0.05 };
    SPR[K.PALM_B] = { img: makePalm(8, 100, -4), w: 720, cw: 0.05 };
    SPR[K.BOARD0] = { img: makeBoard("SUNSET FM", "#2de2e6", "#ff4f7b"), w: 1150, cw: 0.5 };
    SPR[K.BOARD1] = { img: makeBoard("GO FAST", "#ffe66d", "#ff4f7b"), w: 1150, cw: 0.5 };
    SPR[K.BOARD2] = { img: makeBoard("NEON CITY", "#ff4f7b", "#2de2e6"), w: 1150, cw: 0.5 };
    SPR[K.BOARD3] = { img: makeBoard("TURBO", "#ffb36b", "#2de2e6"), w: 1150, cw: 0.5 };
    SPR[K.CHEV_L] = { img: makeChevron(false), w: 260, cw: 0.08 };
    SPR[K.CHEV_R] = { img: makeChevron(true), w: 260, cw: 0.08 };
    SPR[K.ROCK] = { img: makeRock(5), w: 560, cw: 0.22 };
    SPR[K.TUFT] = { img: makeTuft(6), w: 360, cw: 0 };
    SPR[K.GATE_START] = { img: makeGate("START", "#ff4f7b", true), w: 2700, gate: true, pylon: 1.28 };
    SPR[K.GATE_CP] = { img: makeGate("CHECKPOINT", "#2de2e6", false), w: 2700, gate: true, pylon: 1.28 };
    SPR[K.LAMP_L] = { img: makeLamp(1), w: 600, cw: 0.05 };
    SPR[K.LAMP_R] = { img: makeLamp(-1), w: 600, cw: 0.05 };

    sky = cnv(W, HORIZON + 2);
    bands(sky.getContext("2d"), 0, 0, W, HORIZON + 2, SKY);
    duskShade = cnv(W, HORIZON);
    var dx = duskShade.getContext("2d");
    var dg = dx.createLinearGradient(0, 0, 0, HORIZON);
    dg.addColorStop(0, "rgba(14,6,30,0.75)");
    dg.addColorStop(0.6, "rgba(14,6,30,0.25)");
    dg.addColorStop(1, "rgba(14,6,30,0)");
    dx.fillStyle = dg;
    dx.fillRect(0, 0, W, HORIZON);
    sun = makeSun(42);
    sunGlow = radial(220, "#ff8a6a", 0.55, 0.22);
    clouds = makeClouds();
    mtnFar = makeMountains();
    mtnNear = makeNearHills();
    haze = cnv(W, 18);
    var hx = haze.getContext("2d");
    var hg = hx.createLinearGradient(0, 0, 0, 18);
    hg.addColorStop(0, rgba(C.fog, 0));
    hg.addColorStop(1, rgba(C.fog, 0.9));
    hx.fillStyle = hg;
    hx.fillRect(0, 0, W, 18);
    stars = makeStars();
    vignette = makeVignette();
    titleShade = makeTitleShade();
    api.vignette = vignette;
    api.titleShade = titleShade;
    api.logo = makeLogo();
    api.glowRed = radial(32, "#ff2a3a", 0.9, 0.35);
    api.glowSm = radial(16, "#ff3048", 0.9, 0.4);
    api.glowAmber = radial(16, "#ffb030", 1, 0.5);
    api.glowPink = radial(64, "#ff4f7b", 0.6, 0.25);
    api.glowGreen = radial(32, "#40ff80", 0.9, 0.35);
    api.flameA = makeFlame(true);
    api.flameB = makeFlame(false);
  };

  function wrapDraw(ctx, img, off, y) {
    var w = img.width;
    var o = ((Math.round(off) % w) + w) % w;
    ctx.drawImage(img, -o, y);
    if (w - o < W) ctx.drawImage(img, w - o, y);
  }

  api.drawBackground = function (ctx, t, heading, dusk) {
    ctx.drawImage(sky, 0, 0);
    if (dusk > 0.01) {
      ctx.globalAlpha = Math.min(1, dusk);
      ctx.drawImage(duskShade, 0, 0);
      ctx.globalAlpha = 1;
    }
    // stars
    var sa = 0.25 + dusk * 0.75;
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i];
      var tw = Math.sin(t * 2 + s.p);
      if (tw < -0.5) continue;
      var sx = ((s.x - heading * 0.2) % W + W) % W;
      ctx.globalAlpha = sa * (s.y < 30 ? 1 : 0.5) * (0.6 + tw * 0.4);
      ctx.fillStyle = s.b ? "#ffe6f0" : "#c8a8ff";
      ctx.fillRect(Math.round(sx), s.y, 1, 1);
    }
    ctx.globalAlpha = 1;
    // sun
    var sunX = W / 2 - heading, sunY = HORIZON - 26 + dusk * 12;
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.8 - dusk * 0.3;
    ctx.drawImage(sunGlow, Math.round(sunX - 110), Math.round(sunY - 110));
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.drawImage(sun, Math.round(sunX - 42), Math.round(sunY - 42));
    // clouds drift and swing with the road
    wrapDraw(ctx, clouds, heading * 0.35 + t * 3, 18);
    // mountains
    wrapDraw(ctx, mtnFar, heading * 0.6, HORIZON - mtnFar.height + 2);
    wrapDraw(ctx, mtnNear, heading * 1.0 + 40, HORIZON - mtnNear.height + 3);
    // far ground + haze
    ctx.fillStyle = C.fog;
    ctx.fillRect(0, HORIZON, W, H - HORIZON);
    ctx.drawImage(haze, 0, HORIZON - 16);
  };

  global.PixelRacerArt = api;
})(window);
