/* Dune Rider — procedural art: sunset sky, parallax dunes, bike, rider, props. */
(function (global) {
  "use strict";

  var W = 320, H = 180;
  var C = {
    night: "#2a1022", rust: "#6b3a2a", coral: "#ff6b4f", orange: "#ffa24c", sand: "#ffe0a0", sky: "#4fd1ff",
    ink: "#1a0814", white: "#fff6e8",
  };
  var SKY = ["#2a1022", "#3d1428", "#521a2e", "#6c2232", "#882c36", "#a43838", "#c4463a", "#e0563e", "#ff6b4f", "#ff8250", "#ff9a52", "#ffb468", "#ffcc84", "#ffe0a0"];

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
    g.addColorStop(0.5, rgba(hex, a0 * 0.4));
    g.addColorStop(1, rgba(hex, 0));
    x.fillStyle = g;
    x.fillRect(0, 0, size, size);
    return c;
  }
  function line(x, x0, y0, x1, y1, col, th) {
    x.fillStyle = col;
    var n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2 + 1;
    for (var i = 0; i <= n; i++) {
      var t = i / n;
      x.fillRect(Math.round(x0 + (x1 - x0) * t), Math.round(y0 + (y1 - y0) * t), th || 1, th || 1);
    }
  }
  function disc(x, cx, cy, r, col) {
    x.fillStyle = col;
    for (var dy = -r; dy <= r; dy++) {
      var span = Math.floor(Math.sqrt(Math.max(0, r * r - dy * dy)));
      x.fillRect(cx - span, cy + dy, span * 2 + 1, 1);
    }
  }

  // ------------------------------------------------------------ bike + rider
  var OX = 18, OY = 24;   // axle midpoint inside the bike sprite

  function bikeSprite(pose) {
    var c = cnv(36, 30), x = c.getContext("2d");
    function R(a, b, w, h, col) { x.fillStyle = col; x.fillRect(a, b, w, h); }
    // swingarm, engine, exhaust
    line(x, 8, 24, 15, 19, "#3a2a3a", 2);
    line(x, 17, 20, 6, 16, "#c8c0b8", 2);
    R(5, 15, 2, 2, "#2a1022");
    R(14, 17, 6, 5, "#2a1022");
    R(14, 17, 6, 1, "#6b3a2a");
    R(16, 19, 2, 1, "#6b3a2a");
    // frame + tank + seat + fenders
    line(x, 15, 19, 14, 13, C.orange, 2);
    line(x, 15, 18, 24, 11, C.orange, 2);
    R(17, 11, 7, 3, C.coral);
    R(17, 11, 6, 1, "#ffd0a0");
    R(9, 12, 9, 2, "#2a1022");
    R(4, 12, 9, 2, C.coral);
    R(3, 11, 4, 1, C.coral);
    R(4, 12, 8, 1, "#ff9a80");
    // fork + front fender + plate + bars
    line(x, 24, 11, 28, 24, "#d8d0c8", 2);
    R(26, 15, 6, 2, C.coral);
    R(26, 15, 5, 1, "#ff9a80");
    R(25, 9, 3, 5, C.sand);
    R(26, 10, 1, 3, "#2a1022");
    line(x, 22, 8, 25, 8, "#2a1022", 1);
    if (pose == null) return c;
    // rider
    var lean = pose; // -1 back, 0, 1 forward
    var hipX = 14 + lean, hipY = 11;
    var shX = 19 + lean * 2, shY = 4 + Math.abs(lean);
    var hdX = 20 + lean * 3, hdY = 1 + Math.abs(lean);
    // leg: boot on the peg, knee forward
    R(16, 18, 4, 2, "#2a1022");
    line(x, 18, 18, 21 + lean, 13, "#4a2a4a", 2);
    line(x, 21 + lean, 13, hipX, hipY, "#4a2a4a", 2);
    // torso
    line(x, hipX, hipY, shX, shY, C.white, 3);
    line(x, hipX + 1, hipY - 1, shX + 1, shY, C.coral, 1);
    // arm to the bars
    line(x, shX, shY + 1, 23, 8, C.white, 2);
    R(22, 7, 2, 2, "#2a1022");
    // helmet + visor
    disc(x, hdX, hdY, 3, C.orange);
    R(hdX - 2, hdY - 3, 3, 1, "#ffd0a0");
    R(hdX + 1, hdY - 1, 3, 2, C.sky);
    R(hdX + 2, hdY - 1, 1, 1, "#ffffff");
    R(hdX - 3, hdY + 1, 2, 1, "#c06a2a");
    return c;
  }

  function riderSprite() {
    var c = cnv(12, 16), x = c.getContext("2d");
    function R(a, b, w, h, col) { x.fillStyle = col; x.fillRect(a, b, w, h); }
    disc(x, 6, 3, 3, C.orange);
    R(7, 2, 3, 2, C.sky);
    R(4, 6, 4, 5, C.white);
    R(5, 7, 1, 4, C.coral);
    R(2, 7, 2, 1, C.white);
    R(8, 7, 3, 1, C.white);
    R(4, 11, 2, 4, "#4a2a4a");
    R(7, 11, 2, 4, "#4a2a4a");
    R(3, 15, 3, 1, "#2a1022");
    R(7, 15, 3, 1, "#2a1022");
    return c;
  }

  function wheel(phase) {
    var c = cnv(12, 12), x = c.getContext("2d");
    disc(x, 6, 6, 5, "#2a1022");
    disc(x, 6, 6, 3, "#6b3a2a");
    disc(x, 6, 6, 2, "#2a1022");
    var a = (phase / 4) * (Math.PI / 2);
    for (var k = 0; k < 2; k++) {
      var aa = a + k * (Math.PI / 2);
      var dx = Math.cos(aa) * 4, dy = Math.sin(aa) * 4;
      line(x, 6 - dx, 6 - dy, 6 + dx, 6 + dy, "#c8c0b8", 1);
    }
    x.fillStyle = "#ffe0a0";
    x.fillRect(5, 5, 2, 2);
    // knobby tread
    x.fillStyle = "#4a2a3a";
    for (var j = 0; j < 8; j++) {
      var b = a + (j / 8) * Math.PI * 2;
      x.fillRect(Math.round(6 + Math.cos(b) * 5) - 0, Math.round(6 + Math.sin(b) * 5), 1, 1);
    }
    return c;
  }

  function jerryCan() {
    var c = cnv(10, 12), x = c.getContext("2d");
    function R(a, b, w, h, col) { x.fillStyle = col; x.fillRect(a, b, w, h); }
    R(1, 2, 8, 10, "#7a1a14");
    R(2, 3, 6, 8, C.coral);
    R(2, 3, 2, 8, "#ff9a80");
    R(3, 0, 4, 2, "#7a1a14");
    R(4, 1, 2, 1, "#c8c0b8");
    R(7, 1, 2, 2, "#7a1a14");
    R(3, 6, 4, 1, "#7a1a14");
    R(3, 8, 4, 1, "#7a1a14");
    return c;
  }

  function helmet(on) {
    var c = cnv(9, 8), x = c.getContext("2d");
    disc(x, 4, 4, 3, on ? C.orange : "#4a2a3a");
    x.fillStyle = on ? C.sky : "#2a1022";
    x.fillRect(5, 3, 3, 2);
    x.fillStyle = on ? "#ffd0a0" : "#5a3a4a";
    x.fillRect(2, 1, 3, 1);
    return c;
  }

  // ------------------------------------------------------------ background
  var sky, sunImg, sunGlow, far, mid, near;

  function periodic(w, seed, terms) {
    var r = seed;
    return function (x) {
      var v = 0;
      for (var i = 0; i < terms.length; i++) {
        var t = terms[i];
        v += t[1] * Math.sin((Math.PI * 2 * t[0] * x) / w + t[2] + r);
      }
      return v;
    };
  }

  function layer(w, h, f, base, amp, fill, top, deco) {
    var c = cnv(w, h), x = c.getContext("2d");
    for (var i = 0; i < w; i++) {
      var y = Math.round(base - f(i) * amp);
      x.fillStyle = fill;
      x.fillRect(i, y, 1, h - y);
      x.fillStyle = top;
      x.fillRect(i, y, 1, 1);
    }
    if (deco) deco(x, w, h, f, base, amp);
    return c;
  }

  function mesas(x, w, h) {
    // flat-topped buttes on the far layer
    [[60, 34, 26], [250, 22, 18], [430, 40, 30], [560, 26, 16]].forEach(function (m) {
      var cx = m[0], top = h - m[1] - 12, half = m[2];
      x.fillStyle = "#5a1e30";
      x.beginPath();
      x.moveTo(cx - half - 8, h);
      x.lineTo(cx - half, top);
      x.lineTo(cx + half, top);
      x.lineTo(cx + half + 6, h);
      x.fill();
      x.fillStyle = "#8a3440";
      x.fillRect(cx - half, top, half * 2, 1);
      x.fillRect(cx - half, top, 1, 6);
    });
  }

  function cacti(x, w, h, f, base, amp) {
    for (var i = 0; i < 9; i++) {
      var cx = 30 + i * 71 + (i % 3) * 7;
      var y = Math.round(base - f(cx) * amp);
      var tall = 10 + (i % 3) * 3;
      x.fillStyle = "#5a2228";
      x.fillRect(cx, y - tall, 2, tall);
      x.fillRect(cx - 3, y - tall + 4, 3, 1);
      x.fillRect(cx - 3, y - tall + 1, 1, 4);
      x.fillRect(cx + 2, y - tall + 6, 3, 1);
      x.fillRect(cx + 4, y - tall + 3, 1, 4);
    }
  }

  var puffs = {};
  function puff(col) {
    if (!puffs[col]) puffs[col] = radial(16, col, 0.95);
    return puffs[col];
  }

  var api = { W: W, H: H, C: C, BIKE_OX: OX, BIKE_OY: OY, puff: puff };

  api.build = function (ctx) {
    sky = cnv(W, H);
    var sx = sky.getContext("2d");
    var n = SKY.length, top = 0, bot = 132, bh = (bot - top) / n;
    for (var i = 0; i < n; i++) {
      var y0 = Math.round(top + i * bh), y1 = Math.round(top + (i + 1) * bh);
      sx.fillStyle = SKY[i];
      sx.fillRect(0, y0, W, y1 - y0);
      if (i > 0) {
        sx.fillStyle = SKY[i - 1];
        for (var xx = i & 1; xx < W; xx += 2) sx.fillRect(xx, y0, 1, 1);
      }
    }
    sx.fillStyle = SKY[n - 1];
    sx.fillRect(0, bot, W, H - bot);
    sunImg = cnv(51, 51);
    var ux = sunImg.getContext("2d");
    for (var yy = 0; yy < 51; yy++) {
      var dy = yy - 25, span = Math.floor(Math.sqrt(Math.max(0, 625 - dy * dy)));
      if (625 - dy * dy < 0) continue;
      ux.fillStyle = yy < 16 ? "#fff6d8" : yy < 30 ? "#fff0c0" : "#ffe0a0";
      ux.fillRect(25 - span, yy, span * 2 + 1, 1);
    }
    sunGlow = radial(150, "#ffd090", 0.5);
    far = layer(640, 70, periodic(640, 0.3, [[3, 0.6, 0], [7, 0.3, 1.2], [13, 0.12, 2.1]]), 46, 14, "#6a2434", "#8a3440", mesas);
    mid = layer(640, 70, periodic(640, 1.7, [[2, 0.6, 0.4], [5, 0.35, 2.2], [11, 0.12, 0.3]]), 40, 16, "#8a3530", "#b04a3a", cacti);
    near = layer(640, 80, periodic(640, 2.9, [[3, 0.55, 1.1], [4, 0.35, 0.2], [9, 0.15, 1.7]]), 40, 18, "#b5502f", "#e07444");
    // sand ripple streaks on the near layer
    var nx = near.getContext("2d");
    for (i = 0; i < 640; i += 3) {
      nx.fillStyle = "rgba(255,224,160,0.12)";
      nx.fillRect(i, 50 + ((i * 7) % 20), 2, 1);
    }
    var g = ctx.createLinearGradient(0, 60, 0, 190);
    g.addColorStop(0, "#e07838");
    g.addColorStop(0.45, "#c05a30");
    g.addColorStop(1, "#7a3428");
    api.bodyGrad = g;
    api.bike = bikeSprite(0);
    api.bikeBack = bikeSprite(-1);
    api.bikeFwd = bikeSprite(1);
    api.bikeEmpty = bikeSprite(null);
    api.rider = riderSprite();
    api.wheel = [0, 1, 2, 3].map(wheel);
    api.can = jerryCan();
    api.canGlow = radial(32, C.sky, 0.55);
    api.helmet = helmet(true);
    api.helmetOff = helmet(false);
    // logo: sand gradient, dark outline, coral shadow
    var txt = "DUNE RIDER", sc = 4;
    var tw = global.Arcade.textWidth(txt, sc), th = 7 * sc;
    var mask = cnv(tw + 8, th + 8);
    global.Arcade.text(mask.getContext("2d"), txt, 4, 4, { scale: sc, color: "#ffffff" });
    var grad = cnv(mask.width, mask.height), gx = grad.getContext("2d");
    for (yy = 0; yy < mask.height; yy++) {
      var t = (yy - 4) / th;
      gx.fillStyle = t < 0.25 ? "#fff6d8" : t < 0.5 ? C.sand : t < 0.75 ? C.orange : C.coral;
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
    var ink = tint(C.ink), cor = tint("#a02a3a");
    var logo = cnv(mask.width + 6, mask.height + 6), lx = logo.getContext("2d");
    for (var o = 1; o <= 3; o++) lx.drawImage(cor, 1 + o, 1 + o);
    for (var dy2 = -1; dy2 <= 1; dy2++) for (var dx2 = -1; dx2 <= 1; dx2++) lx.drawImage(ink, 1 + dx2, 1 + dy2);
    lx.drawImage(fill, 1, 1);
    api.logo = logo;
  };

  function wrapDraw(ctx, img, off, y) {
    var w = img.width;
    var o = ((Math.round(off) % w) + w) % w;
    ctx.drawImage(img, -o, y);
    if (w - o < W) ctx.drawImage(img, w - o, y);
  }

  api.drawBackground = function (ctx, camX, camY, t) {
    var vy = Math.max(-40, Math.min(40, camY - 20));
    ctx.drawImage(sky, 0, 0);
    var sunY = Math.round(98 - vy * 0.05);
    ctx.globalCompositeOperation = "lighter";
    ctx.drawImage(sunGlow, 230 - 75, sunY - 75);
    ctx.globalCompositeOperation = "source-over";
    ctx.drawImage(sunImg, 230 - 25, sunY - 25);
    wrapDraw(ctx, far, camX * 0.1, Math.round(70 - vy * 0.1));
    wrapDraw(ctx, mid, camX * 0.25 + 100, Math.round(88 - vy * 0.2));
    wrapDraw(ctx, near, camX * 0.45 + 300, Math.round(104 - vy * 0.32));
  };

  global.DuneArt = api;
})(window);
