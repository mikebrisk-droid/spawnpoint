/* Powder — procedural pixel art: snow, pines, rocks, moguls, flags, skier, beast. */
(function (global) {
  "use strict";

  var W = 320, H = 180;
  var C = { navy: "#1d2b4a", blue: "#3a6fa8", ice: "#9fd0ff", white: "#e8f4ff", red: "#ff4f6b", green: "#2f8a5a" };
  var STEPS = 11, MAX_A = 1.38;

  function cnv(w, h) {
    var c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }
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
  function painter(x) {
    return function (a, b, w, h, col) {
      if (w <= 0 || h <= 0) return;
      x.fillStyle = col;
      x.fillRect(a, b, w, h);
    };
  }
  function line(x, x0, y0, x1, y1, col) {
    x.fillStyle = col;
    var n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) + 1;
    for (var i = 0; i <= n; i++) {
      var t = i / n;
      x.fillRect(Math.round(x0 + (x1 - x0) * t), Math.round(y0 + (y1 - y0) * t), 1, 1);
    }
  }

  // ------------------------------------------------------------ snow
  var snow;
  function makeSnow() {
    var tile = cnv(W, 64), x = tile.getContext("2d"), r = mulberry(5);
    x.fillStyle = C.white;
    x.fillRect(0, 0, W, 64);
    // soft wind drifts (wrap vertically)
    for (var i = 0; i < 26; i++) {
      var dx = r() * W, dy = r() * 64, len = 20 + r() * 50;
      for (var k = 0; k < len; k++) {
        var px = (dx + k) % W, py = (dy + k * 0.35) % 64;
        x.fillStyle = "#d6eaff";
        x.fillRect(px | 0, py | 0, 1, 1);
        x.fillStyle = "#f4faff";
        x.fillRect(px | 0, ((py | 0) + 63) % 64, 1, 1);
      }
    }
    for (i = 0; i < 220; i++) {
      x.fillStyle = r() < 0.5 ? "#ffffff" : r() < 0.5 ? "#c8e2ff" : "#b8d8ff";
      x.fillRect((r() * W) | 0, (r() * 64) | 0, 1, 1);
    }
    snow = cnv(W, 64 * 4);
    var sx = snow.getContext("2d");
    for (i = 0; i < 4; i++) sx.drawImage(tile, 0, i * 64);
  }

  // ------------------------------------------------------------ props
  function makePine(w, h, seed) {
    var c = cnv(w + 4, h + 3), x = c.getContext("2d"), R = painter(x), r = mulberry(seed);
    x.fillStyle = "rgba(58,111,168,0.28)";
    x.beginPath();
    x.ellipse(w / 2 + 3, h, w / 2, 2.5, 0, 0, Math.PI * 2);
    x.fill();
    R(Math.floor(w / 2) - 1, h - 4, 2, 4, "#5a3a2a");
    var tiers = 3, avail = h - 4, th = avail / tiers;
    for (var i = 0; i < tiers; i++) {
      var top = Math.round(i * th * 0.78), bot = Math.round(top + th + 3);
      var maxHalf = (w / 2 - 1) * (0.55 + 0.45 * ((i + 1) / tiers));
      for (var y = top; y <= bot; y++) {
        var half = Math.round(((y - top) / Math.max(1, bot - top)) * maxHalf);
        var cx = Math.floor(w / 2);
        R(cx - half, y, half * 2 + 1, 1, C.green);
        R(cx + Math.max(0, half - 1), y, 1, 1, "#1d5a3a");
        R(cx - half, y, 1, 1, "#1d5a3a");
        // snow on the upper left of each tier
        if (y < top + (bot - top) * 0.45) R(cx - half, y, Math.max(1, half), 1, C.white);
        else if (r() < 0.12) R(cx - half + Math.floor(r() * half), y, 2, 1, C.white);
      }
      R(Math.floor(w / 2) - Math.round(maxHalf), bot, Math.round(maxHalf) * 2 + 1, 1, "#1d5a3a");
    }
    R(Math.floor(w / 2), 0, 1, 1, "#ffffff");
    return c;
  }

  function makeRock() {
    var c = cnv(12, 10), x = c.getContext("2d"), R = painter(x);
    x.fillStyle = "rgba(58,111,168,0.28)";
    x.fillRect(2, 8, 10, 2);
    R(1, 3, 10, 6, "#6a7a9a");
    R(2, 2, 7, 1, "#6a7a9a");
    R(7, 4, 4, 5, "#4a5a7a");
    R(1, 8, 10, 1, "#3a4a6a");
    R(2, 1, 6, 2, C.white);
    R(1, 3, 3, 1, C.white);
    R(3, 1, 3, 1, "#ffffff");
    return c;
  }

  function makeMogul() {
    var c = cnv(14, 8), x = c.getContext("2d"), R = painter(x);
    R(2, 4, 11, 3, "#c8dcf2");
    R(1, 3, 11, 3, "#f4faff");
    R(3, 2, 7, 1, "#ffffff");
    R(4, 1, 4, 1, "#ffffff");
    R(9, 5, 4, 2, "#b0cceb");
    return c;
  }

  function makeRamp() {
    var c = cnv(18, 12), x = c.getContext("2d"), R = painter(x);
    x.fillStyle = "rgba(58,111,168,0.3)";
    x.fillRect(1, 10, 17, 2);
    R(2, 2, 14, 8, C.blue);
    R(3, 1, 12, 7, "#ffffff");
    R(3, 1, 12, 1, C.ice);
    for (var i = 0; i < 6; i++) R(3 + i * 2, 8, 1, 2, i % 2 ? C.red : "#ffffff");
    R(2, 9, 14, 1, C.red);
    return c;
  }

  function makeFlag(col, dark) {
    var c = cnv(8, 13), x = c.getContext("2d"), R = painter(x);
    R(1, 1, 1, 12, C.navy);
    R(2, 1, 5, 2, col);
    R(2, 3, 4, 2, col);
    R(2, 5, 2, 1, col);
    R(2, 4, 4, 1, dark);
    R(0, 12, 3, 1, "rgba(58,111,168,0.4)");
    return c;
  }

  // ------------------------------------------------------------ skier
  function makeSkier(a, tuck) {
    var c = cnv(16, 16), x = c.getContext("2d"), R = painter(x);
    var dx = Math.sin(a), dy = Math.cos(a) * 0.62;
    var l = Math.hypot(dx, dy) || 1;
    dx /= l; dy /= l;
    var px = -dy, py = dx;
    var fx = 8, fy = 13;
    // skis
    for (var s = -1; s <= 1; s += 2) {
      var ox = px * 1.6 * s, oy = py * 1.6 * s;
      line(x, fx + ox - dx * 6, fy + oy - dy * 6, fx + ox + dx * 5, fy + oy + dy * 5, C.navy);
      R(Math.round(fx + ox + dx * 6), Math.round(fy + oy + dy * 6), 1, 1, C.red);
    }
    var lean = Math.abs(a) > 0.5 ? (a > 0 ? 1 : -1) : 0;
    if (tuck) {
      R(7 + lean, 10, 3, 2, C.navy);
      R(5 + lean, 7, 6, 4, C.red);
      R(6 + lean, 7, 4, 1, "#ff8a9a");
      R(6 + lean, 4, 4, 3, C.blue);
      R(7 + lean + (a > 0.2 ? 1 : a < -0.2 ? -1 : 0), 6, 2, 1, C.ice);
      line(x, 4 + lean, 9, 1 + lean, 8, "#6a7a9a");
      line(x, 11 + lean, 9, 14 + lean, 8, "#6a7a9a");
    } else {
      R(7 + lean, 9, 1, 3, C.navy);
      R(9 + lean, 9, 1, 3, C.navy);
      R(6 + lean, 4, 5, 5, C.red);
      R(7 + lean, 4, 3, 1, "#ff8a9a");
      R(6 + lean, 8, 5, 1, "#c02a48");
      R(7 + lean, 1, 3, 3, C.blue);
      R(7 + lean + (a > 0.2 ? 1 : a < -0.2 ? -1 : 0), 2, 2, 1, C.ice);
      R(5 + lean, 5, 1, 2, C.red);
      R(11 + lean, 5, 1, 2, C.red);
      line(x, 5 + lean, 7, 3 + lean - lean, 12, "#6a7a9a");
      line(x, 11 + lean, 7, 13 + lean - lean, 12, "#6a7a9a");
    }
    return c;
  }

  function makeFallen(f) {
    var c = cnv(16, 12), x = c.getContext("2d"), R = painter(x);
    line(x, 1, 3, 14, 10, C.navy);
    line(x, 1, 10, 14, 3, C.navy);
    R(4, 6, 8, 3, C.red);
    R(11, 5, 3, 3, C.blue);
    R(2, 7, 3, 2, C.navy);
    R(0, 9, 16, 2, "#ffffff");
    R(3, 8, 2, 1, "#ffffff");
    if (f) { R(12, 1, 1, 1, "#ffd400"); R(14, 2, 1, 1, C.red); }
    else { R(13, 0, 1, 1, C.red); R(11, 2, 1, 1, "#ffd400"); }
    return c;
  }

  // ------------------------------------------------------------ the beast
  function makeBeast(f) {
    var c = cnv(28, 30), x = c.getContext("2d"), R = painter(x);
    function blob(cx, cy, rx, ry, col) {
      x.fillStyle = col;
      for (var yy = -ry; yy <= ry; yy++) {
        var span = Math.round(rx * Math.sqrt(Math.max(0, 1 - (yy * yy) / (ry * ry))));
        x.fillRect(cx - span, cy + yy, span * 2 + 1, 1);
      }
    }
    // legs
    var l1 = f ? 3 : 0, l2 = f ? 0 : 3;
    R(8, 22, 4, 6 - l1, C.ice);
    R(16, 22, 4, 6 - l2, C.ice);
    R(7, 27 - l1, 6, 2, C.navy);
    R(15, 27 - l2, 6, 2, C.navy);
    // arms (raised / swinging)
    var ay = f ? 0 : 4;
    R(2, 6 + ay, 4, 10, C.white);
    R(22, 6 + (4 - ay), 4, 10, C.white);
    R(2, 6 + ay, 1, 10, C.navy);
    R(25, 6 + (4 - ay), 1, 10, C.navy);
    R(1, 4 + ay, 2, 2, C.navy); R(4, 3 + ay, 1, 3, C.navy); R(6, 4 + ay, 1, 2, C.navy);
    R(25, 4 + (4 - ay), 2, 2, C.navy); R(23, 3 + (4 - ay), 1, 3, C.navy); R(21, 4 + (4 - ay), 1, 2, C.navy);
    // body + head
    blob(14, 16, 10, 9, C.navy);
    blob(14, 16, 9, 8, C.white);
    blob(17, 18, 5, 5, C.ice);
    blob(14, 8, 7, 6, C.navy);
    blob(14, 8, 6, 5, C.white);
    // fur tufts
    for (var i = 0; i < 6; i++) R(6 + i * 3, 24, 1, 2, C.ice);
    // face
    R(10, 6, 3, 1, C.navy);
    R(15, 6, 3, 1, C.navy);
    R(11, 7, 2, 1, C.red);
    R(15, 7, 2, 1, C.red);
    R(10, 10, 8, 4, C.navy);
    R(11, 12, 6, 1, C.red);
    R(10, 10, 1, 2, "#ffffff"); R(12, 10, 1, 1, "#ffffff"); R(15, 10, 1, 1, "#ffffff"); R(17, 10, 1, 2, "#ffffff");
    return c;
  }

  // ------------------------------------------------------------ api
  var api = { W: W, H: H, C: C, SKIER_STEPS: STEPS };

  api.build = function () {
    makeSnow();
    api.tree = makePine(13, 19, 3);
    api.treeBig = makePine(18, 27, 7);
    api.rock = makeRock();
    api.mogul = makeMogul();
    api.ramp = makeRamp();
    api.flagRed = makeFlag(C.red, "#c02a48");
    api.flagBlue = makeFlag(C.blue, "#24507e");
    api.skier = [];
    api.skierTuck = [];
    for (var i = 0; i < STEPS; i++) {
      var a = -MAX_A + (2 * MAX_A * i) / (STEPS - 1);
      api.skier.push(makeSkier(a, false));
      api.skierTuck.push(makeSkier(a, true));
    }
    api.fallen = [makeFallen(0), makeFallen(1)];
    api.beast = [makeBeast(0), makeBeast(1)];
    // logo: icy letters with a navy outline and a cyan shadow
    var txt = "POWDER", sc = 5;
    var tw = global.Arcade.textWidth(txt, sc), th = 7 * sc;
    var mask = cnv(tw + 8, th + 8);
    global.Arcade.text(mask.getContext("2d"), txt, 4, 4, { scale: sc, color: "#ffffff" });
    var grad = cnv(mask.width, mask.height), gx = grad.getContext("2d");
    for (var y = 0; y < mask.height; y++) {
      var t = (y - 4) / th;
      gx.fillStyle = t < 0.2 ? "#ffffff" : t < 0.5 ? "#dff3ff" : t < 0.8 ? C.ice : "#7ab4ec";
      gx.fillRect(0, y, mask.width, 1);
    }
    var fill = cnv(mask.width, mask.height), fx = fill.getContext("2d");
    fx.drawImage(mask, 0, 0);
    fx.globalCompositeOperation = "source-in";
    fx.drawImage(grad, 0, 0);
    function tint(col) {
      var cc = cnv(mask.width, mask.height), xx = cc.getContext("2d");
      xx.drawImage(mask, 0, 0);
      xx.globalCompositeOperation = "source-in";
      xx.fillStyle = col;
      xx.fillRect(0, 0, cc.width, cc.height);
      return cc;
    }
    var ink = tint(C.navy), sh = tint(C.red);
    var logo = cnv(mask.width + 6, mask.height + 6), lx = logo.getContext("2d");
    lx.drawImage(sh, 4, 4);
    for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) if (dx * dx + dy * dy <= 5) lx.drawImage(ink, 2 + dx, 2 + dy);
    lx.drawImage(fill, 2, 2);
    api.logo = logo;
  };

  api.drawSnow = function (ctx, camY) {
    var o = ((camY % 64) + 64) % 64;
    ctx.drawImage(snow, 0, -o);
  };

  global.PowderArt = api;
})(window);
