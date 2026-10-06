/*
 * Dungeon Delve pixel art: tiles, hero, monsters, items, HUD icons.
 * window.DelveSprites(g) returns drawing helpers that work on any 2D context.
 */
(function (root) {
  "use strict";

  root.DelveSprites = function (g) {
    function hexA(hex, a) {
      var n = parseInt(hex.slice(1), 16);
      return "rgba(" + (n >> 16) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")";
    }
    function white(pal) {
      var w = {};
      for (var k in pal) w[k] = "#ffffff";
      return w;
    }
    function spr(rows, pal) {
      return { img: g.sprite(rows, pal), flash: g.sprite(rows, white(pal)), w: rows[0].length, h: rows.length };
    }
    function put(ctx, s, x, y, flip, flash) {
      var img = flash ? s.flash : s.img;
      if (!flip) { ctx.drawImage(img, Math.round(x), Math.round(y)); return; }
      ctx.save();
      ctx.translate(Math.round(x) + s.w, Math.round(y));
      ctx.scale(-1, 1);
      ctx.drawImage(img, 0, 0);
      ctx.restore();
    }
    function shadow(ctx, x, y, w) {
      ctx.fillStyle = "rgba(0,0,0,0.38)";
      ctx.fillRect(Math.round(x + 8 - w / 2), Math.round(y + 14), w, 2);
    }

    // ---------------------------------------------------------------- tiles
    var seed = 99;
    function r() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }

    function floor(ctx, x, y, v, tx, ty) {
      ctx.fillStyle = "#2a2018";
      ctx.fillRect(x, y, 16, 16);
      var off = (ty % 2) * 4;
      var cols = ["#4a3b2e", "#45372a", "#4f3f30", "#42342a"];
      for (var row = 0; row < 2; row++) {
        for (var s = -1; s < 2; s++) {
          var sx = x + s * 8 + (row ? off : 4 - off) + 1, sy = y + row * 8 + 1;
          var w = 7, h = 7;
          var x0 = Math.max(x, sx), x1 = Math.min(x + 16, sx + w);
          if (x1 <= x0) continue;
          ctx.fillStyle = cols[(tx * 3 + ty * 5 + s + row * 2 + 8) % 4];
          ctx.fillRect(x0, sy, x1 - x0, h);
          ctx.fillStyle = "#5a4a3a";
          ctx.fillRect(x0, sy, x1 - x0, 1);
          ctx.fillStyle = "#2e241b";
          ctx.fillRect(x0, sy + h - 1, x1 - x0, 1);
        }
      }
      if (v === 0) { ctx.fillStyle = "#1c150f"; ctx.fillRect(x + 4, y + 5, 3, 1); ctx.fillRect(x + 6, y + 6, 2, 1); }
      if (v === 3) { ctx.fillStyle = "#4a3c2e"; ctx.fillRect(x + 11, y + 12, 1, 1); ctx.fillRect(x + 3, y + 10, 1, 1); }
      if (r() < 0.05) { ctx.fillStyle = "#3e5a2a"; ctx.fillRect(x + 2 + Math.floor(r() * 12), y + 2 + Math.floor(r() * 12), 1, 1); }
    }
    function wallFace(ctx, x, y, v) {
      ctx.fillStyle = "#1e1712";
      ctx.fillRect(x, y, 16, 16);
      var shades = ["#5c4b3c", "#665442", "#544537", "#5f4e3e"];
      for (var row = 0; row < 3; row++) {
        var by = y + 1 + row * 4, off = row % 2 ? 4 : 0;
        for (var b = -1; b < 3; b++) {
          var bx = x + b * 8 + off;
          var x0 = Math.max(x, bx), x1 = Math.min(x + 16, bx + 7);
          if (x1 <= x0) continue;
          ctx.fillStyle = shades[(b + row + v + 4) % 4];
          ctx.fillRect(x0, by, x1 - x0, 3);
          ctx.fillStyle = "#7a6a5a";
          ctx.fillRect(x0, by, x1 - x0, 1);
        }
      }
      // Top lip and the dark foot where it meets the floor.
      ctx.fillStyle = "#6a5a4a";
      ctx.fillRect(x, y, 16, 1);
      ctx.fillStyle = "#2a2018";
      ctx.fillRect(x, y + 13, 16, 3);
      ctx.fillStyle = "#140f0b";
      ctx.fillRect(x, y + 15, 16, 1);
    }
    function wallTop(ctx, x, y, tx, ty, isFloor) {
      ctx.fillStyle = "#2a221b";
      ctx.fillRect(x, y, 16, 16);
      for (var i = 0; i < 6; i++) {
        ctx.fillStyle = r() < 0.5 ? "#342a21" : "#211a14";
        ctx.fillRect(x + Math.floor(r() * 14), y + Math.floor(r() * 14), 2, 2);
      }
      ctx.fillStyle = "#4e4236";
      if (isFloor(tx - 1, ty)) ctx.fillRect(x, y, 1, 16);
      if (isFloor(tx + 1, ty)) ctx.fillRect(x + 15, y, 1, 16);
      if (isFloor(tx, ty - 1)) ctx.fillRect(x, y, 16, 1);
    }
    function stairs(ctx, x, y) {
      ctx.fillStyle = "#0a0806";
      ctx.fillRect(x + 1, y + 1, 14, 14);
      var steps = ["#6a5a4a", "#544537", "#3e3227", "#2a2119", "#18120d"];
      for (var i = 0; i < 5; i++) {
        ctx.fillStyle = steps[i];
        ctx.fillRect(x + 2 + i, y + 12 - i * 2, 12 - i, 2);
        ctx.fillStyle = "#0a0806";
        ctx.fillRect(x + 2 + i, y + 13 - i * 2, 12 - i, 1);
      }
      ctx.fillStyle = "#7a6a5a";
      ctx.fillRect(x, y, 16, 1);
      ctx.fillRect(x, y, 1, 16);
      ctx.fillStyle = "#3a2e23";
      ctx.fillRect(x + 15, y, 1, 16);
      ctx.fillRect(x, y + 15, 16, 1);
    }

    // ---------------------------------------------------------------- props
    var flames = [
      spr(["..a..", ".aba.", ".abca", "abcca", ".acc.", "..c.."], { a: "#ff6a1c", b: "#ffd27a", c: "#fff6d0" }),
      spr([".a...", ".aa..", "abba.", "abcba", ".acc.", "..c.."], { a: "#ff6a1c", b: "#ffd27a", c: "#fff6d0" }),
      spr(["...a.", "..aa.", ".abba", "abcca", ".acc.", "..c.."], { a: "#ff6a1c", b: "#ffd27a", c: "#fff6d0" }),
    ];
    function torch(ctx, x, y, f, lit) {
      ctx.fillStyle = "#2a1c12";
      ctx.fillRect(x + 7, y + 8, 2, 5);
      ctx.fillStyle = "#7a6a5a";
      ctx.fillRect(x + 6, y + 7, 4, 2);
      if (lit) put(ctx, flames[f], x + 6, y + 1, false, false);
      else { ctx.fillStyle = "#5a2a10"; ctx.fillRect(x + 7, y + 5, 2, 2); }
    }
    var chestC = spr([
      "..aaaaaaaaaa..",
      ".abbbbbbbbbba.",
      ".abccccccccba.",
      "addddddddddddA",
      "abbbbbeebbbbba",
      "abbbbbeebbbbba",
      "abccccccccccba",
      "abbbbbbbbbbbba",
      ".aaaaaaaaaaaa.",
    ], { a: "#2a1a0e", b: "#8a5a2a", c: "#6a4220", d: "#ffd27a", e: "#fff2c0", A: "#2a1a0e" });
    var chestO = spr([
      ".aaaaaaaaaaaa.",
      ".abbbbbbbbbba.",
      ".adddddddddda.",
      "afgfgfgfgfgfga",
      "abbbbbeebbbbba",
      "abbbbbeebbbbba",
      "abccccccccccba",
      "abbbbbbbbbbbba",
      ".aaaaaaaaaaaa.",
    ], { a: "#2a1a0e", b: "#8a5a2a", c: "#6a4220", d: "#4a2e16", e: "#fff2c0", f: "#ffd27a", g: "#fff6d0" });
    function chest(ctx, x, y, open) {
      shadow(ctx, x, y, 14);
      put(ctx, open ? chestO : chestC, x + 1, y + 5, false, false);
    }
    var potionS = spr([
      "...aa...",
      "..abba..",
      "...aa...",
      "..acca..",
      ".adddda.",
      "addeddda",
      "adddddda",
      ".adddda.",
      "..aaaa..",
    ], { a: "#2a0e0e", b: "#8a6040", c: "#c8a0a0", d: "#e0302a", e: "#ffd0c8" });
    function potion(ctx, x, y) {
      shadow(ctx, x, y, 8);
      put(ctx, potionS, x + 4, y + 5, false, false);
      ctx.fillStyle = "#ffd0c8";
      ctx.fillRect(x + 6, y + 10, 1, 2);
    }
    var goldS = spr([
      "....aaa.....",
      "...abbba....",
      "..aabcbaaa..",
      ".abbbaabbba.",
      ".abcbaabcba.",
      "aaabbbaabbaa",
      "abbbaabbbcba",
      ".aaaaaaaaaa.",
    ], { a: "#8a5a10", b: "#ffd27a", c: "#fff6d0" });
    function gold(ctx, x, y) {
      shadow(ctx, x, y, 12);
      put(ctx, goldS, x + 2, y + 7, false, false);
    }
    var swordCols = ["#9a9a9a", "#c8c8d0", "#e8e8f0", "#c8a070", "#5ab9ff"];
    function sword(ctx, x, y, tier) {
      shadow(ctx, x, y, 10);
      var c = swordCols[Math.min(4, tier)];
      for (var i = 0; i < 8; i++) { ctx.fillStyle = i === 0 ? "#ffffff" : c; ctx.fillRect(x + 11 - i, y + 2 + i, 2, 1); }
      ctx.fillStyle = "#ffd27a";
      ctx.fillRect(x + 3, y + 9, 5, 2);
      ctx.fillStyle = "#6a4220";
      ctx.fillRect(x + 2, y + 11, 2, 3);
    }
    var armorCols = ["#6a5a4a", "#8a6040", "#9a9aa0", "#b8a070", "#d8d8e8"];
    function armor(ctx, x, y, tier) {
      shadow(ctx, x, y, 12);
      var c = armorCols[Math.min(4, tier)];
      ctx.fillStyle = "#1a140e";
      ctx.fillRect(x + 3, y + 3, 10, 11);
      ctx.fillStyle = c;
      ctx.fillRect(x + 4, y + 4, 8, 9);
      ctx.fillRect(x + 2, y + 4, 2, 3);
      ctx.fillRect(x + 12, y + 4, 2, 3);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(x + 5, y + 5, 2, 1);
      ctx.fillStyle = "#1a140e";
      ctx.fillRect(x + 7, y + 4, 2, 2);
    }

    // ---------------------------------------------------------------- hero
    var heroPal = { a: "#0a0806", b: "#6a5a4a", c: "#4a3e32", d: "#140f0b", e: "#ffd27a", j: "#8a7a68", f: "#3a3028", g: "#ffd27a", h: "#ff9a3c", k: "#2a2018" };
    var heroF = [
      spr([
        "......aaaa......",
        ".....abjjba.....",
        "....abjbbbca....",
        "....abddddca....",
        "....abdeedca....",
        "....aaddddaa....",
        "...abjbbbbbca...",
        "..abjbbbbbbbca..",
        "..abjbbbbbbbcfa.",
        "..abjbbbbbbcaf..",
        "..abjbbbbbbcagga",
        "..abbbbbbbbcahha",
        "..abbbbbbbbcagga",
        "...abbbccbbca...",
        "...akka..akka...",
        "...aaa....aaa...",
      ], heroPal),
      spr([
        "................",
        "......aaaa......",
        ".....abjjba.....",
        "....abjbbbca....",
        "....abddddca....",
        "....abdeedca....",
        "...aaaddddaaa...",
        "..abjbbbbbbbca..",
        "..abjbbbbbbbcfa.",
        "..abjbbbbbbcaf..",
        "..abjbbbbbbcagga",
        "..abbbbbbbbcahha",
        "..abbbbbbbbcagga",
        "...abbbccbbca...",
        "...akka..akka...",
        "...aaa....aaa...",
      ], heroPal),
    ];
    function hero(ctx, x, y, flip, f, flash) {
      shadow(ctx, x, y, 10);
      put(ctx, heroF[f], x, y - 1, flip, flash);
    }
    function heroDead(ctx, x, y, k) {
      shadow(ctx, x, y, 12);
      ctx.save();
      ctx.translate(Math.round(x + 8), Math.round(y + 14));
      ctx.rotate((k * Math.PI) / 2);
      ctx.drawImage(heroF[0].img, -8, -15);
      ctx.restore();
    }

    // ---------------------------------------------------------------- monsters
    var M = {};
    M.rat = [
      spr([
        "................", "................", "................", "................", "................", "................",
        "................", "................", "................",
        "...........aa...",
        "......aaaaabba..",
        "....aabbbbbbcba.",
        "...abbbbbbbbbbda",
        "aaabbbbbbbbbbaa.",
        "....aa.a..a.a...",
        "................",
      ], { a: "#140f0b", b: "#7a6a5a", c: "#ff5d3d", d: "#e8b0a0" }),
      spr([
        "................", "................", "................", "................", "................", "................",
        "................", "................", "................",
        "...........aa...",
        "......aaaaabba..",
        "....aabbbbbbcba.",
        "a..abbbbbbbbbbda",
        ".aabbbbbbbbbbaa.",
        ".....a.aa..aa...",
        "................",
      ], { a: "#140f0b", b: "#7a6a5a", c: "#ff5d3d", d: "#e8b0a0" }),
    ];
    var skPal = { a: "#1a140e", b: "#e8e0d0", c: "#2a1a10", d: "#9a9080", e: "#ff5d3d" };
    M.skeleton = [
      spr([
        "......aaaa......",
        ".....abbbba.....",
        "....abbbbbba....",
        "....abeabeba....",
        "....abbbbbba....",
        ".....abdbda.....",
        "......aaaa......",
        "....aabbbbaa....",
        "...ab.bddb.ba...",
        "...a..abba..a...",
        "...ab.adda.ba...",
        "......abba......",
        ".....ab..ba.....",
        ".....ab..ba.....",
        "....aaa..aaa....",
        "................",
      ], skPal),
      spr([
        "................",
        "......aaaa......",
        ".....abbbba.....",
        "....abbbbbba....",
        "....abeabeba....",
        "....abbbbbba....",
        ".....abdbda.....",
        "....aaaaaaaa....",
        "...ab.bddb.ba...",
        "...a..abba..a...",
        "...ab.adda.ba...",
        "......abba......",
        ".....ab..ba.....",
        "....ab....ba....",
        "...aaa....aaa...",
        "................",
      ], skPal),
    ];
    var batPal = { a: "#140a1a", b: "#4a3a5a", c: "#ff5d3d", d: "#6a5a7a" };
    M.bat = [
      spr([
        "................", "................",
        ".aa..........aa.",
        ".aba........aba.",
        ".abba.aaaa.abba.",
        "..abbabccbabba..",
        "...abbbaabbba...",
        "....aabbbbaa....",
        "......aaaa......",
        "................", "................", "................", "................", "................", "................", "................",
      ], batPal),
      spr([
        "................", "................", "................", "................",
        "......aaaa......",
        "....aabccbaa....",
        "..aabbbaabbbaa..",
        ".abbbbbbbbbbbba.",
        "abba..aaaa..abba",
        "aa............aa",
        "................", "................", "................", "................", "................", "................",
      ], batPal),
    ];
    var slPal = { a: "#0e2a0a", b: "#5ab83a", c: "#a8f080", d: "#0a1a06", e: "#3a8a2a" };
    M.slime = [
      spr([
        "................", "................", "................", "................", "................", "................",
        "......aaaa......",
        "....aabbbbaa....",
        "...abccbbbbba...",
        "..abcbbdbbdbba..",
        "..abbbbbbbbbba..",
        ".abbbbbbbbbbbba.",
        ".abeebbbbbbeeba.",
        ".aaaaaaaaaaaaaa.",
        "................", "................",
      ], slPal),
      spr([
        "................", "................", "................", "................", "................", "................", "................",
        ".....aaaaaa.....",
        "...aabccbbbaa...",
        "..abcbbdbbdbba..",
        ".abbbbbbbbbbbba.",
        "abbbbbbbbbbbbbba",
        "abeebbbbbbbbeeba",
        "aaaaaaaaaaaaaaaa",
        "................", "................",
      ], slPal),
    ];
    var ghPal = { a: "#141a0e", b: "#8a9a6a", c: "#5a6a40", d: "#ffd27a", e: "#3a4a2a", f: "#c8d0a0" };
    M.ghoul = [
      spr([
        "................",
        ".....aaaa.......",
        "....abbbba......",
        "...abdbbdba.....",
        "...abbbbbbaa....",
        "...abeeeeba.a...",
        "..aabbbbbbaaba..",
        ".abcbbbbbbbcba..",
        ".ab.abbbbbba.ba.",
        ".af.abbbbbba.fa.",
        "....abcbbcba....",
        "....abb..bba....",
        "....abb..bba....",
        "...aaa....aaa...",
        "................", "................",
      ], ghPal),
      spr([
        "................",
        "................",
        ".....aaaa.......",
        "....abbbba......",
        "...abdbbdba.....",
        "...abbbbbbaa....",
        "..aabeeeebaaba..",
        ".abcbbbbbbbcba..",
        ".ab.abbbbbba.ba.",
        ".af.abbbbbba.fa.",
        "....abcbbcba....",
        "....abb..bba....",
        "...abb....bba...",
        "...aa......aa...",
        "................", "................",
      ], ghPal),
    ];
    var wrPal = { a: "#0a1a2a", b: "#5ab9ff", c: "#c8ecff", d: "#0a0806", e: "#2a6a9a" };
    M.wraith = [
      spr([
        "......aaaa......",
        ".....abccba.....",
        "....abcbbcba....",
        "....abddddba....",
        "....abdbbdba....",
        "...abbbbbbbba...",
        "..abcbbbbbbbba..",
        ".abc.abbbbba.ba.",
        ".ab..abbbbba..a.",
        "....abbbbbbba...",
        "....abebbbeba...",
        "...abe.bbe.ba...",
        "...ae..ae..ea...",
        "...a...a....a...",
        "................", "................",
      ], wrPal),
      spr([
        "................",
        "......aaaa......",
        ".....abccba.....",
        "....abcbbcba....",
        "....abddddba....",
        "....abdbbdba....",
        "...abbbbbbbba...",
        "..abcbbbbbbbba..",
        ".abc.abbbbba.ba.",
        "..b..abbbbba..a.",
        "....abbbbbbba...",
        "....abebbbeba...",
        "....ae.bbe.ea...",
        "....a..ae...a...",
        "................", "................",
      ], wrPal),
    ];
    var ogPal = { a: "#1a0e08", b: "#a07a50", c: "#6a4a30", d: "#ff5d3d", e: "#e8e0d0", f: "#5a3a20" };
    M.ogre = [
      spr([
        "....aaaaaaa.....",
        "...abbbbbbba....",
        "..abdbbbbbdba...",
        "..abbbbbbbbba...",
        "..abeaeaeaeba...",
        "...abbbbbbba....",
        ".aabbbbbbbbbaa..",
        "abbcbbbbbbbcbba.",
        "abcabffffffacba.",
        "abba.bbbbbb.abba",
        ".aa..bcbbcb..aa.",
        ".....bbbbbb.....",
        "....abba.abba...",
        "....abba.abba...",
        "...aaaa...aaaa..",
        "................",
      ], ogPal),
      spr([
        "................",
        "....aaaaaaa.....",
        "...abbbbbbba....",
        "..abdbbbbbdba...",
        "..abbbbbbbbba...",
        "..abeaeaeaeba...",
        ".aaabbbbbbbaaa..",
        "abbcbbbbbbbcbba.",
        "abcabffffffacba.",
        "abba.bbbbbb.abba",
        ".aa..bcbbcb..aa.",
        ".....bbbbbb.....",
        "....abba.abba...",
        "...abba...abba..",
        "...aaa.....aaa..",
        "................",
      ], ogPal),
    ];
    function monster(ctx, type, x, y, f, flash, flip) {
      var set = M[type] || M.rat;
      var hover = type === "bat" || type === "wraith";
      shadow(ctx, x, y, type === "ogre" ? 14 : type === "rat" ? 10 : 10);
      var dy = hover ? Math.round(Math.sin((x + y) * 0.1 + f * 3) * 1) - 2 : 0;
      put(ctx, set[f % set.length], x, y + dy - 1, flip, flash);
    }

    // ---------------------------------------------------------------- icons
    var icons = {
      sword: spr(["......ab", ".....aba", "....aba.", "c..aba..", ".cab.a..", "..cc....", ".c.c....", "c......."], { a: "#c8c8d0", b: "#ffffff", c: "#ffd27a" }),
      shield: spr([".aaaaaa.", "abbbbbba", "abbccbba", "abbccbba", "abbbbbba", ".abbbba.", "..abba..", "...aa..."], { a: "#3a3028", b: "#9a9aa0", c: "#ffd27a" }),
      potion: spr(["..aa....", "..bb....", ".acca...", "adddda..", "adedda..", "adddda..", ".aaaa...", "........"], { a: "#2a0e0e", b: "#8a6040", c: "#c8a0a0", d: "#e0302a", e: "#ffd0c8" }),
      gold: spr(["..aaa...", ".abcba..", ".abbba..", "..aaa...", ".aaa.aa.", "abcbabb.", "abbbabb.", ".aaa.aa."], { a: "#8a5a10", b: "#ffd27a", c: "#fff6d0" }),
    };
    function icon(ctx, name, x, y) { put(ctx, icons[name], x, y, false, false); }

    function glow(color, rad, a) {
      var c = document.createElement("canvas");
      c.width = c.height = rad * 2;
      var x = c.getContext("2d");
      var gr = x.createRadialGradient(rad, rad, 0, rad, rad, rad);
      gr.addColorStop(0, hexA(color, a));
      gr.addColorStop(0.5, hexA(color, a * 0.35));
      gr.addColorStop(1, hexA(color, 0));
      x.fillStyle = gr;
      x.fillRect(0, 0, rad * 2, rad * 2);
      return c;
    }

    return {
      floor: floor, wallFace: wallFace, wallTop: wallTop, stairs: stairs, torch: torch, chest: chest, potion: potion,
      gold: gold, sword: sword, armor: armor, hero: hero, heroDead: heroDead, monster: monster, icon: icon, glow: glow,
    };
  };
})(typeof window !== "undefined" ? window : globalThis);
