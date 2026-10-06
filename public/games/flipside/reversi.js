/*
 * Flipside reversi engine: 8x8 board (cell = row * 8 + col), players 1 (black)
 * and 2 (white). Positional + mobility evaluation, alpha-beta search and an
 * exact endgame solver. Search is sliced one root move at a time.
 */
(function (root) {
  "use strict";

  var DC = [-1, 0, 1, -1, 1, -1, 0, 1], DR = [-1, -1, -1, 0, 0, 1, 1, 1];
  var RAYS = [];
  for (var cell = 0; cell < 64; cell++) {
    var rays = [];
    for (var d = 0; d < 8; d++) {
      var ray = [], c = cell & 7, r = cell >> 3;
      for (;;) {
        c += DC[d]; r += DR[d];
        if (c < 0 || c > 7 || r < 0 || r > 7) break;
        ray.push(r * 8 + c);
      }
      rays.push(ray);
    }
    RAYS.push(rays);
  }

  var WEIGHTS = [
    120, -20, 20, 5, 5, 20, -20, 120,
    -20, -40, -5, -5, -5, -5, -40, -20,
    20, -5, 15, 3, 3, 15, -5, 20,
    5, -5, 3, 3, 3, 3, -5, 5,
    5, -5, 3, 3, 3, 3, -5, 5,
    20, -5, 15, 3, 3, 15, -5, 20,
    -20, -40, -5, -5, -5, -5, -40, -20,
    120, -20, 20, 5, 5, 20, -20, 120,
  ];
  // Squares next to each corner (penalised only while the corner is empty).
  var CORNERS = [0, 7, 56, 63];
  var NEAR = { 0: [1, 8, 9], 7: [6, 15, 14], 56: [57, 48, 49], 63: [62, 55, 54] };
  var ORDER = [];
  (function () {
    var idx = [];
    for (var i = 0; i < 64; i++) idx.push(i);
    idx.sort(function (a, b) { return WEIGHTS[b] - WEIGHTS[a]; });
    ORDER = idx;
  })();

  var board = new Int8Array(64);
  var STACK = new Int8Array(64 * 64 * 2), sp = 0; // flipped cells
  var HIST = []; // per move: { cell, count }
  var nodes = 0;

  function reset() {
    board.fill(0);
    board[27] = 2; board[28] = 1; board[35] = 1; board[36] = 2;
    sp = 0;
    HIST.length = 0;
  }

  function canPlay(cell, p) {
    if (board[cell]) return false;
    var o = 3 - p, rays = RAYS[cell];
    for (var d = 0; d < 8; d++) {
      var ray = rays[d], n = ray.length;
      if (n < 2 || board[ray[0]] !== o) continue;
      for (var k = 1; k < n; k++) {
        var v = board[ray[k]];
        if (v === p) return true;
        if (v !== o) break;
      }
    }
    return false;
  }
  function flipsOf(cell, p) {
    var out = [];
    if (board[cell]) return out;
    var o = 3 - p, rays = RAYS[cell];
    for (var d = 0; d < 8; d++) {
      var ray = rays[d], n = ray.length;
      if (n < 2 || board[ray[0]] !== o) continue;
      for (var k = 1; k < n; k++) {
        var v = board[ray[k]];
        if (v === p) { for (var j = 0; j < k; j++) out.push(ray[j]); break; }
        if (v !== o) break;
      }
    }
    return out;
  }
  /** Place and flip; returns number flipped (0 = illegal, nothing changed). */
  function make(cell, p) {
    var o = 3 - p, rays = RAYS[cell], start = sp;
    for (var d = 0; d < 8; d++) {
      var ray = rays[d], n = ray.length;
      if (n < 2 || board[ray[0]] !== o) continue;
      for (var k = 1; k < n; k++) {
        var v = board[ray[k]];
        if (v === p) {
          for (var j = 0; j < k; j++) { board[ray[j]] = p; STACK[sp++] = ray[j]; }
          break;
        }
        if (v !== o) break;
      }
    }
    var cnt = sp - start;
    if (!cnt) return 0;
    board[cell] = p;
    HIST.push(cell, cnt);
    return cnt;
  }
  function unmake() {
    var cnt = HIST.pop(), cell = HIST.pop();
    var p = board[cell], o = 3 - p;
    board[cell] = 0;
    for (var i = 0; i < cnt; i++) board[STACK[--sp]] = o;
  }
  function moves(p, out) {
    out = out || [];
    out.length = 0;
    for (var i = 0; i < 64; i++) {
      var cell = ORDER[i];
      if (!board[cell] && canPlay(cell, p)) out.push(cell);
    }
    return out;
  }
  function mobility(p) {
    var n = 0;
    for (var i = 0; i < 64; i++) if (!board[i] && canPlay(i, p)) n++;
    return n;
  }
  function count(p) {
    var n = 0;
    for (var i = 0; i < 64; i++) if (board[i] === p) n++;
    return n;
  }
  function empties() {
    var n = 0;
    for (var i = 0; i < 64; i++) if (!board[i]) n++;
    return n;
  }

  function evaluate(p, useMob) {
    var o = 3 - p, s = 0, i, v;
    for (i = 0; i < 64; i++) {
      v = board[i];
      if (v === p) s += WEIGHTS[i];
      else if (v === o) s -= WEIGHTS[i];
    }
    // Once a corner is taken its neighbours stop being dangerous.
    for (var k = 0; k < 4; k++) {
      var cn = CORNERS[k];
      if (!board[cn]) continue;
      var near = NEAR[cn];
      for (var j = 0; j < 3; j++) {
        v = board[near[j]];
        var w = -WEIGHTS[near[j]] + 8;
        if (v === p) s += w;
        else if (v === o) s -= w;
      }
    }
    if (useMob) {
      var mp = mobility(p), mo = mobility(o);
      if (mp + mo) s += Math.round((40 * (mp - mo)) / (mp + mo + 2));
    }
    return s;
  }

  var MOVEBUF = [];
  for (var q = 0; q < 70; q++) MOVEBUF.push([]);

  function search(depth, alpha, beta, p, passed, ply, useMob) {
    nodes++;
    var ms = moves(p, MOVEBUF[ply]);
    if (!ms.length) {
      if (passed) {
        var diff = count(p) - count(3 - p);
        return diff > 0 ? 10000 + diff : diff < 0 ? -10000 + diff : 0;
      }
      return -search(depth, -beta, -alpha, 3 - p, true, ply + 1, useMob);
    }
    if (depth <= 0) return evaluate(p, useMob);
    var best = -1e9;
    for (var i = 0; i < ms.length; i++) {
      make(ms[i], p);
      var sc = -search(depth - 1, -beta, -alpha, 3 - p, false, ply + 1, useMob);
      unmake();
      if (sc > best) best = sc;
      if (sc > alpha) alpha = sc;
      if (alpha >= beta) break;
    }
    return best;
  }
  // Exact endgame: score = final disc difference.
  var nodeCap = 0, capped = false;
  function solve(alpha, beta, p, passed, ply) {
    nodes++;
    if (nodes > nodeCap) { capped = true; return 0; }
    var ms = moves(p, MOVEBUF[ply]);
    if (!ms.length) {
      if (passed) return count(p) - count(3 - p);
      return -solve(-beta, -alpha, 3 - p, true, ply + 1);
    }
    var best = -1e9;
    for (var i = 0; i < ms.length; i++) {
      make(ms[i], p);
      var sc = -solve(-beta, -alpha, 3 - p, false, ply + 1);
      unmake();
      if (capped) return 0;
      if (sc > best) best = sc;
      if (sc > alpha) alpha = sc;
      if (alpha >= beta) break;
    }
    return best;
  }

  // ------------------------------------------------------------ sliced thinking
  var T = null;
  /** opts: { depth, noise, mob, endgame (empties), rand } */
  function startThink(p, opts) {
    var ms = moves(p, []).slice();
    T = { p: p, opts: opts, moves: ms, idx: 0, best: ms.length ? ms[0] : -1, bestScore: -1e9, done: ms.length <= 1, exact: false };
    var e = empties();
    if (opts.endgame && e <= opts.endgame) T.exact = true;
    return T;
  }
  function thinkStep() {
    if (!T || T.done) return true;
    var o = T.opts, p = T.p;
    if (T.idx >= T.moves.length) { T.done = true; return true; }
    var m = T.moves[T.idx++];
    make(m, p);
    var sc;
    if (T.exact) {
      nodes = 0; nodeCap = 120000; capped = false;
      sc = -solve(-64, 64, 3 - p, false, 1) * 100;
      if (capped) { T.exact = false; sc = -search(o.depth - 1, -1e9, 1e9, 3 - p, false, 1, o.mob); }
    } else {
      nodes = 0;
      var a = T.bestScore === -1e9 || o.noise ? -1e9 : T.bestScore - 1;
      sc = -search(o.depth - 1, -1e9, -a, 3 - p, false, 1, o.mob);
    }
    unmake();
    if (o.noise) sc += (o.rand || Math.random)() * o.noise;
    if (sc > T.bestScore) { T.bestScore = sc; T.best = m; }
    if (T.idx >= T.moves.length) T.done = true;
    return T.done;
  }

  root.Reversi = {
    board: board,
    reset: reset,
    canPlay: canPlay,
    flipsOf: flipsOf,
    make: make,
    unmake: unmake,
    moves: function (p) { return moves(p, []).slice(); },
    count: count,
    empties: empties,
    evaluate: evaluate,
    startThink: startThink,
    thinkStep: thinkStep,
    get think() { return T; },
    cancel: function () { T = null; },
    get nodes() { return nodes; },
  };
})(typeof window !== "undefined" ? window : globalThis);
