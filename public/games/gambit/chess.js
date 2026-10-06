/*
 * Gambit chess engine — 0x88 board, full legal move generation (castling,
 * en passant, promotion), draw rules, and an alpha-beta searcher that can be
 * run in small slices across animation frames so the UI never freezes.
 *
 * Pieces: color bit 8 (0 = ivory/white, 8 = gold/black) | type 1..6.
 * Squares: rank * 16 + file, rank 0 = rank "1".
 */
(function (root) {
  "use strict";

  var P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
  var F_DOUBLE = 1, F_EP = 2, F_CASTLE = 3;
  var MATE = 30000, INF = 32000;
  var MAXPLY = 64;
  var STACK = 8192;

  // ------------------------------------------------------------------ state
  var board = new Int8Array(128);
  var side = 0; // 0 or 8
  var castle = 0; // 1 WK, 2 WQ, 4 BK, 8 BQ
  var ep = -1;
  var half = 0;
  var moveNo = 1;
  var kingSq = new Int32Array(2);
  var hashLo = 0, hashHi = 0;
  var mg = new Int32Array(2), eg = new Int32Array(2);
  var phase = 0;
  var counts = new Int32Array(16);
  var sp = 0; // undo stack pointer (game plies + search plies)

  var U_move = new Int32Array(STACK), U_cap = new Int8Array(STACK), U_castle = new Int8Array(STACK);
  var U_ep = new Int16Array(STACK), U_half = new Int32Array(STACK);
  var U_lo = new Int32Array(STACK), U_hi = new Int32Array(STACK);
  var U_mg0 = new Int32Array(STACK), U_mg1 = new Int32Array(STACK), U_eg0 = new Int32Array(STACK), U_eg1 = new Int32Array(STACK);
  var U_phase = new Int8Array(STACK);

  // ------------------------------------------------------------------ tables
  var NOFF = [33, 31, 18, 14, -33, -31, -18, -14];
  var KOFF = [1, -1, 16, -16, 17, 15, -17, -15];
  var BDIR = [17, 15, -17, -15];
  var RDIR = [16, -16, 1, -1];
  var CASTLE_MASK = new Int8Array(128);
  for (var i = 0; i < 128; i++) CASTLE_MASK[i] = 15;
  CASTLE_MASK[4] = 15 & ~3; CASTLE_MASK[0] = 15 & ~2; CASTLE_MASK[7] = 15 & ~1;
  CASTLE_MASK[116] = 15 & ~12; CASTLE_MASK[112] = 15 & ~8; CASTLE_MASK[119] = 15 & ~4;

  var VAL_MG = [0, 82, 337, 365, 477, 1025, 0];
  var VAL_EG = [0, 94, 281, 297, 512, 936, 0];
  var PHASE_W = [0, 0, 1, 1, 2, 4, 0];
  var ORDER_VAL = [0, 100, 320, 330, 500, 900, 2000];

  // Piece-square tables, white's view, a8..h8 first.
  var PST = {};
  PST[P] = [
    0, 0, 0, 0, 0, 0, 0, 0,
    50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10,
    5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 20, 20, 0, 0, 0,
    5, -5, -10, 0, 0, -10, -5, 5,
    5, 10, 10, -20, -20, 10, 10, 5,
    0, 0, 0, 0, 0, 0, 0, 0];
  var PAWN_EG = [
    0, 0, 0, 0, 0, 0, 0, 0,
    90, 90, 85, 80, 80, 85, 90, 90,
    50, 50, 45, 40, 40, 45, 50, 50,
    28, 26, 22, 20, 20, 22, 26, 28,
    14, 12, 10, 8, 8, 10, 12, 14,
    4, 4, 2, 0, 0, 2, 4, 4,
    0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0];
  PST[N] = [
    -50, -40, -30, -30, -30, -30, -40, -50,
    -40, -20, 0, 0, 0, 0, -20, -40,
    -30, 0, 10, 15, 15, 10, 0, -30,
    -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30,
    -30, 5, 10, 15, 15, 10, 5, -30,
    -40, -20, 0, 5, 5, 0, -20, -40,
    -50, -40, -30, -30, -30, -30, -40, -50];
  PST[B] = [
    -20, -10, -10, -10, -10, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 10, 10, 5, 0, -10,
    -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10,
    -10, 10, 10, 10, 10, 10, 10, -10,
    -10, 5, 0, 0, 0, 0, 5, -10,
    -20, -10, -10, -10, -10, -10, -10, -20];
  PST[R] = [
    0, 0, 0, 0, 0, 0, 0, 0,
    5, 10, 10, 10, 10, 10, 10, 5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    0, 0, 0, 5, 5, 0, 0, 0];
  PST[Q] = [
    -20, -10, -10, -5, -5, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 5, 5, 5, 0, -10,
    -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5,
    -10, 5, 5, 5, 5, 5, 0, -10,
    -10, 0, 5, 0, 0, 0, 0, -10,
    -20, -10, -10, -5, -5, -10, -10, -20];
  PST[K] = [
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20,
    -10, -20, -20, -20, -20, -20, -20, -10,
    20, 20, 0, 0, 0, 0, 20, 20,
    20, 30, 10, 0, 0, 10, 30, 20];
  var KING_EG = [
    -50, -40, -30, -20, -20, -30, -40, -50,
    -30, -20, -10, 0, 0, -10, -20, -30,
    -30, -10, 20, 30, 30, 20, -10, -30,
    -30, -10, 30, 40, 40, 30, -10, -30,
    -30, -10, 30, 40, 40, 30, -10, -30,
    -30, -10, 20, 30, 30, 20, -10, -30,
    -30, -30, 0, 0, 0, 0, -30, -30,
    -50, -30, -30, -30, -30, -30, -30, -50];

  // Combined value tables indexed [piece code * 128 + sq].
  var TMG = new Int32Array(16 * 128), TEG = new Int32Array(16 * 128);
  (function () {
    for (var t = 1; t <= 6; t++) {
      for (var sq = 0; sq < 128; sq++) {
        if (sq & 0x88) continue;
        var r = sq >> 4, f = sq & 7;
        var wi = (7 - r) * 8 + f, bi = r * 8 + f;
        var mgw = VAL_MG[t] + PST[t][wi], mgb = VAL_MG[t] + PST[t][bi];
        var egw, egb;
        if (t === P) { egw = VAL_EG[t] + PAWN_EG[wi]; egb = VAL_EG[t] + PAWN_EG[bi]; }
        else if (t === K) { egw = KING_EG[wi]; egb = KING_EG[bi]; }
        else { egw = VAL_EG[t] + PST[t][wi]; egb = VAL_EG[t] + PST[t][bi]; }
        TMG[t * 128 + sq] = mgw; TEG[t * 128 + sq] = egw;
        TMG[(8 | t) * 128 + sq] = mgb; TEG[(8 | t) * 128 + sq] = egb;
      }
    }
  })();

  // Zobrist keys (deterministic xorshift).
  var zs = 0x9e3779b9 | 0;
  function zr() {
    zs ^= zs << 13; zs ^= zs >>> 17; zs ^= zs << 5;
    return zs | 0;
  }
  var ZLO = new Int32Array(16 * 128), ZHI = new Int32Array(16 * 128);
  for (i = 0; i < 16 * 128; i++) { ZLO[i] = zr(); ZHI[i] = zr(); }
  var ZSIDE_LO = zr(), ZSIDE_HI = zr();
  var ZC_LO = new Int32Array(16), ZC_HI = new Int32Array(16);
  for (i = 0; i < 16; i++) { ZC_LO[i] = zr(); ZC_HI[i] = zr(); }
  var ZEP_LO = new Int32Array(8), ZEP_HI = new Int32Array(8);
  for (i = 0; i < 8; i++) { ZEP_LO[i] = zr(); ZEP_HI[i] = zr(); }

  // ------------------------------------------------------------------ piece ops
  function addPiece(sq, pc) {
    board[sq] = pc;
    var c = pc >> 3, k = pc * 128 + sq;
    mg[c] += TMG[k]; eg[c] += TEG[k];
    phase += PHASE_W[pc & 7];
    counts[pc]++;
    hashLo ^= ZLO[k]; hashHi ^= ZHI[k];
  }
  function removePiece(sq) {
    var pc = board[sq];
    board[sq] = 0;
    var c = pc >> 3, k = pc * 128 + sq;
    mg[c] -= TMG[k]; eg[c] -= TEG[k];
    phase -= PHASE_W[pc & 7];
    counts[pc]--;
    hashLo ^= ZLO[k]; hashHi ^= ZHI[k];
  }
  function movePiece(from, to) {
    var pc = board[from];
    board[from] = 0;
    board[to] = pc;
    var c = pc >> 3, k0 = pc * 128 + from, k1 = pc * 128 + to;
    mg[c] += TMG[k1] - TMG[k0]; eg[c] += TEG[k1] - TEG[k0];
    hashLo ^= ZLO[k0] ^ ZLO[k1]; hashHi ^= ZHI[k0] ^ ZHI[k1];
  }

  // ------------------------------------------------------------------ setup
  var START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  function loadFEN(fen) {
    board.fill(0);
    mg[0] = mg[1] = eg[0] = eg[1] = 0;
    phase = 0;
    counts.fill(0);
    hashLo = hashHi = 0;
    sp = 0;
    var parts = String(fen || START_FEN).trim().split(/\s+/);
    var rows = parts[0].split("/");
    var map = { p: P, n: N, b: B, r: R, q: Q, k: K };
    for (var r = 0; r < 8; r++) {
      var f = 0, row = rows[r] || "";
      for (var j = 0; j < row.length && f < 8; j++) {
        var ch = row[j];
        if (ch >= "1" && ch <= "8") { f += +ch; continue; }
        var t = map[ch.toLowerCase()];
        if (!t) continue;
        var pc = (ch === ch.toLowerCase() ? 8 : 0) | t;
        var sq = (7 - r) * 16 + f;
        addPiece(sq, pc);
        if (t === K) kingSq[pc >> 3] = sq;
        f++;
      }
    }
    side = parts[1] === "b" ? 8 : 0;
    castle = 0;
    var cs = parts[2] || "-";
    if (cs.indexOf("K") >= 0) castle |= 1;
    if (cs.indexOf("Q") >= 0) castle |= 2;
    if (cs.indexOf("k") >= 0) castle |= 4;
    if (cs.indexOf("q") >= 0) castle |= 8;
    ep = -1;
    if (parts[3] && parts[3] !== "-") ep = (parts[3].charCodeAt(1) - 49) * 16 + (parts[3].charCodeAt(0) - 97);
    half = parseInt(parts[4] || "0", 10) || 0;
    moveNo = parseInt(parts[5] || "1", 10) || 1;
    if (side) { hashLo ^= ZSIDE_LO; hashHi ^= ZSIDE_HI; }
    hashLo ^= ZC_LO[castle]; hashHi ^= ZC_HI[castle];
    if (ep >= 0) { hashLo ^= ZEP_LO[ep & 7]; hashHi ^= ZEP_HI[ep & 7]; }
  }

  // ------------------------------------------------------------------ attacks
  function attacked(sq, by) {
    var t, p, d, i;
    if (by === 0) {
      t = sq - 15; if (!(t & 0x88) && board[t] === 1) return true;
      t = sq - 17; if (!(t & 0x88) && board[t] === 1) return true;
    } else {
      t = sq + 15; if (!(t & 0x88) && board[t] === 9) return true;
      t = sq + 17; if (!(t & 0x88) && board[t] === 9) return true;
    }
    var kn = by | N, kg = by | K;
    for (i = 0; i < 8; i++) {
      t = sq + NOFF[i]; if (!(t & 0x88) && board[t] === kn) return true;
      t = sq + KOFF[i]; if (!(t & 0x88) && board[t] === kg) return true;
    }
    var rk = by | R, qn = by | Q, bs = by | B;
    for (i = 0; i < 4; i++) {
      d = RDIR[i]; t = sq + d;
      while (!(t & 0x88)) { p = board[t]; if (p) { if (p === rk || p === qn) return true; break; } t += d; }
      d = BDIR[i]; t = sq + d;
      while (!(t & 0x88)) { p = board[t]; if (p) { if (p === bs || p === qn) return true; break; } t += d; }
    }
    return false;
  }
  function inCheck() { return attacked(kingSq[side >> 3], side ^ 8); }

  // ------------------------------------------------------------------ moves
  // from | to<<7 | promo<<14 | flag<<17 | cap<<20 | piece<<24
  function enc(from, to, promo, flag, pc, cap) {
    return from | (to << 7) | (promo << 14) | (flag << 17) | (cap << 20) | (pc << 24);
  }
  var MOVES = new Int32Array(256 * (MAXPLY + 4));
  var MSCORE = new Int32Array(256 * (MAXPLY + 4));

  function addPawnMove(out, n, from, to, pc, cap, capsOnly) {
    var r = to >> 4;
    if (r === 7 || r === 0) {
      out[n++] = enc(from, to, Q, 0, pc, cap);
      if (!capsOnly) {
        out[n++] = enc(from, to, N, 0, pc, cap);
        out[n++] = enc(from, to, R, 0, pc, cap);
        out[n++] = enc(from, to, B, 0, pc, cap);
      }
    } else out[n++] = enc(from, to, 0, 0, pc, cap);
    return n;
  }

  /** Pseudo-legal moves into out[base..]; returns the new end index. */
  function gen(out, base, capsOnly) {
    var n = base, us = side, them = side ^ 8;
    var sq, pc, t, to, p, d, i;
    for (sq = 0; sq < 120; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      pc = board[sq];
      if (!pc || (pc & 8) !== us) continue;
      t = pc & 7;
      if (t === P) {
        d = us ? -16 : 16;
        to = sq + d;
        var rto = to >> 4;
        if (!(to & 0x88) && board[to] === 0) {
          if (!capsOnly || rto === 7 || rto === 0) n = addPawnMove(out, n, sq, to, pc, 0, capsOnly);
          if (!capsOnly && (sq >> 4) === (us ? 6 : 1) && board[to + d] === 0) out[n++] = enc(sq, to + d, 0, F_DOUBLE, pc, 0);
        }
        for (i = -1; i <= 1; i += 2) {
          to = sq + d + i;
          if (to & 0x88) continue;
          p = board[to];
          if (p && (p & 8) === them) n = addPawnMove(out, n, sq, to, pc, p, capsOnly);
          else if (to === ep) out[n++] = enc(sq, to, 0, F_EP, pc, them | P);
        }
      } else if (t === N || t === K) {
        var offs = t === N ? NOFF : KOFF;
        for (i = 0; i < 8; i++) {
          to = sq + offs[i];
          if (to & 0x88) continue;
          p = board[to];
          if (p) { if ((p & 8) === them) out[n++] = enc(sq, to, 0, 0, pc, p); }
          else if (!capsOnly) out[n++] = enc(sq, to, 0, 0, pc, 0);
        }
        if (t === K && !capsOnly) {
          if (us === 0 && sq === 4) {
            if ((castle & 1) && !board[5] && !board[6] && board[7] === R && !attacked(4, 8) && !attacked(5, 8)) out[n++] = enc(4, 6, 0, F_CASTLE, pc, 0);
            if ((castle & 2) && !board[3] && !board[2] && !board[1] && board[0] === R && !attacked(4, 8) && !attacked(3, 8)) out[n++] = enc(4, 2, 0, F_CASTLE, pc, 0);
          } else if (us === 8 && sq === 116) {
            if ((castle & 4) && !board[117] && !board[118] && board[119] === (8 | R) && !attacked(116, 0) && !attacked(117, 0)) out[n++] = enc(116, 118, 0, F_CASTLE, pc, 0);
            if ((castle & 8) && !board[115] && !board[114] && !board[113] && board[112] === (8 | R) && !attacked(116, 0) && !attacked(115, 0)) out[n++] = enc(116, 114, 0, F_CASTLE, pc, 0);
          }
        }
      } else {
        var start = t === R ? 0 : 0, dirs;
        for (var pass = 0; pass < 2; pass++) {
          if (pass === 0) { if (t === R) continue; dirs = BDIR; }
          else { if (t === B) continue; dirs = RDIR; }
          for (i = 0; i < 4; i++) {
            d = dirs[i];
            to = sq + d;
            while (!(to & 0x88)) {
              p = board[to];
              if (p) { if ((p & 8) === them) out[n++] = enc(sq, to, 0, 0, pc, p); break; }
              if (!capsOnly) out[n++] = enc(sq, to, 0, 0, pc, 0);
              to += d;
            }
          }
        }
        void start;
      }
    }
    return n;
  }

  function make(m) {
    var from = m & 127, to = (m >>> 7) & 127, promo = (m >>> 14) & 7, flag = (m >>> 17) & 7;
    var pc = board[from];
    var s = sp;
    U_move[s] = m; U_castle[s] = castle; U_ep[s] = ep; U_half[s] = half;
    U_lo[s] = hashLo; U_hi[s] = hashHi;
    U_mg0[s] = mg[0]; U_mg1[s] = mg[1]; U_eg0[s] = eg[0]; U_eg1[s] = eg[1]; U_phase[s] = phase;
    if (ep >= 0) { hashLo ^= ZEP_LO[ep & 7]; hashHi ^= ZEP_HI[ep & 7]; }
    hashLo ^= ZC_LO[castle]; hashHi ^= ZC_HI[castle];
    var cap = 0;
    if (flag === F_EP) {
      var cs = to + (side === 0 ? -16 : 16);
      cap = board[cs];
      removePiece(cs);
    } else if (board[to]) {
      cap = board[to];
      removePiece(to);
    }
    U_cap[s] = cap;
    movePiece(from, to);
    if (promo) { removePiece(to); addPiece(to, side | promo); }
    if (flag === F_CASTLE) {
      if (to === from + 2) movePiece(from + 3, from + 1);
      else movePiece(from - 4, from - 1);
    }
    if ((pc & 7) === K) kingSq[side >> 3] = to;
    castle &= CASTLE_MASK[from] & CASTLE_MASK[to];
    hashLo ^= ZC_LO[castle]; hashHi ^= ZC_HI[castle];
    ep = flag === F_DOUBLE ? (from + to) >> 1 : -1;
    if (ep >= 0) { hashLo ^= ZEP_LO[ep & 7]; hashHi ^= ZEP_HI[ep & 7]; }
    half = (pc & 7) === P || cap ? 0 : half + 1;
    if (side === 8) moveNo++;
    side ^= 8;
    hashLo ^= ZSIDE_LO; hashHi ^= ZSIDE_HI;
    sp++;
  }

  function unmake() {
    sp--;
    var s = sp, m = U_move[s];
    side ^= 8;
    if (side === 8) moveNo--;
    if (m !== 0) {
      var from = m & 127, to = (m >>> 7) & 127, promo = (m >>> 14) & 7, flag = (m >>> 17) & 7;
      var pc = board[to], cap = U_cap[s];
      if (promo) { counts[pc]--; pc = side | P; counts[pc]++; }
      board[from] = pc;
      board[to] = 0;
      if (cap) {
        counts[cap]++;
        if (flag === F_EP) board[to + (side === 0 ? -16 : 16)] = cap;
        else board[to] = cap;
      }
      if (flag === F_CASTLE) {
        if (to === from + 2) { board[from + 3] = board[from + 1]; board[from + 1] = 0; }
        else { board[from - 4] = board[from - 1]; board[from - 1] = 0; }
      }
      if ((pc & 7) === K) kingSq[side >> 3] = from;
    }
    castle = U_castle[s]; ep = U_ep[s]; half = U_half[s];
    hashLo = U_lo[s]; hashHi = U_hi[s];
    mg[0] = U_mg0[s]; mg[1] = U_mg1[s]; eg[0] = U_eg0[s]; eg[1] = U_eg1[s]; phase = U_phase[s];
  }

  function makeNull() {
    var s = sp;
    U_move[s] = 0; U_castle[s] = castle; U_ep[s] = ep; U_half[s] = half;
    U_lo[s] = hashLo; U_hi[s] = hashHi;
    U_mg0[s] = mg[0]; U_mg1[s] = mg[1]; U_eg0[s] = eg[0]; U_eg1[s] = eg[1]; U_phase[s] = phase;
    if (ep >= 0) { hashLo ^= ZEP_LO[ep & 7]; hashHi ^= ZEP_HI[ep & 7]; }
    ep = -1;
    half = 0;
    if (side === 8) moveNo++;
    side ^= 8;
    hashLo ^= ZSIDE_LO; hashHi ^= ZSIDE_HI;
    sp++;
  }

  function legalMoves() {
    var base = 256 * (MAXPLY + 2);
    var n = gen(MOVES, base, false);
    var out = [];
    for (var i = base; i < n; i++) {
      var m = MOVES[i];
      make(m);
      if (!attacked(kingSq[(side ^ 8) >> 3], side)) out.push(m);
      unmake();
    }
    return out;
  }

  // ------------------------------------------------------------------ draws
  function repetitions() {
    var c = 0;
    for (var k = 2; k <= half && sp - k >= 0; k += 2) {
      if (U_lo[sp - k] === hashLo && U_hi[sp - k] === hashHi) c++;
    }
    return c;
  }
  function insufficient() {
    if (counts[P] || counts[8 | P] || counts[R] || counts[8 | R] || counts[Q] || counts[8 | Q]) return false;
    var minors = counts[N] + counts[B] + counts[8 | N] + counts[8 | B];
    if (minors <= 1) return true;
    if (minors === 2 && counts[B] === 1 && counts[8 | B] === 1) {
      var colors = [];
      for (var sq = 0; sq < 120; sq++) {
        if (sq & 0x88) { sq += 7; continue; }
        if ((board[sq] & 7) === B) colors.push(((sq >> 4) + (sq & 7)) & 1);
      }
      return colors.length === 2 && colors[0] === colors[1];
    }
    return false;
  }
  /** { over, kind: "mate"|"stalemate"|"fifty"|"repetition"|"material", winner: 0|8|-1, check } */
  function status() {
    var moves = legalMoves();
    var chk = inCheck();
    if (!moves.length) return { over: true, kind: chk ? "mate" : "stalemate", winner: chk ? side ^ 8 : -1, check: chk, moves: moves };
    if (half >= 100) return { over: true, kind: "fifty", winner: -1, check: chk, moves: moves };
    if (repetitions() >= 2) return { over: true, kind: "repetition", winner: -1, check: chk, moves: moves };
    if (insufficient()) return { over: true, kind: "material", winner: -1, check: chk, moves: moves };
    return { over: false, kind: "", winner: -1, check: chk, moves: moves };
  }

  // ------------------------------------------------------------------ eval
  function evaluate() {
    var ph = phase > 24 ? 24 : phase;
    var s = ((mg[0] - mg[1]) * ph + (eg[0] - eg[1]) * (24 - ph)) / 24 | 0;
    if (counts[B] >= 2) s += 30;
    if (counts[8 | B] >= 2) s -= 30;
    // Mop-up: help convert won endgames by herding the lone king.
    if (ph <= 8) {
      var diff = eg[0] - eg[1];
      if (diff > 350 || diff < -350) {
        var strong = diff > 0 ? 0 : 1;
        var wk = kingSq[strong ^ 1], sk = kingSq[strong];
        var wf = wk & 7, wr = wk >> 4;
        var cd = Math.max(3 - wf, wf - 4) + Math.max(3 - wr, wr - 4);
        var kd = Math.abs(wf - (sk & 7)) + Math.abs(wr - (sk >> 4));
        var bonus = cd * 12 + (14 - kd) * 5;
        s += strong === 0 ? bonus : -bonus;
      }
    }
    return (side === 0 ? s : -s) + 8;
  }

  // ------------------------------------------------------------------ search
  var TT_BITS = 18, TT_SIZE = 1 << TT_BITS, TT_MASK = TT_SIZE - 1;
  var TT_KEY = new Int32Array(TT_SIZE), TT_MOVE = new Int32Array(TT_SIZE), TT_SCORE = new Int32Array(TT_SIZE);
  var TT_META = new Int16Array(TT_SIZE); // depth << 2 | flag (1 exact, 2 lower, 3 upper); 0 = empty
  var KILL = new Int32Array(MAXPLY * 2 + 8);
  var HIST = new Int32Array(16 * 128);

  var nodes = 0, sliceLimit = 0, maxNodes = 0, aborted = false, sliceStart = 0, sliceMs = 0;
  var now = function () { return root.performance && root.performance.now ? root.performance.now() : Date.now(); };

  function ttStore(depth, flag, score, move, ply) {
    var i = hashLo & TT_MASK;
    if (score > MATE - 500) score += ply;
    else if (score < -MATE + 500) score -= ply;
    var meta = TT_META[i];
    if (meta && TT_KEY[i] === hashHi && (meta >> 2) > depth && flag !== 1) return;
    TT_KEY[i] = hashHi; TT_MOVE[i] = move; TT_SCORE[i] = score; TT_META[i] = (depth << 2) | flag;
  }

  function scoreMoves(base, n, ttMove, ply) {
    var k0 = KILL[ply * 2], k1 = KILL[ply * 2 + 1];
    for (var i = base; i < n; i++) {
      var m = MOVES[i], sc;
      var cap = (m >>> 20) & 15, pc = (m >>> 24) & 15, promo = (m >>> 14) & 7;
      if (m === ttMove) sc = 2000000;
      else if (cap || promo) sc = 1000000 + ORDER_VAL[cap & 7] * 10 - ORDER_VAL[pc & 7] / 10 + (promo === Q ? 9000 : 0);
      else if (m === k0) sc = 900000;
      else if (m === k1) sc = 800000;
      else sc = HIST[pc * 128 + ((m >>> 7) & 127)];
      MSCORE[i] = sc;
    }
  }
  function pickNext(i, n) {
    var best = i, bs = MSCORE[i];
    for (var j = i + 1; j < n; j++) if (MSCORE[j] > bs) { bs = MSCORE[j]; best = j; }
    if (best !== i) {
      var tm = MOVES[i]; MOVES[i] = MOVES[best]; MOVES[best] = tm;
      var ts = MSCORE[i]; MSCORE[i] = MSCORE[best]; MSCORE[best] = ts;
    }
    return MOVES[i];
  }

  function tick() {
    if ((++nodes & 255) === 0) {
      if (nodes >= maxNodes) aborted = true;
      else if ((T && (T.depth >= 2 || T.progress)) && (nodes >= sliceLimit || (sliceMs > 0 && now() - sliceStart > sliceMs))) aborted = true;
    }
  }

  function qsearch(alpha, beta, ply) {
    tick();
    if (aborted) return 0;
    var stand = evaluate();
    if (ply >= MAXPLY) return stand;
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    var base = ply * 256;
    var n = gen(MOVES, base, true);
    scoreMoves(base, n, 0, ply);
    for (var i = base; i < n; i++) {
      var m = pickNext(i, n);
      var cap = (m >>> 20) & 15;
      if (!((m >>> 14) & 7) && stand + VAL_EG[cap & 7] + 200 < alpha) continue;
      make(m);
      if (attacked(kingSq[(side ^ 8) >> 3], side)) { unmake(); continue; }
      var sc = -qsearch(-beta, -alpha, ply + 1);
      unmake();
      if (aborted) return 0;
      if (sc > stand) {
        stand = sc;
        if (sc > alpha) {
          alpha = sc;
          if (sc >= beta) break;
        }
      }
    }
    return stand;
  }

  var useNull = true, useLMR = true;
  function search(depth, alpha, beta, ply, nullOk) {
    tick();
    if (aborted) return 0;
    if (ply > 0) {
      if (half >= 100) return 0;
      for (var k = 2; k <= half && sp - k >= 0; k += 2) if (U_lo[sp - k] === hashLo && U_hi[sp - k] === hashHi) return 0;
    }
    var chk = inCheck();
    if (chk && ply < MAXPLY - 8) depth++;
    if (depth <= 0 || ply >= MAXPLY - 4) return qsearch(alpha, beta, ply);

    var ti = hashLo & TT_MASK, ttMove = 0;
    var meta = TT_META[ti];
    if (meta && TT_KEY[ti] === hashHi) {
      ttMove = TT_MOVE[ti];
      if ((meta >> 2) >= depth && ply > 0) {
        var ts = TT_SCORE[ti], fl = meta & 3;
        if (ts > MATE - 500) ts -= ply;
        else if (ts < -MATE + 500) ts += ply;
        if (fl === 1 || (fl === 2 && ts >= beta) || (fl === 3 && ts <= alpha)) return ts;
      }
    }

    var us = side >> 3;
    if (useNull && nullOk && !chk && depth >= 3 && beta < MATE - 500 &&
      counts[(side) | N] + counts[(side) | B] + counts[(side) | R] + counts[(side) | Q] > 0 && evaluate() >= beta) {
      makeNull();
      var ns = -search(depth - 3, -beta, -beta + 1, ply + 1, false);
      unmake();
      if (aborted) return 0;
      if (ns >= beta) return beta;
    }
    void us;

    var base = ply * 256;
    var n = gen(MOVES, base, false);
    scoreMoves(base, n, ttMove, ply);
    var legal = 0, best = -INF, bestMove = 0, origAlpha = alpha;
    for (var i = base; i < n; i++) {
      var m = pickNext(i, n);
      make(m);
      if (attacked(kingSq[(side ^ 8) >> 3], side)) { unmake(); continue; }
      legal++;
      var sc;
      var quiet = !((m >>> 20) & 15) && !((m >>> 14) & 7);
      if (legal === 1) {
        sc = -search(depth - 1, -beta, -alpha, ply + 1, true);
      } else {
        var red = 0;
        if (useLMR && depth >= 3 && legal > 3 && quiet && !chk && m !== KILL[ply * 2] && m !== KILL[ply * 2 + 1] && !inCheck()) {
          red = legal > 8 ? 2 : 1;
        }
        sc = -search(depth - 1 - red, -alpha - 1, -alpha, ply + 1, true);
        if (!aborted && sc > alpha && red) sc = -search(depth - 1, -alpha - 1, -alpha, ply + 1, true);
        if (!aborted && sc > alpha && sc < beta) sc = -search(depth - 1, -beta, -alpha, ply + 1, true);
      }
      unmake();
      if (aborted) return 0;
      if (sc > best) {
        best = sc;
        bestMove = m;
        if (sc > alpha) {
          alpha = sc;
          if (sc >= beta) {
            if (quiet) {
              if (KILL[ply * 2] !== m) { KILL[ply * 2 + 1] = KILL[ply * 2]; KILL[ply * 2] = m; }
              var hi = ((m >>> 24) & 15) * 128 + ((m >>> 7) & 127);
              HIST[hi] += depth * depth;
              if (HIST[hi] > 700000) for (var h = 0; h < HIST.length; h++) HIST[h] >>= 1;
            }
            break;
          }
        }
      }
    }
    if (!legal) return chk ? -MATE + ply : 0;
    ttStore(depth, best >= beta ? 2 : best <= origAlpha ? 3 : 1, best, bestMove, ply);
    return best;
  }

  // ------------------------------------------------------------------ sliced thinking
  var T = null;
  /**
   * opts: { maxDepth, maxNodes, noise (cp, max random bonus per root move), rand () → [0,1) }
   */
  function startThink(opts) {
    var moves = legalMoves();
    var rand = opts.rand || Math.random;
    // Shuffle for variety among equals, then order captures first.
    for (var i = moves.length - 1; i > 0; i--) {
      var j = Math.floor(rand() * (i + 1));
      var tmp = moves[i]; moves[i] = moves[j]; moves[j] = tmp;
    }
    var noise = moves.map(function () { return Math.floor(rand() * (opts.noise || 0)); });
    T = {
      moves: moves,
      noise: noise,
      scores: moves.map(function () { return 0; }),
      order: moves.map(function (_, k) { return k; }),
      depth: 1,
      maxDepth: opts.maxDepth || 4,
      maxNodes: opts.maxNodes || 100000,
      startNodes: 0,
      best: moves.length ? moves[0] : 0,
      bestScore: 0,
      completed: 0,
      partialBest: 0,
      iter: null,
      progress: false,
      done: moves.length <= 1,
    };
    nodes = 0;
    KILL.fill(0);
    for (var h = 0; h < HIST.length; h++) HIST[h] >>= 2;
    useNull = opts.maxDepth >= 4;
    useLMR = opts.maxDepth >= 4;
    return T;
  }

  // Resumable root search: progress is kept per root move so a slice that runs
  // out of budget continues where it stopped (completed subtrees hit the TT).
  function rootSearch(depth) {
    var it = T.iter;
    if (!it || it.depth !== depth) it = T.iter = { depth: depth, idx: 0, bestScore: -INF, best: 0 };
    while (it.idx < T.order.length) {
      var idx = T.order[it.idx];
      var m = T.moves[idx], nz = T.noise[idx];
      var first = it.idx === 0;
      make(m);
      var sc;
      if (first) sc = -search(depth - 1, -INF, INF, 1, true);
      else {
        var thr = it.bestScore - nz;
        if (thr < -INF + 1) thr = -INF + 1;
        sc = -search(depth - 1, -thr - 1, -thr, 1, true);
        if (!aborted && sc > thr) sc = -search(depth - 1, -INF, -thr, 1, true);
      }
      unmake();
      if (aborted) return false;
      T.progress = true;
      T.scores[idx] = sc;
      if (first || sc + nz > it.bestScore) {
        it.bestScore = sc + nz;
        it.best = m;
        if (!first && T.completed > 0) T.partialBest = m;
      }
      it.idx++;
    }
    T.best = it.best;
    T.bestScore = it.bestScore;
    T.iter = null;
    return true;
  }

  /** Run up to `budget` nodes (and roughly `ms` milliseconds). Returns true when a move is ready. */
  function thinkStep(budget, ms) {
    if (!T) return true;
    if (T.done) return true;
    aborted = false;
    sliceLimit = nodes + budget;
    maxNodes = T.maxNodes;
    sliceStart = now();
    sliceMs = ms || 0;
    T.progress = false;
    while (!T.done) {
      var ok = rootSearch(T.depth);
      if (!ok) {
        if (nodes >= T.maxNodes) {
          if (T.partialBest) T.best = T.partialBest;
          T.done = true;
        }
        return T.done;
      }
      T.completed = T.depth;
      T.partialBest = 0;
      // Re-order: best first, then by score.
      var sc = T.scores, nzz = T.noise;
      T.order.sort(function (a, b) { return sc[b] + nzz[b] - (sc[a] + nzz[a]); });
      var bi = T.moves.indexOf(T.best);
      var pos = T.order.indexOf(bi);
      if (pos > 0) { T.order.splice(pos, 1); T.order.unshift(bi); }
      T.depth++;
      if (T.depth > T.maxDepth || nodes >= T.maxNodes || Math.abs(T.bestScore) > MATE - 200) T.done = true;
    }
    return true;
  }
  /** Stop early (time limit): keep the deepest completed result. */
  function thinkFinish() {
    if (!T || T.done) return;
    if (T.partialBest) T.best = T.partialBest;
    T.done = true;
  }
  function thinkResult() { return T ? T.best : 0; }
  function thinkInfo() { return T ? { depth: T.completed, nodes: nodes, score: T.bestScore } : null; }
  function cancelThink() { T = null; aborted = false; }

  // ------------------------------------------------------------------ helpers
  function perft(depth) {
    if (depth === 0) return 1;
    var base = sp * 0 + 256 * (depth + 2);
    var n = gen(MOVES, base, false);
    var total = 0;
    for (var i = base; i < n; i++) {
      var m = MOVES[i];
      make(m);
      if (!attacked(kingSq[(side ^ 8) >> 3], side)) total += perft(depth - 1);
      unmake();
    }
    return total;
  }

  function info(m) {
    return {
      from: m & 127, to: (m >>> 7) & 127, promo: (m >>> 14) & 7, flag: (m >>> 17) & 7,
      cap: (m >>> 20) & 15, piece: (m >>> 24) & 15,
    };
  }
  var FILES = "abcdefgh";
  function sqName(sq) { return FILES[sq & 7] + ((sq >> 4) + 1); }

  /**
   * Figurine notation parts for a legal move in the current position (call before making it).
   * Returns { icon: type|0, pre: "", text: "E4", promo: type|0, suffix: "+" }.
   */
  function notation(m, legal) {
    var mi = info(m), t = mi.piece & 7;
    var out = { icon: 0, text: "", promo: 0, suffix: "" };
    if (mi.flag === F_CASTLE) out.text = mi.to > mi.from ? "O-O" : "O-O-O";
    else if (t === P) {
      out.text = mi.cap ? FILES[mi.from & 7] + "×" + sqName(mi.to) : sqName(mi.to);
      if (mi.promo) { out.text += "="; out.promo = mi.promo; }
    } else {
      out.icon = t;
      var amb = false, sameFile = false, sameRank = false;
      legal = legal || legalMoves();
      for (var i = 0; i < legal.length; i++) {
        var o = info(legal[i]);
        if (legal[i] !== m && o.piece === mi.piece && o.to === mi.to && o.from !== mi.from) {
          amb = true;
          if ((o.from & 7) === (mi.from & 7)) sameFile = true;
          if ((o.from >> 4) === (mi.from >> 4)) sameRank = true;
        }
      }
      var dis = "";
      if (amb) {
        if (!sameFile) dis = FILES[mi.from & 7];
        else if (!sameRank) dis = String((mi.from >> 4) + 1);
        else dis = sqName(mi.from);
      }
      out.text = dis + (mi.cap ? "×" : "") + sqName(mi.to);
    }
    make(m);
    if (inCheck()) out.suffix = legalMoves().length ? "+" : "#";
    unmake();
    out.text = out.text.toUpperCase();
    return out;
  }

  root.Chess = {
    P: P, N: N, B: B, R: R, Q: Q, K: K,
    F_DOUBLE: F_DOUBLE, F_EP: F_EP, F_CASTLE: F_CASTLE, MATE: MATE,
    START_FEN: START_FEN,
    board: board,
    get side() { return side; },
    get ply() { return sp; },
    get half() { return half; },
    get moveNo() { return moveNo; },
    get kingSq() { return kingSq; },
    get hash() { return [hashLo, hashHi]; },
    counts: counts,
    loadFEN: loadFEN,
    legalMoves: legalMoves,
    make: make,
    unmake: unmake,
    inCheck: inCheck,
    attacked: attacked,
    status: status,
    evaluate: evaluate,
    startThink: startThink,
    thinkStep: thinkStep,
    thinkResult: thinkResult,
    thinkFinish: thinkFinish,
    thinkInfo: thinkInfo,
    cancelThink: cancelThink,
    perft: perft,
    info: info,
    sqName: sqName,
    notation: notation,
    lastMove: function () { return sp > 0 ? U_move[sp - 1] : 0; },
    lastCaptured: function () { return sp > 0 ? U_cap[sp - 1] : 0; },
  };
})(typeof window !== "undefined" ? window : globalThis);
