// ================== بلوت (Saudi Baloot) ==================
// 32 cards (7..A), 2 teams (0&2 vs 1&3). Rank values: 11=J 12=Q 13=K 14=A.
// Bidding: round 1 on the face-up card (حكم / صن / أشكل / بس), round 2 (حكم ثاني بنقشة ثانية / صن / بس).
// Doubling in Hokm: دبل ×2 → ثري ×3 → فور ×4 → قهوة (winner takes the game). In Sun: دبل ×2 only when buyer ≥101 and the other team <101.
// Projects (auto-declared on the first trick): سرا, خمسين, مية, أربعمية, and بلوت (K+Q of trump in Hokm).
// Game to 152.

const SUITS = ['S', 'H', 'D', 'C'];
const suit = (c) => c[0];
const rank = (c) => +c.slice(1);
const next = (s) => (s + 1) % 4;
const team = (s) => s % 2;
const SN = { S: 'بستوني ♠', H: 'كبة ♥', D: 'ديناري ♦', C: 'سباتي ♣' };
const RN = { 7: '7', 8: '8', 9: '9', 10: '10', 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };

// strength inside a suit (higher wins)
const STR_N = { 7: 0, 8: 1, 9: 2, 11: 3, 12: 4, 13: 5, 10: 6, 14: 7 };
const STR_T = { 7: 0, 8: 1, 12: 2, 13: 3, 10: 4, 14: 5, 9: 6, 11: 7 };
// card points (abnat)
const PTS_N = { 14: 11, 10: 10, 13: 4, 12: 3, 11: 2, 9: 0, 8: 0, 7: 0 };
const PTS_T = { 11: 20, 9: 14, 14: 11, 10: 10, 13: 4, 12: 3, 8: 0, 7: 0 };

const PROJ = {
  sun: { sira: 4, f50: 10, f100: 20, f400: 40 },
  hokm: { sira: 2, f50: 5, f100: 10 },
};
const PROJ_NAMES = { sira: 'سرا', f50: 'خمسين', f100: 'مية', f400: 'أربعمية', baloot: 'بلوت' };
const PROJ_ORDER = { sira: 1, f50: 2, f100: 3, f400: 4 };

function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function deck32() { const d = []; for (const s of SUITS) for (let r = 7; r <= 14; r++) d.push(s + r); return shuffle(d); }

export class Baloot {
  constructor() {
    this.type = 'baloot';
    this.pending = null;
    this.over = false;
    this.winners = [];
    this.history = [];
    this.msg = '';
    this.dealer = Math.floor(Math.random() * 4);
    this.teamScores = [0, 0];
    this.handNo = 0;
    this.startHand();
  }
  next(s) { return next(s); }
  tick() { const p = this.pending; if (!p) return; this.pending = null; this[p.fn](); }
  check(seat) {
    if (this.over) throw new Error('اللعبة انتهت');
    if (this.pending) throw new Error('انتظر لحظة');
    if (seat !== this.turn) throw new Error('غير دورك');
  }

  // ---------- dealing & bidding ----------
  startHand() {
    this.handNo++;
    const d = deck32();
    this.hands = [0, 1, 2, 3].map((i) => d.slice(i * 5, i * 5 + 5));
    this.buyCard = d[20];
    this.deck = d.slice(21);
    this.trick = []; this.lastTrick = null; this.tricksWon = [0, 0, 0, 0]; this.trickCount = 0;
    this.abnat = [0, 0];
    this.mode = null; this.trump = null; this.buyer = -1; this.declarer = -1; this.mult = 1; this.gahwa = false;
    this.bids = [null, null, null, null];
    this.round = 1;
    this.hokmBy = -1; this.hokmSuit = null; this.spoken = 0;
    this.projects = [[], [], [], []]; this.projWinner = -1; this.balootSeat = -1;
    this.dblStep = 0; this.dblTurn = -1;
    this.phase = 'bidding';
    this.turn = next(this.dealer);
    this.msg = `المشترى ${RN[rank(this.buyCard)]} ${SN[suit(this.buyCard)]}`;
  }
  redeal() { this.dealer = next(this.dealer); this.startHand(); }

  bidOptions(seat) {
    const o = [];
    if (this.round === 1) {
      if (this.hokmBy < 0) o.push({ l: `حكم ${SN[suit(this.buyCard)]}`, a: { type: 'hokm' } });
      o.push({ l: 'صن ☀️', a: { type: 'sun' } });
      // أشكل: only the last two to speak (the dealer and the player before him)
      if (this.hokmBy < 0 && (seat === this.dealer || next(seat) === this.dealer)) o.push({ l: 'أشكل', a: { type: 'ashkal' } });
    } else {
      if (this.hokmBy < 0) for (const s of SUITS) if (s !== suit(this.buyCard)) o.push({ l: `حكم ${SN[s]}`, a: { type: 'hokm', suit: s } });
      o.push({ l: 'صن ☀️', a: { type: 'sun' } });
    }
    o.push({ l: this.hokmBy >= 0 ? 'أقبل (بس)' : 'بس', a: { type: 'pass' }, pass: true });
    return o;
  }
  bidAct(seat, a) {
    const label = (t) => { this.bids[seat] = t; };
    if (a.type === 'sun') { label('صن'); return this.setContract('sun', seat, seat); }
    if (a.type === 'ashkal') {
      if (this.round !== 1 || this.hokmBy >= 0 || !(seat === this.dealer || next(seat) === this.dealer)) throw new Error('الأشكل مو متاح لك');
      label('أشكل'); return this.setContract('sun', (seat + 2) % 4, seat);
    }
    if (a.type === 'hokm') {
      if (this.hokmBy >= 0) throw new Error('في حكم قبلك — تقدر تقول صن أو بس');
      const s = this.round === 1 ? suit(this.buyCard) : a.suit;
      if (!SUITS.includes(s) || (this.round === 2 && s === suit(this.buyCard))) throw new Error('اختر نقشة ثانية غير المشترى');
      this.hokmBy = seat; this.hokmSuit = s;
      label(this.round === 1 ? 'حكم' : 'حكم ' + SN[s].slice(-1));
      this.spoken++;
      return this.afterBid(seat);
    }
    if (a.type === 'pass') { label('بس'); this.spoken++; return this.afterBid(seat); }
    throw new Error('اختر: حكم أو صن أو بس');
  }
  afterBid(seat) {
    if (this.hokmBy >= 0) {
      // everyone after the hokm caller gets one chance to override with Sun
      const n = next(seat);
      if (n === this.hokmBy) return this.setContract('hokm', this.hokmBy, this.hokmBy, this.hokmSuit);
      this.turn = n; return;
    }
    if (this.spoken >= 4) {
      if (this.round === 1) {
        this.round = 2; this.spoken = 0; this.bids = [null, null, null, null];
        this.turn = next(this.dealer);
        this.msg = 'الجولة الثانية — حكم بنقشة ثانية أو صن';
        return;
      }
      this.msg = 'الكل قال بس — توزيع جديد';
      this.turn = -1; this.phase = 'redeal';
      this.pending = { delay: 2200, fn: 'redeal' };
      return;
    }
    this.turn = next(seat);
  }
  setContract(mode, buyer, declarer, trumpSuit) {
    this.mode = mode; this.buyer = buyer; this.declarer = declarer;
    this.trump = mode === 'hokm' ? trumpSuit : null;
    // finish the deal: buyer takes the face-up card + 2, everyone else 3
    for (let k = 1; k <= 4; k++) {
      const s = (this.dealer + k) % 4;
      if (s === buyer) this.hands[s].push(this.buyCard, ...this.deck.splice(0, 2));
      else this.hands[s].push(...this.deck.splice(0, 3));
    }
    const who = declarer !== buyer ? ' (أشكل)' : '';
    this.msg = mode === 'sun' ? `صن ☀️${who}` : `حكم ${SN[this.trump]}`;
    this.detectProjects();
    // doubling
    if (this.canDouble()) { this.phase = 'double'; this.dblStep = 0; this.turn = next(buyer); }
    else this.startPlay();
  }
  canDouble() {
    if (this.mode === 'hokm') return true;
    const bt = team(this.buyer);
    return this.teamScores[bt] >= 101 && this.teamScores[1 - bt] < 101;
  }
  doubleOptions() {
    const steps = [{ l: 'دبل ✖️2', m: 2 }, { l: 'ثري ✖️3', m: 3 }, { l: 'فور ✖️4', m: 4 }, { l: 'قهوة ☕', m: 'g' }];
    const st = steps[this.dblStep];
    return [{ l: st.l, a: { type: 'dbl' } }, { l: this.dblStep === 0 ? 'بدون دبل' : 'لا', a: { type: 'nodbl' }, pass: true }];
  }
  doubleAct(seat, a) {
    if (a.type === 'nodbl') {
      // first defender may pass the chance to his partner
      if (this.dblStep === 0 && seat === next(this.buyer)) { this.turn = (seat + 2) % 4; return; }
      return this.startPlay();
    }
    if (a.type !== 'dbl') throw new Error('دبل أو لا');
    this.dblStep++;
    const lbl = ['', 'دبل ✖️2', 'ثري ✖️3', 'فور ✖️4', 'قهوة ☕'][this.dblStep];
    this.bids[seat] = lbl.split(' ')[0];
    if (this.dblStep === 4) { this.gahwa = true; this.mult = 4; this.msg += ' — قهوة ☕'; return this.startPlay(); }
    this.mult = this.dblStep + 1;
    this.msg = (this.mode === 'sun' ? 'صن ☀️' : `حكم ${SN[this.trump]}`) + ` — ${lbl}`;
    if (this.mode === 'sun') return this.startPlay();
    // the other team answers
    this.turn = team(seat) === team(this.buyer) ? next(this.buyer) : this.buyer;
  }
  startPlay() {
    this.phase = 'playing';
    this.turn = next(this.dealer);
    this.bids = [null, null, null, null];
  }

  // ---------- projects ----------
  detectProjects() {
    const out = [[], [], [], []];
    for (let s = 0; s < 4; s++) {
      const h = this.hands[s];
      for (const su of SUITS) {
        const rs = h.filter((c) => suit(c) === su).map(rank).sort((a, b) => a - b);
        let run = rs.length ? [rs[0]] : [];
        const flush = (r) => {
          if (r.length >= 5) out[s].push({ k: 'f100', top: r[r.length - 1] });
          else if (r.length === 4) out[s].push({ k: 'f50', top: r[r.length - 1] });
          else if (r.length === 3) out[s].push({ k: 'sira', top: r[r.length - 1] });
        };
        for (let i = 1; i < rs.length; i++) { if (rs[i] === rs[i - 1] + 1) run.push(rs[i]); else { flush(run); run = [rs[i]]; } }
        flush(run);
      }
      for (const r of [14, 13, 12, 11, 10]) {
        if (h.filter((c) => rank(c) === r).length === 4) out[s].push({ k: r === 14 && this.mode === 'sun' ? 'f400' : 'f100', top: r, four: true });
      }
      if (this.mode === 'hokm' && h.includes(this.trump + '13') && h.includes(this.trump + '12')) this.balootSeat = s;
    }
    if (this.mode === 'hokm') for (const p of out) for (let i = p.length - 1; i >= 0; i--) if (p[i].k === 'f400') p[i].k = 'f100';
    this.projects = out;
    // the team with the single best project keeps all of its projects; ties go to whoever plays first
    let best = null;
    for (let k = 1; k <= 4; k++) {
      const s = (this.dealer + k) % 4;
      for (const p of out[s]) {
        const sc = PROJ_ORDER[p.k] * 100 + p.top + (p.four ? 50 : 0);
        if (!best || sc > best.sc) best = { sc, s };
      }
    }
    this.projWinner = best ? team(best.s) : -1;
  }
  projPoints(t) {
    if (this.projWinner !== t) return 0;
    const tbl = PROJ[this.mode];
    let n = 0;
    for (const s of [t, t + 2]) for (const p of this.projects[s]) n += tbl[p.k] || 0;
    return n;
  }
  projLabel(s) {
    const ps = this.projects[s].map((p) => PROJ_NAMES[p.k]);
    if (this.balootSeat === s) ps.push('بلوت');
    return ps.join(' + ');
  }

  // ---------- play ----------
  str(c) { return suit(c) === this.trump ? 100 + STR_T[rank(c)] : STR_N[rank(c)]; }
  pts(c) { return suit(c) === this.trump ? PTS_T[rank(c)] : PTS_N[rank(c)]; }
  winnerOf(trick) {
    const led = suit(trick[0].card);
    let best = trick[0];
    for (const t of trick.slice(1)) {
      const s = suit(t.card), bs = suit(best.card);
      if (s === bs) { if (this.str(t.card) > this.str(best.card)) best = t; }
      else if (this.trump && s === this.trump && bs !== this.trump) best = t;
      else if (s === led && bs !== led && bs !== this.trump) best = t;
    }
    return best.seat;
  }
  legalCards(seat) {
    if (this.phase !== 'playing' || !this.hands) return [];
    const h = this.hands[seat];
    if (!this.trick.length) return h.slice();
    const led = suit(this.trick[0].card);
    const follow = h.filter((c) => suit(c) === led);
    const trumps = this.trump ? h.filter((c) => suit(c) === this.trump) : [];
    const bestTrump = this.trick.filter((t) => suit(t.card) === this.trump).reduce((m, t) => Math.max(m, this.str(t.card)), -1);
    if (follow.length) {
      // trump led: must go higher if you can (يكبّر)
      if (led === this.trump) { const up = follow.filter((c) => this.str(c) > bestTrump); return up.length ? up : follow; }
      return follow;
    }
    if (!trumps.length) return h.slice();
    // void in the led suit: must cut with trump, unless your partner already holds the trick
    const w = this.winnerOf(this.trick);
    if (team(w) === team(seat)) return h.slice();
    const up = trumps.filter((c) => this.str(c) > bestTrump);
    return up.length ? up : (bestTrump >= 0 ? h.slice() : trumps);
  }
  act(seat, a) {
    this.check(seat);
    if (this.phase === 'bidding') return this.bidAct(seat, a);
    if (this.phase === 'double') return this.doubleAct(seat, a);
    if (this.phase === 'playing') {
      if (a.type !== 'play') throw new Error('العب ورقة');
      if (!this.legalCards(seat).includes(a.card)) throw new Error(this.trick.length && !this.hands[seat].some((c) => suit(c) === suit(this.trick[0].card)) ? 'لازم تقطع بالحكم' : 'لازم تنزل من نفس النقشة');
      const h = this.hands[seat];
      h.splice(h.indexOf(a.card), 1);
      this.trick.push({ seat, card: a.card });
      if (this.trickCount === 0 && this.projects[seat].length) this.bids[seat] = this.projLabel(seat);
      if (this.trick.length === 4) { this.turn = -1; this.pending = { delay: 1300, fn: 'endTrick' }; }
      else this.turn = next(seat);
      return;
    }
    throw new Error('ما فيه حركة الحين');
  }
  endTrick() {
    const w = this.winnerOf(this.trick);
    const t = this.trick;
    this.lastTrick = { cards: t, winner: w };
    this.tricksWon[w]++;
    this.trickCount++;
    this.abnat[team(w)] += t.reduce((n, x) => n + this.pts(x.card), 0);
    if (this.trickCount === 1) this.bids = [null, null, null, null];
    this.trick = [];
    this.turn = w;
    if (this.trickCount === 8) { this.abnat[team(w)] += 10; this.scoreHand(); }
  }
  scoreHand() {
    const bt = team(this.buyer), ot = 1 - bt;
    const total = this.mode === 'sun' ? 26 : 16;
    const tk = [this.tricksWon[0] + this.tricksWon[2], this.tricksWon[1] + this.tricksWon[3]];
    const pp = [this.projPoints(0), this.projPoints(1)];
    const bal = [0, 0]; if (this.balootSeat >= 0) bal[team(this.balootSeat)] = 2;
    let pts;
    let kaboot = -1;
    if (tk[0] === 8 || tk[1] === 8) {
      kaboot = tk[0] === 8 ? 0 : 1;
      pts = [0, 0]; pts[kaboot] = this.mode === 'sun' ? 44 : 25;
    } else if (this.mode === 'sun') {
      const a = Math.round(this.abnat[0] / 5); pts = [a, total - a];
    } else {
      const a = Math.floor((this.abnat[0] + 4) / 10); pts = [a, total - a];
    }
    const bTot = pts[bt] + pp[bt] + bal[bt], oTot = pts[ot] + pp[ot] + bal[ot];
    const made = kaboot >= 0 ? kaboot === bt : bTot > oTot;
    const deltas = [0, 0];
    if (this.mult > 1 || !made) {
      // the winner takes everything (×multiplier); baloot is never doubled
      const win = made ? bt : ot;
      deltas[win] = (pts[0] + pts[1] + pp[0] + pp[1]) * this.mult;
      deltas[0] += bal[0]; deltas[1] += bal[1];
    } else {
      deltas[0] = pts[0] + pp[0] + bal[0];
      deltas[1] = pts[1] + pp[1] + bal[1];
    }
    this.teamScores[0] += deltas[0]; this.teamScores[1] += deltas[1];
    this.history.push({ n: this.handNo, buyer: this.buyer, mode: this.mode, trump: this.trump, mult: this.mult, gahwa: this.gahwa, made, kaboot,
      abnat: this.abnat.slice(), proj: pp, deltas, scores: this.teamScores.slice() });
    this.turn = -1;
    let win = null;
    if (this.gahwa) win = made ? bt : ot;
    else {
      const [a, b] = this.teamScores;
      if (a >= 152 || b >= 152) win = a === b ? bt : a > b ? 0 : 1;
      if (win === null && this.handNo >= 60) win = a >= b ? 0 : 1;
    }
    if (win !== null) {
      this.over = true; this.phase = 'gameOver';
      this.winners = win === 0 ? [0, 2] : [1, 3];
      this.msg = 'انتهت اللعبة';
    } else {
      this.phase = 'handEnd';
      this.msg = kaboot >= 0 ? 'كبوت! 🔥' : made ? 'المشتري جابها ✅' : 'المشتري خسران ❌';
      this.pending = { delay: 5500, fn: 'redeal' };
    }
  }

  view(seat) {
    let actions = null;
    if (seat === this.turn && !this.pending && !this.over) {
      if (this.phase === 'bidding') actions = { choices: { title: this.round === 1 ? 'المشترى — شو بدك؟' : 'الجولة الثانية', opts: this.bidOptions(seat) } };
      if (this.phase === 'double') actions = { choices: { title: this.dblStep === 0 ? 'بدك تدبّل؟' : 'الخصم دبّل — بترد؟', opts: this.doubleOptions() } };
    }
    return {
      type: this.type, phase: this.phase, turn: this.turn, dealer: this.dealer,
      hand: seat >= 0 && this.hands ? this.hands[seat] : [],
      handCounts: this.hands.map((h) => h.length),
      trick: this.trick, lastTrick: this.lastTrick, tricksWon: this.tricksWon,
      trump: this.trump, mode: this.mode, buyer: this.buyer, declarer: this.declarer, mult: this.mult, gahwa: this.gahwa,
      buyCard: this.phase === 'bidding' || this.phase === 'redeal' ? this.buyCard : null, round: this.round,
      bids: this.bids, teamScores: this.teamScores, abnat: this.abnat,
      msg: this.msg, history: this.history.slice(-40), over: this.over, winners: this.winners,
      legal: seat >= 0 && seat === this.turn && !this.pending && !this.over ? this.legalCards(seat) : [],
      actions,
    };
  }

  // ---------- bots ----------
  hokmStrength(hand, s) {
    let v = 0;
    for (const c of hand) {
      if (suit(c) === s) v += { 11: 3, 9: 2.2, 14: 1.4, 10: 1, 13: 0.7, 12: 0.6, 8: 0.5, 7: 0.5 }[rank(c)];
      else if (rank(c) === 14) v += 1;
      else if (rank(c) === 10 && hand.includes(suit(c) + '14')) v += 0.5;
    }
    return v;
  }
  sunStrength(hand) {
    let v = 0;
    for (const c of hand) {
      if (rank(c) === 14) v += 1.6;
      else if (rank(c) === 10) v += hand.includes(suit(c) + '14') ? 1 : 0.3;
      else if (rank(c) === 13) v += 0.2;
    }
    return v;
  }
  botAction(seat) {
    if (this.phase === 'bidding') {
      const opts = this.bidOptions(seat).map((o) => o.a);
      const h = [...this.hands[seat], this.buyCard];
      if (this.sunStrength(h) >= 4.6 && opts.some((o) => o.type === 'sun')) return { type: 'sun' };
      if (this.hokmBy < 0) {
        if (this.round === 1 && this.hokmStrength(h, suit(this.buyCard)) >= 5.5 && (this.hokmBy < 0 || team(this.hokmBy) !== team(seat))) return { type: 'hokm' };
        if (this.round === 2) {
          let best = null, bv = 0;
          for (const s of SUITS) if (s !== suit(this.buyCard)) { const v = this.hokmStrength(this.hands[seat], s); if (v > bv) { bv = v; best = s; } }
          if (best && bv >= 5) return { type: 'hokm', suit: best };
          if (this.spoken === 3 && this.round === 2 && this.sunStrength(this.hands[seat]) >= 3.5) return { type: 'sun' };
        }
      }
      return { type: 'pass' };
    }
    if (this.phase === 'double') {
      const h = this.hands[seat];
      const defending = team(seat) !== team(this.buyer);
      if (this.dblStep === 0 && defending && this.mode === 'hokm' && h.includes(this.trump + '11') && h.includes(this.trump + '9') && h.filter((c) => suit(c) === this.trump).length >= 3) return { type: 'dbl' };
      return { type: 'nodbl' };
    }
    const legal = this.legalCards(seat);
    const low = (cs) => cs.slice().sort((a, b) => this.pts(a) - this.pts(b) || this.str(a) - this.str(b))[0];
    const hi = (cs) => cs.slice().sort((a, b) => this.str(b) - this.str(a))[0];
    if (!this.trick.length) {
      const myTeamBuys = team(seat) === team(this.buyer);
      if (this.trump && myTeamBuys) { const tj = legal.filter((c) => suit(c) === this.trump); if (tj.length && (tj.includes(this.trump + '11'))) return { type: 'play', card: this.trump + '11' }; }
      const aces = legal.filter((c) => rank(c) === 14 && suit(c) !== this.trump);
      if (aces.length) return { type: 'play', card: aces[0] };
      const nt = legal.filter((c) => suit(c) !== this.trump);
      return { type: 'play', card: low(nt.length ? nt : legal) };
    }
    const w = this.winnerOf(this.trick);
    const beats = (c) => this.winnerOf([...this.trick, { seat: -9, card: c }]) === -9;
    const lastToPlay = this.trick.length === 3;
    if (team(w) === team(seat)) {
      const wc = this.trick.find((t) => t.seat === w).card;
      const safe = lastToPlay || this.str(wc) >= (suit(wc) === this.trump ? 105 : 7);
      if (safe) { const give = legal.filter((c) => suit(c) !== this.trump).sort((a, b) => this.pts(b) - this.pts(a)); if (give.length) return { type: 'play', card: give[0] }; }
      return { type: 'play', card: low(legal) };
    }
    const win = legal.filter(beats);
    if (win.length) return { type: 'play', card: lastToPlay ? win.sort((a, b) => this.str(a) - this.str(b))[0] : hi(win) };
    return { type: 'play', card: low(legal) };
  }
}
