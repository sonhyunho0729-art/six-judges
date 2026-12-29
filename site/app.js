(function () {
  'use strict';
  const G = window.SixJudges;
  const $ = id => document.getElementById(id);
  const NS = 'http://www.w3.org/2000/svg';
  const GENRANK = 'https://www.genrank.com/ko-kr';
  const R = 62, W = Math.sqrt(3) * R;

  // 심판 표시 이름. API에 새 모델이 생기면 이름 앞 3글자를 쓴다.
  const LOOKS = [
    [/^openai\//, 'GPT', '#0b6b50'], [/^anthropic\//, '클로드', '#9a3f18'],
    [/naver-ai-overview/, 'N브리핑', '#156b2a'], [/naver-ai-mode/, 'N탭', '#4a5f00'],
    [/google-ai-overview/, 'G개요', '#7a5000'], [/^google\//, '제미나이', '#4a4a55']
  ];
  const look = id => {
    const hit = LOOKS.find(l => l[0].test(id));
    if (hit) return { short: hit[1], color: hit[2] };
    const m = category.models.find(x => x.id === id);
    return { short: (m ? m.name : id).slice(0, 3), color: '#444' };
  };

  let data, category, state, seed, mode, selected = null, busy = false, game = 0, aiRand, peak = 1;

  const full = id => { const m = category.models.find(x => x.id === id); return m.label || m.name; };
  const pct = v => Math.round(v * 100) + '%';
  const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const friend = () => $('level').value === 'friend';
  const who = pl => (friend() ? ['파랑', '빨강'] : ['나', '컴퓨터'])[pl];
  const brandUrl = card => card.slug ? GENRANK + '/e/' + encodeURIComponent(card.slug) : category.url || GENRANK;
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function svg(tag, attrs, text) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    return e;
  }
  const pos = c => ({ x: c.x * W + W / 2 + 12, y: c.y * R * 1.5 + R + 6 });
  const hex = (x, y, r) => [0, 1, 2, 3, 4, 5].map(k => {
    const a = Math.PI / 3 * k - Math.PI / 2;
    return (x + r * Math.cos(a)).toFixed(1) + ',' + (y + r * Math.sin(a)).toFixed(1);
  }).join(' ');

  async function load() {
    const slow = setTimeout(() => say('데이터를 받는 중입니다. 연결이 느리면 조금 걸립니다.'), 2500);
    try {
      for (const file of ['data/genrank.json', 'data/demo.json']) {
        try {
          const r = await fetch(file, { cache: 'no-cache' });
          if (!r.ok) continue;
          const d = await r.json();
          if (d.categories && d.categories.length) return d;
        } catch (e) { /* 다음 파일로 */ }
      }
    } finally { clearTimeout(slow); }
    throw new Error('GenRank.com 데이터를 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.');
  }

  function start(newMode, newSeed) {
    mode = newMode;
    category = data.categories.find(c => c.key === $('category').value) || data.categories[0];
    seed = mode === 'daily' ? 'daily-' + today() : newSeed || Math.random().toString(36).slice(2, 8);
    state = G.create(category, seed + '|' + category.key);
    aiRand = G.rng(seed + '|ai');
    peak = Math.max(...category.brands.flatMap(b => Object.values(b.rates))) || 1;
    selected = null; busy = false; game++;
    $('result').hidden = true;
    $('mode').textContent = (mode === 'daily' ? '오늘의 ' : '') + category.goal.label + ' 판';
    $('sourceLink').textContent = 'GenRank.com ' + category.name;
    $('sourceLink').href = data.demo ? GENRANK : category.url;
    $('week').textContent = data.demo ? '연습용 가상 데이터' : data.window.to_week + ' 측정';
    say(who(0) + '부터 둡니다. 먼저 두는 대신 1점을 안고 시작합니다.');
    render();
  }

  // 첫 판 안내: 두 수를 둘 때까지 다음에 할 일을 하나씩 알려 준다. 한 번 마치면 다시 뜨지 않는다.
  let coached = false;
  try { coached = localStorage.getItem('six-judges-coached') === '1'; } catch (e) { /* 저장소를 못 쓰면 매번 안내 */ }
  function endCoach() {
    coached = true;
    try { localStorage.setItem('six-judges-coached', '1'); } catch (e) { /* 무시 */ }
  }
  function coach() {
    const turn = 5 - state.hands[0].length;
    if (!coached && turn >= 2) endCoach();
    const off = coached || (state.turn !== 0 && !busy);
    $('coach').hidden = off;
    const pick = !off && !busy && selected === null;
    $('hand0').classList.toggle('hint', pick);
    if (off) return;
    $('coachText').textContent = busy ? '컴퓨터가 두는 중입니다.'
      : turn === 0 && pick ? '1. 아래 파란 카드에서 한 장을 누르세요.'
      : turn === 0 ? '2. 밝은 칸을 하나 누르세요. 첫 수는 어디든 괜찮습니다.'
      : pick ? '3. 빨간 칸이 상대 땅입니다. 카드를 한 장 더 누르면 어디서 이기는지 보입니다.'
      : '4. +1은 빼앗을 칸 수입니다. "내 칸 잃음"은 피하세요. 칸 사이에 앉은 AI는 더 자주 언급한 브랜드의 손을 들어 줍니다.';
  }

  const say = t => { $('status').textContent = t; };

  function nameLines(name) {
    if (name.length <= 7) return [name];
    const mid = name.length / 2;
    const spaces = [...name].flatMap((ch, i) => ch === ' ' ? [i] : []);
    const cut = spaces.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid))[0] || Math.ceil(mid);
    return [name.slice(0, cut), name.slice(cut).trim()].map(s => s.length > 7 ? s.slice(0, 6) + '…' : s);
  }

  // 여섯 심판의 언급률이 만드는 모양. 브랜드마다 생김새가 달라 카드를 모양으로 기억할 수 있다.
  function shape(card) {
    const s = svg('svg', { viewBox: '0 0 100 100', class: 'shape', 'aria-hidden': 'true' });
    s.append(svg('polygon', { points: hex(50, 50, 46), class: 'rim' }));
    const at = category.models.map((m, k) => {
      const a = 2 * Math.PI * k / category.models.length - Math.PI / 2, r = 5 + 36 * card.rates[m.id] / peak;
      return [(50 + r * Math.cos(a)).toFixed(1), (50 + r * Math.sin(a)).toFixed(1)];
    });
    s.append(svg('polygon', { points: at.map(p => p.join(',')).join(' '), class: 'body' }));
    category.models.forEach((m, k) => s.append(svg('circle', { cx: at[k][0], cy: at[k][1], r: 5, fill: look(m.id).color })));
    return s;
  }

  function render(flipped, stamps) {
    const board = $('board'), me = state.turn;
    const focused = document.activeElement && document.activeElement.getAttribute('data-cell');
    board.replaceChildren();
    G.CELLS.forEach((c, i) => {
      const p = pos(c), slot = state.board[i], open = !slot && selected !== null && !busy;
      const g = svg('g', { class: 'cell ' + (slot ? 'p' + slot.owner : open ? 'open' : 'empty') + (flipped && flipped.includes(i) ? ' flip' : ''), 'data-cell': i });
      g.append(svg('polygon', { points: hex(p.x, p.y, R - 3) }));
      if (slot) {
        g.append(svg('polygon', { points: hex(p.x, p.y, R - 9), class: 'ring' }));
        const lines = nameLines(slot.card.name);
        lines.forEach((t, k) => g.append(svg('text', { x: p.x, y: p.y - 3 + (k - (lines.length - 1) / 2) * 17 }, t)));
        g.append(svg('title', {}, slot.card.name + ' (' + who(slot.owner) + ')'));
      } else if (open) {
        const card = state.hands[me][selected];
        const calls = G.verdicts(state, i, card, me);
        const wins = calls.filter(v => v.win).length, lost = calls.some(v => v.mine < v.theirs);
        g.append(svg('text', { x: p.x, y: p.y + (lost ? 1 : 7), class: 'gain' }, wins ? '+' + wins : '·'));
        if (lost) g.append(svg('text', { x: p.x, y: p.y + 19, class: 'loss' }, '내 칸 잃음'));
        g.setAttribute('role', 'button');
        g.setAttribute('tabindex', '0');
        g.setAttribute('aria-label', (i + 1) + '번 칸에 ' + card.name + ' 놓기, ' + wins + '칸 뒤집기' + (lost ? ', 놓은 칸은 빼앗김' : ''));
        ['pointerenter', 'focus'].forEach(e => g.addEventListener(e, () => preview(i, card)));
        ['pointerleave', 'blur'].forEach(e => g.addEventListener(e, () => preview(-1)));
        g.addEventListener('click', () => human(i));
        g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); human(i); } });
      }
      board.append(g);
    });
    G.SEAMS.forEach(([a, b], s) => {
      const p = pos(G.CELLS[a]), q = pos(G.CELLS[b]), l = look(state.judges[s]);
      const x = (p.x + q.x) / 2, y = (p.y + q.y) / 2 + (p.y === q.y ? 21 : 0), w = l.short.length > 3 ? 50 : l.short.length > 2 ? 40 : 30;
      const g = svg('g', { class: 'judge' + (stamps && stamps.includes(s) ? ' stamp' : ''), 'data-seam': s });
      g.append(svg('rect', { x: x - w / 2, y: y - 9, width: w, height: 18, rx: 9, fill: l.color }));
      g.append(svg('text', { x, y: y + 4 }, l.short));
      board.append(g);
    });
    if (focused !== null && focused !== undefined) {
      const again = board.querySelector('[data-cell="' + focused + '"][tabindex]');
      if (again) again.focus();
    }

    [0, 1].forEach(pl => {
      const box = $('hand' + pl), mine = pl === me && !busy && (pl === 0 || friend());
      $('title' + pl).textContent = (pl ? '빨간' : '파란') + ' 카드' + (friend() ? '' : ' (' + who(pl) + ')');
      box.replaceChildren();
      state.hands[pl].forEach((card, i) => {
        const on = mine && selected === i, b = el('button', 'card p' + pl + (on ? ' on' : ''));
        b.type = 'button'; b.disabled = !mine;
        b.setAttribute('aria-pressed', String(on));
        b.addEventListener('click', () => { selected = on ? null : i; render(); });
        const order = category.models.slice().sort((x, y) => card.rates[y.id] - card.rates[x.id]);
        const hi = order[0].id, lo = order[order.length - 1].id, text = el('span', 'about');
        text.append(el('strong', '', card.name), el('span', '', '강함 ' + look(hi).short + ' ' + pct(card.rates[hi])),
          el('span', '', '약함 ' + look(lo).short + ' ' + pct(card.rates[lo])));
        b.append(shape(card), text);
        box.append(b);
      });
    });

    const card = selected === null ? null : state.hands[me][selected], detail = $('detail');
    detail.hidden = !card;
    detail.replaceChildren();
    if (card) {
      const a = el('a', '', card.name);
      a.href = data.demo ? GENRANK : brandUrl(card);
      detail.append(a);
      category.models.forEach(m => {
        const t = el('span', 'tag', look(m.id).short + ' ' + pct(card.rates[m.id]));
        t.style.background = look(m.id).color;
        detail.append(t);
      });
    }
    const n = G.score(state);
    [0, 1].forEach(pl => { $('n' + pl).textContent = who(pl); $('s' + pl).textContent = n[pl]; });
    coach();
  }

  // 빈칸에 올리면 어느 심판이 내 편인지 미리 보여 준다.
  function preview(cell, card) {
    const list = cell < 0 ? [] : G.verdicts(state, cell, card, state.turn);
    document.querySelectorAll('.judge').forEach(j => {
      const v = list.find(r => String(r.seam) === j.getAttribute('data-seam'));
      j.setAttribute('class', 'judge' + (v ? (v.win ? ' win' : v.mine < v.theirs ? ' lose' : '') : ''));
    });
    if (list.length) say(list.map(r => look(r.model).short + ' ' + pct(r.mine) + ' 대 ' + pct(r.theirs) + ' ' +
      (r.win ? '이김' : r.mine < r.theirs ? '짐' : '비김')).join(', '));
  }

  function apply(h, cell) {
    const before = state.log.length;
    state = G.play(state, h, cell);
    return state.log.slice(before);
  }

  function describe(flips, player) {
    if (!flips.length) return who(player) + ': 뒤집힌 칸이 없습니다.';
    const won = flips.filter(f => f.player === player).length, lost = flips.length > won;
    const head = [won ? won + '칸 차지' : '', lost ? '놓은 칸은 빼앗김' : ''].filter(Boolean).join(', ');
    const w = flips[0];
    return who(player) + ': ' + head + '. ' + look(w.model).short + ' 심판은 ' + w.card.name + ' ' + pct(w.mine) +
      ', ' + w.other.name + ' ' + pct(w.theirs);
  }

  function human(cell) {
    if (busy || selected === null) return;
    const player = state.turn, flips = apply(selected, cell), id = game;
    const over = G.isOver(state);
    selected = null; busy = !friend() && !over;
    say(describe(flips, player));
    render(flips.map(w => w.cell), flips.map(w => w.seam));
    if (over) return finish();
    if (friend()) return;
    setTimeout(() => {
      if (id !== game) return;
      const m = G.choose(state, $('level').value, aiRand), got = apply(m[0], m[1]);
      busy = false;
      say(describe(got, 1));
      render(got.map(w => w.cell), got.map(w => w.seam));
      if (G.isOver(state)) finish();
    }, 900);
  }

  function finish() {
    const n = G.score(state), goal = category.goal, pick = G.pick(state);
    $('verdict').textContent = who(n[0] > n[1] ? 0 : 1) + ' 승, ' + Math.max(...n) + ' 대 ' + Math.min(...n);
    $('choiceLabel').textContent = '오늘의 ' + goal.label;
    $('choice').textContent = pick.card.name;
    $('why').textContent = pick.flips ? '이긴 쪽에서 가장 많은 ' + pick.flips + '칸을 빼앗은 카드입니다.' : '이긴 쪽 땅을 끝까지 지킨 카드입니다.';
    $('go').textContent = goal.button;
    $('go').href = goal.base + encodeURIComponent(pick.card.name.replace(/\s*\(.*?\)/g, '') + goal.suffix);
    $('official').textContent = 'GenRank.com에서 ' + pick.card.name + ' 보기';
    $('official').href = data.demo ? GENRANK : brandUrl(pick.card);
    $('more').href = data.demo ? '#topics' : 'ai/' + category.key + '.html';

    const facts = $('facts');
    facts.replaceChildren();
    const rank = c => category.brands.find(b => b.name === c.name).rank;
    const surprise = state.log.filter(w => rank(w.card) > rank(w.other))
      .sort((x, y) => (rank(y.card) - rank(y.other)) - (rank(x.card) - rank(x.other)))[0];
    if (surprise) facts.append(el('li', '', '이 판의 이변: ' + full(surprise.model) + ' 심판 앞에서 ' + rank(surprise.card) + '위 ' + surprise.card.name + ' ' +
      pct(surprise.mine) + ', ' + rank(surprise.other) + '위 ' + surprise.other.name + ' ' + pct(surprise.theirs)));
    const count = {};
    state.log.forEach(w => { count[w.model] = (count[w.model] || 0) + 1; });
    const top = Object.keys(count).sort((x, y) => count[y] - count[x])[0];
    if (top) facts.append(el('li', '', '땅 주인을 가장 많이 바꾼 심판: ' + full(top) + ' (' + count[top] + '번)'));
    $('result').hidden = false;
    $('result').scrollIntoView({ block: 'nearest' });
  }

  async function share() {
    const icon = i => state.board[i].owner ? '🟥' : '🟦';
    const rows = [[0, 1, 2], [3, 4, 5, 6], [7, 8, 9]].map(r => r.map(icon).join('')).join('\n');
    const url = new URL(location.pathname, location.href);
    url.searchParams.set('cat', category.key);
    if (mode !== 'daily') url.searchParams.set('seed', seed);
    const text = '여섯 심판이 정한 오늘의 ' + category.goal.label + ': ' + $('choice').textContent + '\n' +
      $('verdict').textContent + '\n' + rows + '\n같은 판에 도전하기 ' + url.href;
    try {
      await navigator.clipboard.writeText(text);
      $('share').textContent = '복사했습니다';
    } catch (e) {
      window.prompt('아래 내용을 복사하세요', text);
    }
    setTimeout(() => { $('share').textContent = '결과 복사하기'; }, 2000);
  }

  async function boot() {
    $('retry').hidden = true;
    say('판을 차리는 중입니다.');
    try {
      data = await load();
    } catch (e) {
      say(e.message);
      $('retry').hidden = false;
      return;
    }
    $('demo').hidden = !data.demo;
    const age = data.demo ? 0 : (Date.now() - new Date(data.window.to_week)) / 864e5;
    $('stale').hidden = age < 15;
    data.categories.forEach(c => { const o = el('option', '', c.goal.label); o.value = c.key; $('category').append(o); });
    const q = new URLSearchParams(location.search);
    if (data.categories.some(c => c.key === q.get('cat'))) $('category').value = q.get('cat');
    $('play').hidden = false;
    if (q.get('seed')) start('free', q.get('seed').slice(0, 40)); else start('daily');
  }

  $('daily').addEventListener('click', () => start('daily'));
  ['free', 'again'].forEach(id => $(id).addEventListener('click', () => start('free')));
  ['category', 'level'].forEach(id => $(id).addEventListener('change', () => start('daily')));
  $('skip').addEventListener('click', () => { endCoach(); coach(); });
  $('share').addEventListener('click', share);
  $('retry').addEventListener('click', boot);
  $('help').addEventListener('click', () => $('rules').showModal());
  boot();
})();
