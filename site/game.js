// 여섯 심판 - 게임 규칙 (화면과 무관한 순수 로직)
(function (root) {
  'use strict';

  // 3-4-3 육각 보드. x는 가로 칸, y는 줄.
  const CELLS = [];
  [[0.5, 0, 3], [0, 1, 4], [0.5, 2, 3]].forEach(([x0, y, n]) => {
    for (let i = 0; i < n; i++) CELLS.push({ x: x0 + i, y });
  });

  // 맞닿은 칸 쌍(이음새). 이음새마다 AI 심판이 한 명씩 앉는다.
  const SEAMS = [];
  CELLS.forEach((a, i) => CELLS.forEach((b, j) => {
    if (j <= i) return;
    const dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y);
    if ((dy === 0 && dx === 1) || (dy === 1 && dx === 0.5)) SEAMS.push([i, j]);
  }));

  const NEIGHBORS = CELLS.map((_, i) => SEAMS.flatMap(([a, b], s) =>
    a === i ? [{ cell: b, seam: s }] : b === i ? [{ cell: a, seam: s }] : []));

  function hash(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return h >>> 0;
  }

  function rng(seedText) {
    let a = hash(seedText);
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(list, rand) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  const average = c => {
    const v = Object.values(c.rates);
    return v.reduce((s, x) => s + x, 0) / v.length;
  };

  function create(category, seed) {
    const rand = rng(seed);
    const models = category.models.map(m => m.id);
    // AI끼리 의견이 많이 갈린 브랜드 14개를 후보로 삼아 10장을 뽑는다. 심판 고르기가 승부가 되도록.
    const spread = c => { const v = Object.values(c.rates); return Math.max(...v) - Math.min(...v); };
    const split = category.brands.slice().sort((a, b) => spread(b) - spread(a)).slice(0, 14);
    // 평균 언급률 순으로 두 장씩 짝지어 나눈다: 양쪽 손패의 힘이 비슷해진다.
    const pool = shuffle(split, rand).slice(0, 10).sort((a, b) => average(b) - average(a));
    const hands = [[], []];
    for (let i = 0; i < 10; i += 2) {
      const flip = rand() < 0.5 ? 0 : 1;
      hands[flip].push(pool[i]);
      hands[1 - flip].push(pool[i + 1]);
    }
    let judges = [];
    while (judges.length < SEAMS.length) judges = judges.concat(shuffle(models, rand));
    judges = shuffle(judges.slice(0, SEAMS.length), rand);
    return { board: CELLS.map(() => null), hands, judges, turn: 0, log: [] };
  }

  // 카드를 놓았을 때 이음새별 판정
  function verdicts(state, cell, card, player) {
    return NEIGHBORS[cell].flatMap(n => {
      const other = state.board[n.cell];
      if (!other || other.owner === player) return [];
      const model = state.judges[n.seam];
      const mine = card.rates[model], theirs = other.card.rates[model];
      return [{ cell: n.cell, seam: n.seam, model, mine, theirs, card, other: other.card, win: mine > theirs }];
    });
  }

  function play(state, handIndex, cell) {
    const player = state.turn;
    const card = state.hands[player][handIndex];
    if (!card || state.board[cell]) throw new Error('illegal move');
    const results = verdicts(state, cell, card, player);
    const board = state.board.slice();
    board[cell] = { card, owner: player };
    results.forEach(r => { if (r.win) board[r.cell] = { card: board[r.cell].card, owner: player }; });
    // 판정은 양쪽 모두에게 적용된다: 한 심판에게라도 지면 방금 놓은 칸은 상대 것이 된다.
    const lost = results.find(r => r.mine < r.theirs);
    if (lost) board[cell] = { card, owner: 1 - player };
    const flips = results.filter(r => r.win).map(r => Object.assign({ player }, r));
    if (lost) flips.push({ player: 1 - player, cell, seam: lost.seam, model: lost.model,
      mine: lost.theirs, theirs: lost.mine, card: lost.other, other: card, win: true });
    const hands = state.hands.slice();
    hands[player] = hands[player].filter((_, i) => i !== handIndex);
    return {
      board, hands, judges: state.judges, turn: 1 - player,
      log: state.log.concat(flips)
    };
  }

  // 마지막에 두는 후공이 유리해서 선공은 1점을 안고 시작한다. 합이 11점이라 무승부가 없다.
  const score = s => s.board.reduce((n, c) => { if (c) n[c.owner]++; return n; }, [1, 0]);
  const isOver = s => s.board.every(Boolean);

  // 오늘의 선택: 이긴 쪽 땅에 남은 카드 중 칸을 가장 많이 빼앗은 것
  function pick(state) {
    const n = score(state), winner = n[0] > n[1] ? 0 : 1;
    const flips = card => state.log.filter(w => w.player === winner && w.card === card).length;
    return state.board.filter(c => c.owner === winner).map(c => ({ card: c.card, flips: flips(c.card) }))
      .sort((a, b) => b.flips - a.flips)[0];
  }

  function moves(state) {
    const out = [];
    state.hands[state.turn].forEach((_, h) => state.board.forEach((c, i) => { if (!c) out.push([h, i]); }));
    return out;
  }

  const margin = (s, me) => { const n = score(s); return n[me] - n[1 - me]; };

  function search(state, me, alpha, beta) {
    if (isOver(state)) return margin(state, me);
    const mine = state.turn === me;
    for (const [h, c] of moves(state)) {
      const v = search(play(state, h, c), me, alpha, beta);
      if (mine) alpha = Math.max(alpha, v); else beta = Math.min(beta, v);
      if (alpha >= beta) break;
    }
    return mine ? alpha : beta;
  }

  // easy: 가끔 아무 데나 둔다. hard: 상대 응수를 보고, 막판 5칸은 끝까지 읽는다.
  function choose(state, level, rand) {
    const me = state.turn, all = moves(state);
    if (level === 'easy' && rand() < 0.5) return all[Math.floor(rand() * all.length)];
    const empty = state.board.filter(c => !c).length;
    let best = -Infinity, picks = [];
    for (const m of all) {
      const next = play(state, m[0], m[1]);
      let v;
      if (level === 'easy' || isOver(next)) v = margin(next, me);
      else if (empty <= 5) v = search(next, me, -99, 99);
      else v = Math.min(...moves(next).map(r => margin(play(next, r[0], r[1]), me)));
      if (v > best) { best = v; picks = [m]; } else if (v === best) picks.push(m);
    }
    return picks[Math.floor(rand() * picks.length)];
  }

  root.SixJudges = { CELLS, SEAMS, NEIGHBORS, hash, rng, create, verdicts, play, score, isOver, pick, moves, choose };
})(window);
