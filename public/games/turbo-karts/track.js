/* Turbo Karts — circuit geometry, distance field, sunny map art, sprites. */
(function (global) {
  "use strict";

  var W = 320, H = 180;
  var MW = 1120, MH = 820;
  var RH = 30, CURB = 4, HEDGE = 46, HEDGE_T = 8, FIELD_R = HEDGE + HEDGE_T + 30;
  var SPACING = 6;
  var C = {
    navy: "#0b1a2a", grassD: "#2f8a3a", grassL: "#5ac85a", yellow: "#ffd400", red: "#ff4f4f", blue: "#4f8bff", white: "#e8e8e8",
    road: "#6b7080",
  };
  var RAW = [
    [170, 610], [420, 640], [650, 620], [820, 560], [880, 440], [830, 330], [880, 220], [800, 120], [650, 110], [560, 180],
    [520, 300], [430, 340], [350, 290], [330, 170], [250, 100], [130, 150], [100, 290], [140, 420], [110, 530],
  ];
  var CP = RAW.map(function (p) { return [p[0] * 1.15 + 20, p[1] * 1.15 - 20]; });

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
  function cnv(w, h) {
    var c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }
  function rgba(hex, a) {
    var n = parseInt(hex.slice(1), 16);
    return "rgba(" + (n >> 16) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")";
  }
  function radial(size, hex, a0) {
    var c = cnv(size, size), x = c.getContext("2d"), r = size / 2;
    var g = x.createRadialGradient(r, r, 0, r, r, r);
    g.addColorStop(0, rgba(hex, a0));
    g.addColorStop(0.45, rgba(hex, a0 * 0.4));
    g.addColorStop(1, rgba(hex, 0));
    x.fillStyle = g;
    x.fillRect(0, 0, size, size);
    return c;
  }

  // ------------------------------------------------------------ path
  var path = { n: 0, x: null, y: null, curv: null, nx: null, ny: null };

  function buildPath() {
    function cr(p0, p1, p2, p3, t) {
      var t2 = t * t, t3 = t2 * t;
      return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
    }
    var dense = [], n = CP.length, i, s;
    for (i = 0; i < n; i++) {
      var a = CP[(i - 1 + n) % n], b = CP[i], c = CP[(i + 1) % n], d = CP[(i + 2) % n];
      for (s = 0; s < 60; s++) {
        var t = s / 60;
        dense.push([cr(a[0], b[0], c[0], d[0], t), cr(a[1], b[1], c[1], d[1], t)]);
      }
    }
    var out = [dense[0].slice()], acc = 0;
    for (i = 1; i <= dense.length; i++) {
      var p = dense[(i - 1) % dense.length], q = dense[i % dense.length];
      var px = p[0], py = p[1];
      var seg = Math.hypot(q[0] - px, q[1] - py);
      while (acc + seg >= SPACING) {
        var k = (SPACING - acc) / seg;
        px += (q[0] - px) * k;
        py += (q[1] - py) * k;
        out.push([px, py]);
        seg = Math.hypot(q[0] - px, q[1] - py);
        acc = 0;
      }
      acc += seg;
    }
    if (Math.hypot(out[out.length - 1][0] - out[0][0], out[out.length - 1][1] - out[0][1]) < SPACING * 0.5) out.pop();
    var N = out.length;
    path.n = N;
    path.x = new Float32Array(N);
    path.y = new Float32Array(N);
    path.curv = new Float32Array(N);
    path.nx = new Float32Array(N);
    path.ny = new Float32Array(N);
    for (i = 0; i < N; i++) { path.x[i] = out[i][0]; path.y[i] = out[i][1]; }
    var raw = new Float32Array(N);
    for (i = 0; i < N; i++) {
      var i0 = (i - 1 + N) % N, i2 = (i + 1) % N;
      var a1 = Math.atan2(path.y[i] - path.y[i0], path.x[i] - path.x[i0]);
      var a2 = Math.atan2(path.y[i2] - path.y[i], path.x[i2] - path.x[i]);
      var da = a2 - a1;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      raw[i] = da / SPACING;
      var dx = path.x[i2] - path.x[i0], dy = path.y[i2] - path.y[i0], l = Math.hypot(dx, dy) || 1;
      path.nx[i] = -dy / l;
      path.ny[i] = dx / l;
    }
    for (i = 0; i < N; i++) {
      var sum = 0;
      for (var j = -3; j <= 3; j++) sum += raw[(i + j + N) % N];
      path.curv[i] = sum / 7;
    }
  }

  // ------------------------------------------------------------ distance field
  var field, nearest;

  function buildField() {
    field = new Float32Array(MW * MH);
    nearest = new Uint16Array(MW * MH);
    field.fill(1e9);
    var N = path.n, R = FIELD_R, R2 = R * R;
    for (var k = 0; k < N; k++) {
      var ax = path.x[k], ay = path.y[k], bx = path.x[(k + 1) % N], by = path.y[(k + 1) % N];
      var dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
      var x0 = Math.max(0, Math.floor(Math.min(ax, bx) - R)), x1 = Math.min(MW - 1, Math.ceil(Math.max(ax, bx) + R));
      var y0 = Math.max(0, Math.floor(Math.min(ay, by) - R)), y1 = Math.min(MH - 1, Math.ceil(Math.max(ay, by) + R));
      for (var y = y0; y <= y1; y++) {
        var py = y + 0.5 - ay, row = y * MW;
        for (var x = x0; x <= x1; x++) {
          var px = x + 0.5 - ax;
          var t = (px * dx + py * dy) / L2;
          if (t < 0) t = 0; else if (t > 1) t = 1;
          var ex = px - t * dx, ey = py - t * dy;
          var d2 = ex * ex + ey * ey;
          if (d2 < R2 && d2 < field[row + x]) {
            field[row + x] = d2;
            nearest[row + x] = t < 0.5 ? k : (k + 1) % N;
          }
        }
      }
    }
    for (var i = 0; i < field.length; i++) field[i] = field[i] >= 1e9 ? 999 : Math.sqrt(field[i]);
  }

  function distAt(x, y) {
    var ix = x | 0, iy = y | 0;
    if (ix < 0 || iy < 0 || ix >= MW || iy >= MH) return 999;
    return field[iy * MW + ix];
  }
  function nearestIdx(x, y, hint) {
    var ix = x | 0, iy = y | 0;
    if (ix >= 0 && iy >= 0 && ix < MW && iy < MH && field[iy * MW + ix] < 999) return nearest[iy * MW + ix];
    var N = path.n, best = hint || 0, bd = 1e18, span = hint == null ? N : 50;
    for (var j = -span; j <= span; j++) {
      var k = ((((hint || 0) + j) % N) + N) % N;
      var d = (path.x[k] - x) * (path.x[k] - x) + (path.y[k] - y) * (path.y[k] - y);
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  }
  function closest(x, y, k) {
    var N = path.n, best = null, bd = 1e18;
    for (var s = -1; s <= 0; s++) {
      var a = (k + s + N) % N, b = (a + 1) % N;
      var ax = path.x[a], ay = path.y[a], dx = path.x[b] - ax, dy = path.y[b] - ay;
      var L2 = dx * dx + dy * dy || 1;
      var t = ((x - ax) * dx + (y - ay) * dy) / L2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      var cx = ax + dx * t, cy = ay + dy * t;
      var d = (x - cx) * (x - cx) + (y - cy) * (y - cy);
      if (d < bd) { bd = d; best = [cx, cy, Math.sqrt(d)]; }
    }
    return best;
  }
  /** Hedge wall around the grass verge. Returns {nx, ny, pen} or null. */
  function wallHit(x, y, r, hint) {
    var d = distAt(x, y);
    if (d + r <= HEDGE) return null;
    var k = nearestIdx(x, y, hint);
    var c = closest(x, y, k);
    var dd = c[2] || 0.001;
    return { nx: (c[0] - x) / dd, ny: (c[1] - y) / dd, pen: dd + r - HEDGE };
  }
  function surfaceAt(x, y) {
    var d = distAt(x, y);
    return d < RH ? 0 : d < RH + CURB ? 1 : 2;
  }

  // ------------------------------------------------------------ map art
  var map, trees = [];

  function tree(mx, x, y, r) {
    mx.fillStyle = "rgba(11,26,42,0.3)";
    mx.beginPath();
    mx.ellipse(x + r * 0.45, y + r * 0.5, r, r * 0.8, 0, 0, Math.PI * 2);
    mx.fill();
    mx.fillStyle = C.navy;
    mx.beginPath();
    mx.arc(x, y, r + 1, 0, Math.PI * 2);
    mx.fill();
    mx.fillStyle = "#24702e";
    mx.beginPath();
    mx.arc(x, y, r, 0, Math.PI * 2);
    mx.fill();
    mx.fillStyle = C.grassD;
    mx.beginPath();
    mx.arc(x - r * 0.15, y - r * 0.15, r * 0.78, 0, Math.PI * 2);
    mx.fill();
    mx.fillStyle = C.grassL;
    mx.beginPath();
    mx.arc(x - r * 0.35, y - r * 0.38, r * 0.38, 0, Math.PI * 2);
    mx.fill();
    mx.fillStyle = "#9ae88a";
    mx.fillRect(Math.round(x - r * 0.45), Math.round(y - r * 0.5), 2, 1);
  }

  function paintMap() {
    map = cnv(MW, MH);
    var mx = map.getContext("2d");
    var img = mx.createImageData(MW, MH), D = img.data;
    var RAINBOW = [[255, 79, 79], [232, 232, 232], [255, 212, 0], [232, 232, 232], [79, 139, 255], [232, 232, 232]];
    for (var y = 0; y < MH; y++) {
      for (var x = 0; x < MW; x++) {
        var p = y * MW + x, o = p * 4;
        var d = field[p], k = nearest[p];
        var h = ((x * 73856093) ^ (y * 19349663)) >>> 0;
        var nz = (h % 7) - 3;
        var r, g, b;
        if (d < RH - 2.5) {
          r = 107 + nz; g = 112 + nz; b = 128 + nz;
          if ((h & 255) < 7) { r -= 14; g -= 14; b -= 12; }
        } else if (d < RH - 1) {
          r = 232; g = 232; b = 232;
        } else if (d < RH) {
          r = 107; g = 112; b = 128;
        } else if (d < RH + CURB) {
          var c = RAINBOW[Math.floor(k / 2) % RAINBOW.length];
          r = c[0]; g = c[1]; b = c[2];
          if (d > RH + CURB - 1.2) { r = (r * 0.7) | 0; g = (g * 0.7) | 0; b = (b * 0.7) | 0; }
        } else if (d < HEDGE) {
          // mowed stripes
          var band = Math.floor((x + y) / 18) % 2;
          r = band ? 52 : 47; g = band ? 150 : 138; b = band ? 64 : 58;
          if (d < RH + CURB + 3) { r -= 10; g -= 22; b -= 10; }
          if ((h & 255) < 10) { r = 90; g = 200; b = 90; }
        } else if (d < HEDGE + HEDGE_T) {
          var u = d - HEDGE;
          r = 36; g = 112; b = 46;
          if (u < 1.5) { r = 11; g = 26; b = 42; }
          else if (((h >> 3) & 7) === 0) { r = 90; g = 200; b = 90; }
          else if (u > HEDGE_T - 2) { r = 26; g = 84; b = 36; }
        } else {
          var band2 = Math.floor((x - y) / 22) % 2;
          r = band2 ? 52 : 47; g = band2 ? 150 : 138; b = band2 ? 64 : 58;
          if ((h & 255) < 8) { r = 90; g = 200; b = 90; }
        }
        D[o] = r; D[o + 1] = g; D[o + 2] = b; D[o + 3] = 255;
      }
    }
    mx.putImageData(img, 0, 0);
    paintDecor(mx);
  }

  function clearOf(x, y, rad) {
    return distAt(x, y) > HEDGE + HEDGE_T + rad;
  }

  function paintDecor(mx) {
    var r = mulberry(17);
    var i, x, y;
    // pond
    var px = 560, py = 470;
    if (clearOf(px, py, 40)) {
      mx.fillStyle = "#24702e";
      mx.beginPath(); mx.ellipse(px, py, 46, 28, 0, 0, Math.PI * 2); mx.fill();
      mx.fillStyle = "#c8b070";
      mx.beginPath(); mx.ellipse(px, py, 43, 25, 0, 0, Math.PI * 2); mx.fill();
      mx.fillStyle = "#2f6fdf";
      mx.beginPath(); mx.ellipse(px, py, 40, 22, 0, 0, Math.PI * 2); mx.fill();
      mx.fillStyle = C.blue;
      mx.beginPath(); mx.ellipse(px - 4, py - 3, 33, 16, 0, 0, Math.PI * 2); mx.fill();
      mx.fillStyle = "#a8d0ff";
      for (i = 0; i < 6; i++) mx.fillRect(px - 24 + i * 9, py - 8 + (i % 2) * 7, 5, 1);
    }
    // flowers sprinkled on the grass
    var flowers = [C.red, C.yellow, C.white, C.blue, "#ff9ad0"];
    for (i = 0; i < 2600; i++) {
      x = r() * MW; y = r() * MH;
      var d = distAt(x, y);
      if (d < RH + CURB + 6) continue;
      if (d >= HEDGE - 2 && d < HEDGE + HEDGE_T + 2) continue;
      mx.fillStyle = flowers[Math.floor(r() * flowers.length)];
      mx.fillRect(x | 0, y | 0, 1, 1);
    }
    // trees: a few inside the verge (obstacles), lots outside the hedge (decor)
    for (i = 0; i < 900; i++) {
      x = 10 + r() * (MW - 20); y = 10 + r() * (MH - 20);
      var rad = 7 + r() * 6;
      var dd = distAt(x, y);
      var ok = dd > HEDGE + HEDGE_T + rad + 2;
      if (!ok) continue;
      if (Math.hypot(x - 560, y - 470) < 60) continue;
      var clash = false;
      for (var j = 0; j < trees.length; j++) if (Math.hypot(trees[j].x - x, trees[j].y - y) < trees[j].r + rad + 2) { clash = true; break; }
      if (clash) continue;
      trees.push({ x: x, y: y, r: rad, solid: false });
    }
    var verge = 0;
    for (i = 0; i < 400 && verge < 14; i++) {
      var k = Math.floor(r() * path.n);
      if (Math.abs(path.curv[k]) < 0.01) continue;
      var side = path.curv[k] > 0 ? -1 : 1; // outside of the corner
      var off = RH + CURB + 14 + r() * 16;
      x = path.x[k] + path.nx[k] * side * off; y = path.y[k] + path.ny[k] * side * off;
      if (distAt(x, y) < RH + CURB + 10 || distAt(x, y) > HEDGE - 8) continue;
      trees.push({ x: x, y: y, r: 7, solid: true });
      verge++;
    }
    trees.sort(function (a, b) { return a.y - b.y; });
    trees.forEach(function (t) { tree(mx, t.x, t.y, t.r); });
    // start grid + checkered line
    var a = Math.atan2(path.y[1] - path.y[0], path.x[1] - path.x[0]);
    mx.save();
    mx.translate(path.x[0], path.y[0]);
    mx.rotate(a);
    for (var yy = -RH; yy < RH; yy += 4) {
      for (var xx = 0; xx < 8; xx += 4) {
        mx.fillStyle = ((yy + RH) / 4 + xx / 4) % 2 ? "#ffffff" : C.navy;
        mx.fillRect(xx, yy, 4, 4);
      }
    }
    mx.strokeStyle = "rgba(255,255,255,0.8)";
    mx.lineWidth = 1;
    [[-22, -10], [-22, 10], [-44, -10], [-44, 10]].forEach(function (g) {
      mx.strokeRect(g[0] - 7.5, g[1] - 6.5, 15, 13);
    });
    mx.restore();
    // grandstand with striped awning on the outside of the start straight
    var gx = 330, gy = 760, gw = 300;
    mx.fillStyle = "rgba(11,26,42,0.35)";
    mx.fillRect(gx + 4, gy + 4, gw, 34);
    mx.fillStyle = "#9aa3b5";
    mx.fillRect(gx, gy, gw, 34);
    for (var row = 0; row < 5; row++) {
      mx.fillStyle = row % 2 ? "#c8ccd8" : "#b0b6c4";
      mx.fillRect(gx + 2, gy + 10 + row * 5, gw - 4, 4);
      for (var cx = gx + 3; cx < gx + gw - 3; cx += 2) {
        if (r() < 0.8) {
          var cc = r();
          mx.fillStyle = cc < 0.2 ? C.red : cc < 0.4 ? C.blue : cc < 0.6 ? C.yellow : cc < 0.75 ? "#ffffff" : "#f0b080";
          mx.fillRect(cx, gy + 11 + row * 5, 1, 2);
        }
      }
    }
    for (i = 0; i < gw; i += 10) {
      mx.fillStyle = (i / 10) % 2 ? "#ffffff" : C.red;
      mx.fillRect(gx + i, gy, 10, 8);
    }
    mx.fillStyle = C.navy;
    mx.fillRect(gx, gy + 8, gw, 1);
    // flags on poles
    for (i = 0; i < 5; i++) {
      var fx = gx + 20 + i * 64;
      mx.fillStyle = C.navy;
      mx.fillRect(fx, gy - 14, 1, 14);
      mx.fillStyle = [C.red, C.yellow, C.blue, C.grassL, C.white][i];
      mx.fillRect(fx + 1, gy - 14, 7, 5);
    }
  }

  // ------------------------------------------------------------ sprites
  function kartSprite(body, dark, light, steer, wheelPhase) {
    var c = cnv(14, 10), x = c.getContext("2d");
    function R(a, b, w, h, col) { x.fillStyle = col; x.fillRect(a, b, w, h); }
    var tread = wheelPhase ? "#2a3446" : C.navy;
    R(1, 0, 4, 2, C.navy); R(1, 8, 4, 2, C.navy);
    R(9 + steer, 0, 3, 2, C.navy); R(9 + steer, 8, 3, 2, C.navy);
    R(2, 0, 1, 2, tread); R(2, 8, 1, 2, tread);
    R(0, 2, 2, 6, "#3a4458");
    R(2, 2, 10, 6, body);
    R(12, 3, 2, 4, body);
    R(2, 2, 10, 1, light);
    R(2, 7, 10, 1, dark);
    R(13, 3, 1, 4, dark);
    R(1, 3, 1, 4, "#9aa3b5");
    // driver: helmet + visor
    R(5, 3, 4, 4, "#ffffff");
    R(6, 3, 2, 1, "#ffffff");
    R(8, 4, 1, 2, C.navy);
    R(5, 4, 1, 2, light);
    R(9, 4, 2, 2, "#2a3446");
    return c;
  }

  function itemBox(col) {
    var c = cnv(11, 11), x = c.getContext("2d");
    x.fillStyle = C.navy; x.fillRect(0, 1, 11, 9); x.fillRect(1, 0, 9, 11);
    x.fillStyle = col; x.fillRect(1, 1, 9, 9);
    x.fillStyle = "rgba(255,255,255,0.55)"; x.fillRect(1, 1, 9, 2); x.fillRect(1, 1, 2, 9);
    var q = ["01110", "10001", "00010", "00100", "00000", "00100"];
    x.fillStyle = "#ffffff";
    for (var yy = 0; yy < q.length; yy++) for (var xx = 0; xx < 5; xx++) if (q[yy][xx] === "1") x.fillRect(3 + xx, 2 + yy, 1, 1);
    return c;
  }

  function itemIcon(kind) {
    var c = cnv(16, 16), x = c.getContext("2d");
    function R(a, b, w, h, col) { x.fillStyle = col; x.fillRect(a, b, w, h); }
    if (kind === "boost") {
      // turbo canister with a flame
      R(4, 3, 8, 10, C.navy);
      R(5, 4, 6, 8, C.red);
      R(5, 4, 2, 8, "#ff9a9a");
      R(6, 1, 4, 2, "#9aa3b5");
      R(5, 7, 6, 2, C.yellow);
      R(6, 13, 4, 2, "#ff9a3a");
      R(7, 14, 2, 2, C.yellow);
    } else {
      // oil drum
      R(3, 3, 10, 11, C.navy);
      R(4, 4, 8, 9, "#3a4458");
      R(4, 6, 8, 1, "#6b7080");
      R(4, 10, 8, 1, "#6b7080");
      R(5, 4, 2, 9, "#5a6478");
      R(6, 1, 4, 2, C.navy);
      R(10, 12, 4, 3, C.navy);
      R(11, 12, 2, 1, C.blue);
    }
    return c;
  }

  function boostPad() {
    var c = cnv(22, 16), x = c.getContext("2d");
    x.fillStyle = C.navy; x.fillRect(0, 0, 22, 16);
    x.fillStyle = "#3a4458"; x.fillRect(1, 1, 20, 14);
    var pts = [[0, 0], [1, 1], [2, 2], [3, 3], [2, 4], [1, 5], [0, 6]];
    for (var j = 0; j < 3; j++) {
      for (var k = 0; k < pts.length; k++) {
        x.fillStyle = C.yellow;
        x.fillRect(3 + j * 6 + pts[k][0], 4 + pts[k][1], 2, 1);
      }
    }
    return c;
  }

  // ------------------------------------------------------------ api
  var api = {
    C: C, MW: MW, MH: MH, RH: RH, HEDGE: HEDGE, W: W, H: H,
    path: path, trees: trees,
    surfaceAt: surfaceAt, wallHit: wallHit, nearestIdx: nearestIdx, distAt: distAt,
    MINI: 0.054,
    mulberry: mulberry, radial: radial, cnv: cnv,
  };

  api.build = function () {
    buildPath();
    buildField();
    paintMap();
    api.map = map;
    var defs = [
      { body: C.yellow, dark: "#b89400", light: "#fff07a" },
      { body: C.red, dark: "#b82a2a", light: "#ff9a9a" },
      { body: C.blue, dark: "#2a5ac0", light: "#9ac0ff" },
      { body: C.grassL, dark: "#2f8a3a", light: "#b0f0a0" },
    ];
    api.karts = defs.map(function (d) {
      return {
        L: [kartSprite(d.body, d.dark, d.light, -1, 0), kartSprite(d.body, d.dark, d.light, -1, 1)],
        S: [kartSprite(d.body, d.dark, d.light, 0, 0), kartSprite(d.body, d.dark, d.light, 0, 1)],
        R: [kartSprite(d.body, d.dark, d.light, 1, 0), kartSprite(d.body, d.dark, d.light, 1, 1)],
        color: d.body,
      };
    });
    api.boxes = [C.red, C.yellow, C.blue, C.grassL].map(itemBox);
    api.icons = { boost: itemIcon("boost"), oil: itemIcon("oil") };
    api.pad = boostPad();
    api.flame = radial(14, "#ff9a3a", 0.95);
    api.glowY = radial(40, C.yellow, 0.6);
    api.shadow = (function () {
      var c = cnv(16, 12), x = c.getContext("2d");
      x.fillStyle = "rgba(11,26,42,0.35)";
      x.beginPath(); x.ellipse(8, 6, 8, 6, 0, 0, Math.PI * 2); x.fill();
      return c;
    })();
    // mini map
    var mm = cnv(Math.ceil(MW * api.MINI), Math.ceil(MH * api.MINI)), mmx = mm.getContext("2d");
    mmx.lineJoin = "round";
    mmx.beginPath();
    for (var i = 0; i <= path.n; i++) {
      var k = i % path.n;
      if (i === 0) mmx.moveTo(path.x[k] * api.MINI, path.y[k] * api.MINI);
      else mmx.lineTo(path.x[k] * api.MINI, path.y[k] * api.MINI);
    }
    mmx.strokeStyle = C.navy;
    mmx.lineWidth = 4;
    mmx.stroke();
    mmx.strokeStyle = "#c8ccd8";
    mmx.lineWidth = 2;
    mmx.stroke();
    api.mini = mm;
    // logo: chunky outlined letters, yellow → orange
    var txt = "TURBO KARTS", sc = 4;
    var tw = global.Arcade.textWidth(txt, sc), th = 7 * sc;
    var mask = cnv(tw + 8, th + 8);
    global.Arcade.text(mask.getContext("2d"), txt, 4, 4, { scale: sc, color: "#ffffff" });
    var grad = cnv(mask.width, mask.height), gx = grad.getContext("2d");
    for (var yy = 0; yy < mask.height; yy++) {
      var t = (yy - 4) / th;
      gx.fillStyle = t < 0.3 ? "#fff07a" : t < 0.55 ? C.yellow : t < 0.8 ? "#ffb000" : "#ff8a00";
      gx.fillRect(0, yy, mask.width, 1);
    }
    var fill = cnv(mask.width, mask.height), fx = fill.getContext("2d");
    fx.drawImage(mask, 0, 0);
    fx.globalCompositeOperation = "source-in";
    fx.drawImage(grad, 0, 0);
    function tint(col) {
      var c = cnv(mask.width, mask.height), x = c.getContext("2d");
      x.drawImage(mask, 0, 0);
      x.globalCompositeOperation = "source-in";
      x.fillStyle = col;
      x.fillRect(0, 0, c.width, c.height);
      return c;
    }
    var ink = tint(C.navy), red = tint(C.red);
    var logo = cnv(mask.width + 6, mask.height + 6), lx = logo.getContext("2d");
    for (var oy = 0; oy <= 4; oy++) lx.drawImage(red, 3 + Math.min(oy, 2), 3 + oy);
    for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) if (dx * dx + dy * dy <= 5) lx.drawImage(ink, 1 + dx, 1 + dy);
    lx.drawImage(fill, 1, 1);
    api.logo = logo;
  };

  global.KartTrack = api;
})(window);
