/* Drift Kings — circuit geometry, distance field, night-city map art, sprites. */
(function (global) {
  "use strict";

  var W = 320, H = 180;
  var MW = 1120, MH = 760;
  var RH = 28, CURB = 5, RUN = 10, WALL = RH + CURB + RUN, WALL_T = 5, FIELD_R = WALL + WALL_T + 26;
  var SPACING = 6;
  var C = {
    ink: "#05060c", night: "#1a1d2e", slate: "#3a3f5a", pink: "#ff2e63", cyan: "#2ef2ff", yellow: "#ffe066", gray: "#9aa3b5",
  };
  var CP = [
    [190, 640], [430, 660], [670, 650], [880, 610],
    [990, 520], [1010, 400],
    [960, 290], [860, 250], [770, 300], [740, 400],
    [670, 470], [565, 445],
    [505, 350], [530, 240], [470, 135],
    [350, 105], [235, 150],
    [200, 255], [290, 345], [255, 450],
    [150, 480], [115, 570],
  ];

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
    g.addColorStop(0.45, rgba(hex, a0 * 0.35));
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
      path.nx[i] = -dy / l;   // right-hand normal (screen coords)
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
    field.fill(999 * 999);
    var N = path.n, R = FIELD_R, R2 = R * R;
    for (var k = 0; k < N; k++) {
      var ax = path.x[k], ay = path.y[k], bx = path.x[(k + 1) % N], by = path.y[(k + 1) % N];
      var dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
      var x0 = Math.max(0, Math.floor(Math.min(ax, bx) - R)), x1 = Math.min(MW - 1, Math.ceil(Math.max(ax, bx) + R));
      var y0 = Math.max(0, Math.floor(Math.min(ay, by) - R)), y1 = Math.min(MH - 1, Math.ceil(Math.max(ay, by) + R));
      for (var y = y0; y <= y1; y++) {
        var py = y + 0.5 - ay;
        var row = y * MW;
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
    for (var i = 0; i < field.length; i++) field[i] = field[i] >= 999 * 999 ? 999 : Math.sqrt(field[i]);
  }

  function distAt(x, y) {
    var ix = x | 0, iy = y | 0;
    if (ix < 0 || iy < 0 || ix >= MW || iy >= MH) return 999;
    return field[iy * MW + ix];
  }

  function nearestIdx(x, y, hint) {
    var ix = x | 0, iy = y | 0;
    if (ix >= 0 && iy >= 0 && ix < MW && iy < MH && field[iy * MW + ix] < 999) return nearest[iy * MW + ix];
    var N = path.n, best = hint || 0, bd = 1e18;
    var span = hint == null ? N : 40;
    for (var j = -span; j <= span; j++) {
      var k = (((hint || 0) + j) % N + N) % N;
      var d = (path.x[k] - x) * (path.x[k] - x) + (path.y[k] - y) * (path.y[k] - y);
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  }

  // Exact closest point on the centreline near index k.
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

  /** Returns { nx, ny, pen } (normal points back toward the track) or null. */
  function wallHit(x, y, r, hint) {
    var d = distAt(x, y);
    if (d + r <= WALL) return null;
    var k = nearestIdx(x, y, hint);
    var c = closest(x, y, k);
    var dd = c[2] || 0.001;
    var nx = (c[0] - x) / dd, ny = (c[1] - y) / dd;
    return { nx: nx, ny: ny, pen: dd + r - WALL };
  }

  function surfaceAt(x, y) {
    var d = distAt(x, y);
    return d < RH ? 0 : d < RH + CURB ? 1 : 2;
  }

  // ------------------------------------------------------------ map art
  var map, skidLayer, skidCtx;

  function paintMap() {
    map = cnv(MW, MH);
    var mx = map.getContext("2d");
    var img = mx.createImageData(MW, MH), D = img.data;
    var N = path.n;
    var cornerK = new Uint8Array(N);
    for (var i = 0; i < N; i++) cornerK[i] = Math.abs(path.curv[i]) > 0.011 ? 1 : 0;
    // widen corner flags a little so curbs run past the apex
    var wide = new Uint8Array(N);
    for (i = 0; i < N; i++) if (cornerK[i]) for (var j = -5; j <= 5; j++) wide[(i + j + N) % N] = 1;
    for (var y = 0; y < MH; y++) {
      for (var x = 0; x < MW; x++) {
        var p = y * MW + x, o = p * 4;
        var d = field[p], k = nearest[p];
        var h = ((x * 73856093) ^ (y * 19349663)) >>> 0;
        var nz = (h % 7) - 3;
        var r, g, b;
        if (d < RH - 3) {
          r = 40 + nz; g = 44 + nz; b = 66 + nz;
          if ((h & 255) < 8) { r += 12; g += 12; b += 16; }
          if (d < 0.9 && (k % 8) < 4) { r = 70; g = 76; b = 104; }
        } else if (d < RH - 1.5) {
          r = 150; g = 158; b = 184;
        } else if (d < RH) {
          r = 40; g = 44; b = 66;
        } else if (d < RH + CURB) {
          if (wide[k]) {
            if (((k >> 1) & 1) === 0) { r = 255; g = 46; b = 99; } else { r = 236; g = 240; b = 255; }
            if (d > RH + CURB - 1.2) { r = (r * 0.6) | 0; g = (g * 0.6) | 0; b = (b * 0.6) | 0; }
          } else {
            r = 30 + nz; g = 33 + nz; b = 50 + nz;
          }
        } else if (d < WALL) {
          r = 21 + nz; g = 23 + nz; b = 36 + nz;
          if ((h & 255) < 10) { r += 8; g += 8; b += 10; }
        } else if (d < WALL + WALL_T) {
          var u = d - WALL;
          if (wide[k]) {
            var tire = ((k >> 1) % 3) === 0;
            if (tire) { r = 255; g = 46; b = 99; } else { r = 22; g = 24; b = 34; }
            if (u < 1.2) { r = Math.min(255, r + 50); g = Math.min(255, g + 50); b = Math.min(255, b + 50); }
          } else {
            r = 154; g = 163; b = 181;
            if (u < 1.3) { r = 46; g = 242; b = 255; }
            else if (u > WALL_T - 1.5) { r = 92; g = 98; b = 118; }
            if (k % 10 === 0 && u >= 1.3) { r -= 40; g -= 40; b -= 40; }
          }
        } else if (d < WALL + WALL_T + 2.5) {
          r = 3; g = 3; b = 7;
        } else if (d < 999) {
          r = 17 + (nz >> 1); g = 19 + (nz >> 1); b = 31 + (nz >> 1);
        } else {
          r = 14; g = 15; b = 26;
        }
        D[o] = r; D[o + 1] = g; D[o + 2] = b; D[o + 3] = 255;
      }
    }
    mx.putImageData(img, 0, 0);
    paintCity(mx);
    paintTrackside(mx);
    skidLayer = cnv(MW, MH);
    skidCtx = skidLayer.getContext("2d");
    skidCtx.lineCap = "round";
  }

  function farRect(x0, y0, w, h) {
    for (var y = y0; y <= y0 + h; y += 5) {
      for (var x = x0; x <= x0 + w; x += 5) {
        var xx = Math.min(MW - 1, Math.max(0, x | 0)), yy = Math.min(MH - 1, Math.max(0, y | 0));
        if (field[yy * MW + xx] < 999) return false;
      }
    }
    return true;
  }

  function paintCity(mx) {
    var r = mulberry(42);
    var B = 84, ST = 14;
    var roofs = ["#22263c", "#282c46", "#1e2236", "#2c3150", "#252a42"];
    var neon = [C.pink, C.cyan, C.yellow, C.pink, C.cyan];
    var lights = [];
    for (var by = -1; by * B < MH; by++) {
      for (var bx = -1; bx * B < MW; bx++) {
        var ox = bx * B + ((by & 1) ? 30 : 0), oy = by * B;
        // streets: lane dashes
        mx.fillStyle = "#30354e";
        for (var sx = ox; sx < ox + B; sx += 10) if (farRect(sx, oy + B - ST / 2, 5, 1)) mx.fillRect(sx, oy + B - ST / 2, 5, 1);
        if (farRect(ox + 2, oy + 2, 3, 3) && r() < 0.6) lights.push([ox + 3, oy + 3]);
        var x0 = ox + ST / 2, y0 = oy + ST / 2, w = B - ST, h = B - ST;
        if (!farRect(x0 - 3, y0 - 3, w + 6, h + 6)) {
          // partial block: try a smaller building in each quadrant
          for (var q = 0; q < 4; q++) {
            var qx = x0 + (q & 1) * (w / 2), qy = y0 + (q >> 1) * (h / 2);
            if (farRect(qx - 2, qy - 2, w / 2 + 2, h / 2 + 2)) building(mx, r, qx + 2, qy + 2, w / 2 - 4, h / 2 - 4, roofs, neon);
          }
          continue;
        }
        // sidewalk
        mx.fillStyle = "#1a1d2e";
        mx.fillRect(x0 - 3, y0 - 3, w + 6, h + 6);
        if (r() < 0.12) {
          // a little park
          mx.fillStyle = "#0d1a1e";
          mx.fillRect(x0, y0, w, h);
          for (var tr = 0; tr < 10; tr++) {
            var tx = x0 + 6 + r() * (w - 12), ty = y0 + 6 + r() * (h - 12);
            mx.fillStyle = "#123a3a";
            mx.fillRect(tx - 3, ty - 3, 7, 7);
            mx.fillStyle = "#1d5a54";
            mx.fillRect(tx - 2, ty - 3, 4, 2);
          }
          continue;
        }
        if (r() < 0.5) {
          var sw = Math.floor(w * (0.4 + r() * 0.2));
          building(mx, r, x0, y0, sw - 2, h, roofs, neon);
          building(mx, r, x0 + sw + 2, y0, w - sw - 2, h, roofs, neon);
        } else building(mx, r, x0, y0, w, h, roofs, neon);
      }
    }
    lights.forEach(function (l) { lamp(mx, l[0], l[1], "#ffe066", 22, 0.16); });
  }

  function building(mx, r, x, y, w, h, roofs, neon) {
    if (w < 8 || h < 8) return;
    x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
    var roof = roofs[Math.floor(r() * roofs.length)];
    mx.fillStyle = "#020307";
    mx.fillRect(x + 3, y + 3, w, h);
    mx.fillStyle = roof;
    mx.fillRect(x, y, w, h);
    mx.fillStyle = "#4e5574";
    mx.fillRect(x, y, w, 1);
    mx.fillRect(x, y, 1, h);
    mx.fillStyle = "#0a0b14";
    mx.fillRect(x, y + h - 1, w, 1);
    mx.fillRect(x + w - 1, y, 1, h);
    // parapet inset
    mx.fillStyle = "rgba(0,0,0,0.25)";
    mx.fillRect(x + 3, y + 3, w - 6, h - 6);
    mx.fillStyle = roof;
    mx.fillRect(x + 4, y + 4, w - 8, h - 8);
    // rooftop clutter
    var n = 2 + Math.floor(r() * 4);
    for (var i = 0; i < n; i++) {
      var aw = 3 + Math.floor(r() * 6), ah = 3 + Math.floor(r() * 5);
      var ax = x + 6 + Math.floor(r() * Math.max(1, w - 12 - aw)), ay = y + 6 + Math.floor(r() * Math.max(1, h - 12 - ah));
      mx.fillStyle = "#2a2e44";
      mx.fillRect(ax, ay, aw, ah);
      mx.fillStyle = "#5a6078";
      mx.fillRect(ax, ay, aw, 1);
    }
    if (r() < 0.3 && w > 20 && h > 20) {
      // helipad / water tank
      var cx = x + w / 2, cy = y + h / 2;
      mx.fillStyle = "#2a2e44";
      mx.beginPath();
      mx.arc(cx, cy, 6, 0, Math.PI * 2);
      mx.fill();
      mx.fillStyle = "#9aa3b5";
      mx.fillRect(cx - 2, cy - 3, 1, 6);
      mx.fillRect(cx + 1, cy - 3, 1, 6);
      mx.fillRect(cx - 1, cy, 2, 1);
    }
    // neon edge sign
    if (r() < 0.8) {
      var col = neon[Math.floor(r() * neon.length)];
      var side = Math.floor(r() * 4);
      var len = Math.floor((side < 2 ? w : h) * (0.4 + r() * 0.4));
      var sx, sy, sw2, sh2;
      if (side === 0) { sx = x + 3; sy = y + 1; sw2 = len; sh2 = 1; }
      else if (side === 1) { sx = x + 3; sy = y + h - 2; sw2 = len; sh2 = 1; }
      else if (side === 2) { sx = x + 1; sy = y + 3; sw2 = 1; sh2 = len; }
      else { sx = x + w - 2; sy = y + 3; sw2 = 1; sh2 = len; }
      lampRect(mx, sx, sy, sw2, sh2, col);
    }
  }

  function lamp(mx, x, y, col, rad, a) {
    var gl = radial(rad * 2, col, a);
    mx.globalCompositeOperation = "lighter";
    mx.drawImage(gl, x - rad, y - rad);
    mx.globalCompositeOperation = "source-over";
    mx.fillStyle = "#fff7c0";
    mx.fillRect(x, y, 1, 1);
  }
  function lampRect(mx, x, y, w, h, col) {
    var gl = radial(32, col, 0.22);
    mx.globalCompositeOperation = "lighter";
    var steps = Math.max(1, Math.round(Math.max(w, h) / 10));
    for (var i = 0; i <= steps; i++) {
      var px = x + (w * i) / steps, py = y + (h * i) / steps;
      mx.drawImage(gl, px - 16, py - 16);
    }
    mx.globalCompositeOperation = "source-over";
    mx.fillStyle = col;
    mx.fillRect(x, y, w, h);
    mx.fillStyle = "#ffffff";
    if (w > h) mx.fillRect(x + 1, y, Math.max(1, w - 2), h);
    else mx.fillRect(x, y + 1, w, Math.max(1, h - 2));
    mx.fillStyle = col;
    if (w > h) { mx.fillRect(x, y, 1, h); mx.fillRect(x + w - 1, y, 1, h); }
  }

  function paintTrackside(mx) {
    var N = path.n, i;
    var r = mulberry(7);
    // light poles alternate sides; neon pools at the corners
    for (i = 0; i < N; i += 14) {
      var side = (i / 14) % 2 ? 1 : -1;
      var px = path.x[i] + path.nx[i] * side * (WALL + WALL_T + 4);
      var py = path.y[i] + path.ny[i] * side * (WALL + WALL_T + 4);
      var poolX = path.x[i] + path.nx[i] * side * (RH * 0.4), poolY = path.y[i] + path.ny[i] * side * (RH * 0.4);
      var corner = Math.abs(path.curv[i]) > 0.011;
      var col = corner ? (r() < 0.5 ? C.pink : C.cyan) : "#ffe8b0";
      var gl = radial(100, col, corner ? 0.26 : 0.17);
      mx.globalCompositeOperation = "lighter";
      mx.drawImage(gl, poolX - 50, poolY - 50);
      mx.globalCompositeOperation = "source-over";
      mx.fillStyle = "#2a2e44";
      mx.fillRect(Math.round(px) - 1, Math.round(py) - 1, 3, 3);
      mx.fillStyle = "#fff7c0";
      mx.fillRect(Math.round(px), Math.round(py), 1, 1);
    }
    // soft cyan glow along the neon barrier edge on the straights
    var cg = radial(18, C.cyan, 0.16);
    mx.globalCompositeOperation = "lighter";
    for (i = 0; i < N; i += 2) {
      if (Math.abs(path.curv[i]) > 0.008) continue;
      for (var sd2 = -1; sd2 <= 1; sd2 += 2) {
        var gx2 = path.x[i] + path.nx[i] * sd2 * (WALL + 0.5), gy2 = path.y[i] + path.ny[i] * sd2 * (WALL + 0.5);
        mx.drawImage(cg, gx2 - 9, gy2 - 9);
      }
    }
    mx.globalCompositeOperation = "source-over";
    // tyre stacks just outside the barrier at the apexes
    for (i = 0; i < N; i++) {
      var c = path.curv[i];
      if (Math.abs(c) < 0.016 || i % 4) continue;
      var sd = c > 0 ? -1 : 1; // outside of the corner
      var tx = path.x[i] + path.nx[i] * sd * (WALL + WALL_T + 5), ty = path.y[i] + path.ny[i] * sd * (WALL + WALL_T + 5);
      mx.fillStyle = "#05060c";
      mx.beginPath();
      mx.arc(tx, ty, 3, 0, Math.PI * 2);
      mx.fill();
      mx.fillStyle = "#2a2e44";
      mx.fillRect(Math.round(tx) - 1, Math.round(ty) - 1, 2, 2);
    }
    // start / finish line
    var a = Math.atan2(path.y[1] - path.y[0], path.x[1] - path.x[0]);
    mx.save();
    mx.translate(path.x[0], path.y[0]);
    mx.rotate(a);
    for (var yy = -RH; yy < RH; yy += 3) {
      for (var xx = 0; xx < 6; xx += 3) {
        mx.fillStyle = ((yy + RH) / 3 + xx / 3) % 2 ? "#e8ecff" : "#05060c";
        mx.fillRect(xx, yy, 3, 3);
      }
    }
    mx.restore();
    // painted logo on the main straight
    var k = 26;
    global.Arcade.text(mx, "DRIFT KINGS", path.x[k], path.y[k] - 7, { scale: 2, color: "rgba(255,46,99,0.28)", align: "center" });
    // grandstand along the start straight (outside, below)
    var gx0 = 260, gx1 = 600, gy = 716;
    mx.fillStyle = "#0a0b14";
    mx.fillRect(gx0 - 2, gy - 2, gx1 - gx0 + 4, 30);
    for (var row = 0; row < 5; row++) {
      mx.fillStyle = row % 2 ? "#1a1d2e" : "#22263a";
      mx.fillRect(gx0, gy + row * 5, gx1 - gx0, 4);
      for (var cx = gx0 + 1; cx < gx1; cx += 2) {
        if (r() < 0.75) {
          var cc = r();
          mx.fillStyle = cc < 0.25 ? C.pink : cc < 0.45 ? C.cyan : cc < 0.6 ? C.yellow : cc < 0.8 ? "#e8ecff" : "#5a6078";
          mx.fillRect(cx, gy + row * 5 + 1, 1, 2);
        }
      }
    }
    mx.fillStyle = "#3a3f5a";
    mx.fillRect(gx0 - 2, gy + 26, gx1 - gx0 + 4, 2);
    lampRect(mx, gx0, gy - 4, gx1 - gx0, 1, C.pink);
  }

  // ------------------------------------------------------------ skid layer
  function skid(x1, y1, x2, y2, a) {
    skidCtx.lineWidth = 2;
    skidCtx.strokeStyle = "rgba(4,3,10," + a * 2.2 + ")";
    skidCtx.beginPath();
    skidCtx.moveTo(x1, y1);
    skidCtx.lineTo(x2, y2);
    skidCtx.stroke();
    skidCtx.lineWidth = 1;
    skidCtx.strokeStyle = "rgba(255,46,99," + a * 0.45 + ")";
    skidCtx.stroke();
  }
  function clearSkids() {
    if (skidCtx) skidCtx.clearRect(0, 0, MW, MH);
  }

  // ------------------------------------------------------------ sprites
  function carSprite(body, dark, light, stripe, glass, steer) {
    var c = cnv(18, 10), x = c.getContext("2d");
    function R(a, b, w, h, col) { x.fillStyle = col; x.fillRect(a, b, w, h); }
    // wheels (front ones shift with steering)
    R(2, 0, 4, 1, "#05060c"); R(2, 9, 4, 1, "#05060c");
    R(12 + steer, 0, 4, 1, "#05060c"); R(12 + steer, 9, 4, 1, "#05060c");
    // body
    R(1, 1, 16, 8, body);
    R(0, 2, 1, 6, dark);
    R(17, 2, 1, 6, body);
    R(1, 1, 16, 1, dark);
    R(1, 8, 16, 1, dark);
    R(2, 2, 15, 1, light);
    // stripe
    R(1, 4, 17, 2, stripe);
    // glass + roof
    R(10, 2, 2, 6, glass);
    R(11, 3, 1, 1, "#2ef2ff");
    R(6, 2, 4, 6, light);
    R(6, 4, 4, 2, stripe);
    R(5, 2, 1, 6, glass);
    // spoiler
    R(0, 1, 2, 8, dark);
    // lights
    R(17, 2, 1, 1, "#fff8d0"); R(17, 7, 1, 1, "#fff8d0");
    R(0, 2, 1, 1, "#ff6080"); R(0, 7, 1, 1, "#ff6080");
    return c;
  }

  var cones = [];
  function placeCones() {
    var N = path.n;
    for (var i = 0; i < N; i++) {
      var c = path.curv[i];
      if (Math.abs(c) < 0.017) continue;
      var isMax = true;
      for (var j = -8; j <= 8; j++) if (Math.abs(path.curv[(i + j + N) % N]) > Math.abs(c)) isMax = false;
      if (!isMax) continue;
      var inside = c > 0 ? 1 : -1;
      [-7, 0, 7].forEach(function (o) {
        var k = (i + o + N) % N;
        cones.push({ x: path.x[k] + path.nx[k] * inside * (RH + 2), y: path.y[k] + path.ny[k] * inside * (RH + 2) });
      });
    }
  }

  var puffs = {};
  function puff(col) {
    if (!puffs[col]) puffs[col] = radial(16, col, 0.9);
    return puffs[col];
  }

  var api = {
    C: C, MW: MW, MH: MH, RH: RH, WALL: WALL,
    path: path, cones: cones,
    surfaceAt: surfaceAt, wallHit: wallHit, nearestIdx: nearestIdx, distAt: distAt,
    skid: skid, clearSkids: clearSkids, puff: puff,
    MINI: 0.055,
  };

  api.build = function () {
    buildPath();
    buildField();
    paintMap();
    placeCones();
    api.map = map;
    api.skidLayer = skidLayer;
    api.carS = carSprite("#ff2e63", "#a8143e", "#ff7a9a", "#f4f6ff", "#05060c", 0);
    api.carL = carSprite("#ff2e63", "#a8143e", "#ff7a9a", "#f4f6ff", "#05060c", -1);
    api.carR = carSprite("#ff2e63", "#a8143e", "#ff7a9a", "#f4f6ff", "#05060c", 1);
    api.ghostImg = carSprite("#2ef2ff", "#128a9a", "#a8fbff", "#05060c", "#05313a", 0);
    var cone = cnv(7, 7), cx = cone.getContext("2d");
    cx.fillStyle = "#3a3f5a"; cx.fillRect(1, 1, 5, 5); cx.fillRect(0, 2, 7, 3); cx.fillRect(2, 0, 3, 7);
    cx.fillStyle = "#ffe066"; cx.fillRect(2, 2, 3, 3);
    cx.fillStyle = "#ffffff"; cx.fillRect(3, 3, 1, 1);
    api.cone = cone;
    var cd = cnv(7, 4), cdx = cd.getContext("2d");
    cdx.fillStyle = "#ffe066"; cdx.fillRect(0, 1, 6, 2); cdx.fillRect(1, 0, 3, 4);
    cdx.fillStyle = "#ffffff"; cdx.fillRect(3, 1, 1, 2);
    cdx.fillStyle = "#3a3f5a"; cdx.fillRect(6, 0, 1, 4);
    api.coneDown = cd;
    api.underglow = radial(40, C.cyan, 0.5);
    api.tailGlow = radial(16, "#ff2e63", 0.95);
    api.greenGlow = radial(28, "#5dff9a", 0.9);
    var beam = cnv(64, 40), bx = beam.getContext("2d");
    var bg = bx.createLinearGradient(0, 0, 64, 0);
    bg.addColorStop(0, "rgba(255,248,208,0.32)");
    bg.addColorStop(1, "rgba(255,248,208,0)");
    bx.fillStyle = bg;
    bx.beginPath();
    bx.moveTo(0, 17); bx.lineTo(64, 0); bx.lineTo(64, 40); bx.lineTo(0, 23);
    bx.closePath();
    bx.fill();
    api.beam = beam;
    // mini map
    var mm = cnv(Math.ceil(MW * api.MINI), Math.ceil(MH * api.MINI)), mmx = mm.getContext("2d");
    mmx.lineJoin = "round";
    mmx.beginPath();
    for (var i = 0; i <= path.n; i++) {
      var k = i % path.n;
      if (i === 0) mmx.moveTo(path.x[k] * api.MINI, path.y[k] * api.MINI);
      else mmx.lineTo(path.x[k] * api.MINI, path.y[k] * api.MINI);
    }
    mmx.strokeStyle = "#3a3f5a";
    mmx.lineWidth = 3.5;
    mmx.stroke();
    mmx.strokeStyle = "#9aa3b5";
    mmx.lineWidth = 1;
    mmx.stroke();
    mmx.fillStyle = "#ffffff";
    mmx.fillRect(Math.round(path.x[0] * api.MINI) - 1, Math.round(path.y[0] * api.MINI) - 2, 2, 4);
    api.mini = mm;
    // vignette + title shade
    var v = cnv(W, H), vx = v.getContext("2d");
    var vg = vx.createRadialGradient(W / 2, H / 2, 80, W / 2, H / 2, 200);
    vg.addColorStop(0, "rgba(5,6,12,0)");
    vg.addColorStop(1, "rgba(5,6,12,0.4)");
    vx.fillStyle = vg;
    vx.fillRect(0, 0, W, H);
    api.vignette = v;
    var ts = cnv(W, H), tx = ts.getContext("2d");
    var tg = tx.createLinearGradient(0, 0, 0, H);
    tg.addColorStop(0, "rgba(5,6,12,0.7)");
    tg.addColorStop(0.42, "rgba(5,6,12,0.15)");
    tg.addColorStop(0.78, "rgba(5,6,12,0.12)");
    tg.addColorStop(1, "rgba(5,6,12,0.75)");
    tx.fillStyle = tg;
    tx.fillRect(0, 0, W, H);
    api.titleShade = ts;
    // neon logo
    var txt = "DRIFT KINGS", sc = 4;
    var lw = global.Arcade.textWidth(txt, sc) + 4, lh = 7 * sc + 4;
    var logo = cnv(lw, lh), lx = logo.getContext("2d");
    global.Arcade.text(lx, txt, 2, 2, { scale: sc, color: C.pink });
    // thin white core: the glyph mask eroded by intersecting shifted copies
    var core = cnv(lw, lh), kx = core.getContext("2d");
    global.Arcade.text(kx, txt, 2, 2, { scale: sc, color: "#ffffff" });
    kx.globalCompositeOperation = "destination-in";
    kx.drawImage(logo, 1, 1);
    kx.drawImage(logo, -1, -1);
    lx.drawImage(core, 0, 0);
    api.logo = logo;
    var glowC = cnv(lw + 24, lh + 24), gx = glowC.getContext("2d");
    gx.globalAlpha = 0.09;
    for (var oy = -8; oy <= 8; oy += 2) for (var ox = -8; ox <= 8; ox += 2) if (ox * ox + oy * oy <= 64) gx.drawImage(logo, 12 + ox, 12 + oy);
    api.logoGlow = glowC;
  };

  global.DriftTrack = api;
})(window);
