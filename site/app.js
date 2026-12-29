(function () {
  'use strict';
  const G = window.SixJudges;
  const $ = id => document.getElementById(id);
  const NS = 'http://www.w3.org/2000/svg';
  const R = 62, W = Math.sqrt(3) * R;

  // 심판 표시 이름. API에 새 모델이 생기면 이름 앞 3글자를 쓴다.
  const LOOKS = [
    [/^openai\//, 'GPT', '#0b7a5c'], [/^anthropic\//, '클로드', '#a8481f'],
    [/naver-ai-overview/, 'N브리핑', '#157a2c'], [/naver-ai-mode/, 'N탭', '#4d6b00'],
    [/google-ai-overview/, 'G개요', '#8a5a00'], [/^google\//, '제미나이', '#5b3fd1']
  ];
  const look = id => {
    const hit = LOOKS.find(l => l[0].test(id));
    if (hit) return { short: hit[1], color: hit[2] };
    const m = category.models.find(x => x.id === id);
    return { short: (m ? m.name : id).slice(0, 3), color: '#444' };
  };

  let data, category, state, seed, mode, selected = null, busy = false, game = 0, aiRand;

  const GENRANK = 'https://www.genrank.com/ko-kr';
  const full = id => { const m = category.models.find(x => x.id === id); return m.label || m.name; };
  const pct = v => Math.round(v * 100) + '%';
  const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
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

  async function load() {
    for (const file of ['data/genrank.json', 'data/demo.json']) {
      try {
        const r = await fetch(file, { cache: 'no-cache' });
        if (r.ok) return await r.json();
      } catch (e) { /* 다음 파일로 */ }
    }
    throw new Error('데이터를 불러오지 못했습니다.');
  }

  function start(newMode, key, newSeed) {
    mode = newMode;
    if (mode === 'daily') {
      seed = 'daily-' + today();
      category = data.categories[G.hash(seed) % data.categories.length];
    } else {
      seed = newSeed || Math.random().toString(36).slice(2, 8);
      category = data.categories.find(c => c.key === key) || data.categories[0];
    }
    $('category').value = category.key;
    state = G.create(category, seed + '|' + category.key);
    aiRand = G.rng(seed + '|ai');
    selected = null; busy = false; game++;
    $('result').hidden = true;
    $('mode').textContent = (mode === 'daily' ? '오늘의 판 · ' : '자유 대국 · ') + category.name;
    say('카드를 고른 뒤 빈칸을 누르세요. 먼저 두는 대신 1점을 안고 시작합니다.');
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
    $('coach').hidden = coached;
    const pick = !coached && !busy && selected === null;
    $('hand0').classList.toggle('hint', pick);
    if (coached) return;
    $('coachText').textContent = busy ? '상대가 두는 중입니다.'
      : turn === 0 && pick ? '1. 아래 "내 카드"에서 한 장을 누르세요. %는 각 AI가 그 브랜드를 언급한 비율입니다.'
      : turn === 0 ? '2. 흰 칸을 하나 누르세요. 첫 수는 어디든 괜찮습니다.'
      : pick ? '3. 주황색이 상대 칸입니다. 카드를 한 장 더 누르면 어디서 이기는지 보입니다.'
      : '4. +1은 빼앗을 칸 수입니다. "내 칸 잃음"은 피하세요. 칸 사이에 앉은 AI가 두 브랜드를 비교합니다.';
  }

  const say = t => { $('status').textContent = t; };

  function nameLines(name) {
    if (name.length <= 7) return [name];
    const mid = name.length / 2;
    const spaces = [...name].flatMap((ch, i) => ch === ' ' ? [i] : []);
    const cut = spaces.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid))[0] || Math.ceil(mid);
    return [name.slice(0, cut), name.slice(cut).trim()].map(s => s.length > 7 ? s.slice(0, 6) + '…' : s);
  }

  function render(flipped, stamps) {
    const board = $('board');
    const focused = document.activeElement && document.activeElement.getAttribute('data-cell');
    board.replaceChildren();
    G.CELLS.forEach((c, i) => {
      const p = pos(c), slot = state.board[i], open = !slot && selected !== null && !busy;
      const g = svg('g', { class: 'cell ' + (slot ? 'p' + slot.owner : open ? 'open' : 'empty') + (flipped && flipped.includes(i) ? ' flip' : ''), 'data-cell': i });
      const pts = [0, 1, 2, 3, 4, 5].map(k => {
        const a = Math.PI / 3 * k - Math.PI / 2;
        return (p.x + (R - 3) * Math.cos(a)).toFixed(1) + ',' + (p.y + (R - 3) * Math.sin(a)).toFixed(1);
      }).join(' ');
      g.append(svg('polygon', { points: pts }));
      if (slot) {
        const lines = nameLines(slot.card.name);
        lines.forEach((t, k) => g.append(svg('text', { x: p.x, y: p.y - 3 + (k - (lines.length - 1) / 2) * 17 }, t)));
        g.append(svg('title', {}, slot.card.name + ' (' + (slot.owner ? '상대' : '나') + ')'));
      } else if (open) {
        const card = state.hands[0][selected];
        const calls = G.verdicts(state, i, card, 0);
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
      const x = (p.x + q.x) / 2, y = (p.y + q.y) / 2 + (p.y === q.y ? 21 : 0), w = l.short.length > 3 ? 48 : l.short.length > 2 ? 38 : 30;
      const g = svg('g', { class: 'judge' + (stamps && stamps.includes(s) ? ' stamp' : ''), 'data-seam': s });
      g.append(svg('rect', { x: x - w / 2, y: y - 9, width: w, height: 18, rx: 9, fill: l.color }));
      g.append(svg('text', { x, y: y + 3.5 }, l.short));
      board.append(g);
    });
    if (focused !== null && focused !== undefined) {
      const again = board.querySelector('[data-cell="' + focused + '"][tabindex]');
      if (again) again.focus();
    }

    [1, 0].forEach(pl => {
      const box = $('hand' + pl);
      box.replaceChildren();
      state.hands[pl].forEach((card, i) => {
        const b = el(pl === 0 ? 'button' : 'div', 'card p' + pl + (pl === 0 && selected === i ? ' on' : ''));
        if (pl === 0) {
          b.type = 'button'; b.disabled = busy;
          b.setAttribute('aria-pressed', String(selected === i));
          b.addEventListener('click', () => { selected = selected === i ? null : i; render(); });
        }
        b.append(el('strong', '', card.name));
        category.models.forEach(m => {
          const l = look(m.id), row = el('span', 'row'), bar = el('i');
          bar.style.width = pct(card.rates[m.id]); bar.style.background = l.color;
          const track = el('span', 'track'); track.append(bar);
          row.append(el('span', 'ai', l.short), track, el('span', 'num', pct(card.rates[m.id])));
          b.append(row);
        });
        box.append(b);
      });
    });
    const n = G.score(state);
    $('s0').textContent = n[0]; $('s1').textContent = n[1];
    coach();
  }

  // 빈칸에 올리면 어느 심판이 내 편인지 미리 보여 준다.
  function preview(cell, card) {
    const list = cell < 0 ? [] : G.verdicts(state, cell, card, 0);
    document.querySelectorAll('.judge').forEach(j => {
      const v = list.find(r => String(r.seam) === j.getAttribute('data-seam'));
      j.setAttribute('class', 'judge' + (v ? (v.win ? ' win' : v.mine < v.theirs ? ' lose' : '') : ''));
    });
    if (list.length) say(list.map(r => {
      const d = Math.round((r.mine - r.theirs) * 100);
      return look(r.model).short + ' ' + (d > 0 ? '+' : '') + d + '%p ' + (r.win ? '이김' : r.mine < r.theirs ? '짐' : '비김');
    }).join(' · '));
  }

  function apply(h, cell) {
    const before = state.log.length;
    state = G.play(state, h, cell);
    return state.log.slice(before);
  }

  function describe(flips, player) {
    const who = player ? '상대' : '나';
    if (!flips.length) return who + ': 뒤집힌 칸이 없습니다.';
    const won = flips.filter(f => f.player === player).length, lost = flips.length > won;
    const head = [won ? won + '칸 차지' : '', lost ? '놓은 칸은 빼앗김' : ''].filter(Boolean).join(', ');
    const w = flips[0];
    return who + ': ' + head + '. ' + look(w.model).short + ' 심판은 ' + w.card.name + ' ' + pct(w.mine) +
      ' > ' + w.other.name + ' ' + pct(w.theirs);
  }

  function human(cell) {
    if (busy || selected === null || state.turn !== 0) return;
    const wins = apply(selected, cell), id = game;
    selected = null; busy = true;
    say(describe(wins, 0));
    render(wins.map(w => w.cell), wins.map(w => w.seam));
    setTimeout(() => {
      if (id !== game) return;
      const m = G.choose(state, $('level').value, aiRand);
      const got = apply(m[0], m[1]);
      busy = false;
      say(describe(got, 1));
      render(got.map(w => w.cell), got.map(w => w.seam));
      if (G.isOver(state)) finish();
    }, 900);
  }

  function finish() {
    const [a, b] = G.score(state);
    $('verdict').textContent = a > b ? '승리' : a < b ? '패배' : '무승부';
    $('final').textContent = a + ' : ' + b;
    const facts = $('facts');
    facts.replaceChildren();

    const far = category.far;
    $('advice').textContent = far ? category.name + ' 추천을 ' + full(far.a) + '에게만 물었다면 ' + full(far.b) +
      '에게도 물어보세요. 두 AI의 답이 가장 달랐습니다. (브랜드별 언급률 평균 ' + (far.gap * 100).toFixed(1) + '%p 차이)' : '';
    $('more').href = data.demo ? '#topics' : 'ai/' + category.key + '.html';
    $('official').href = data.demo ? GENRANK : category.url || GENRANK;

    const count = {};
    state.log.forEach(w => { count[w.model] = (count[w.model] || 0) + 1; });
    const top = Object.keys(count).sort((x, y) => count[y] - count[x])[0];
    if (top) facts.append(el('li', '', '이번 판을 가장 많이 뒤집은 심판은 ' + look(top).short + '입니다. (' + count[top] + '회)'));

    const spread = state.board.map(s => {
      const v = category.models.map(m => ({ id: m.id, r: s.card.rates[m.id] })).sort((x, y) => y.r - x.r);
      return { card: s.card, hi: v[0], lo: v[v.length - 1] };
    }).sort((x, y) => (y.hi.r - y.lo.r) - (x.hi.r - x.lo.r))[0];
    const item = el('li', '', 'AI 의견이 가장 갈린 카드: '), brand = el(spread.card.slug ? 'a' : 'span', '', spread.card.name);
    if (spread.card.slug) brand.href = GENRANK + '/e/' + encodeURIComponent(spread.card.slug);
    item.append(brand, ' (' + full(spread.hi.id) + ' ' + pct(spread.hi.r) + ', ' + full(spread.lo.id) + ' ' + pct(spread.lo.r) + ')');
    facts.append(item);

    const close = state.log.slice().sort((x, y) => (x.mine - x.theirs) - (y.mine - y.theirs))[0];
    if (close) facts.append(el('li', '', '가장 아슬아슬한 판정: ' + look(close.model).short + ' 심판, ' + close.card.name + ' ' + pct(close.mine) +
      ' 대 ' + close.other.name + ' ' + pct(close.theirs)));
    $('result').hidden = false;
    $('result').scrollIntoView({ block: 'nearest' });
  }

  async function share() {
    const icon = i => state.board[i].owner ? '🟧' : '🟦';
    const rows = [[0, 1, 2], [3, 4, 5, 6], [7, 8, 9]].map(r => r.map(icon).join('')).join('\n');
    const url = new URL(location.pathname, location.href);
    if (mode !== 'daily') { url.searchParams.set('cat', category.key); url.searchParams.set('seed', seed); }
    const text = '여섯 심판 · ' + category.name + (mode === 'daily' ? ' · ' + today() : '') + '\n' +
      G.score(state).join(' : ') + '\n' + rows + '\n' + $('advice').textContent + '\n' + url.href;
    try {
      await navigator.clipboard.writeText(text);
      $('share').textContent = '복사했습니다';
    } catch (e) {
      window.prompt('아래 내용을 복사하세요', text);
    }
    setTimeout(() => { $('share').textContent = '결과 복사하기'; }, 2000);
  }

  load().then(d => {
    data = d;
    $('demo').hidden = !d.demo;
    $('source').textContent = d.demo ? '연습용 가상 데이터'
      : '한국어 지수, ' + d.window.from_week + ' ~ ' + d.window.to_week;
    d.categories.forEach(c => { const o = el('option', '', c.name); o.value = c.key; $('category').append(o); });
    $('daily').addEventListener('click', () => start('daily'));
    $('free').addEventListener('click', () => start('free', $('category').value));
    $('again').addEventListener('click', () => start('free', $('category').value));
    $('category').addEventListener('change', () => start('free', $('category').value));
    $('skip').addEventListener('click', () => { endCoach(); coach(); });
    $('share').addEventListener('click', share);
    $('help').addEventListener('click', () => $('rules').showModal());
    const q = new URLSearchParams(location.search);
    if (d.categories.some(c => c.key === q.get('cat'))) start('free', q.get('cat'), (q.get('seed') || '').slice(0, 40));
    else start('daily');
  }).catch(e => say(e.message));
})();
