import {Chess} from './lib/chess.js';

/* ================= utils ================= */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { toast('Не удалось сохранить данные'); } }
};
let toastT;
function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => el.hidden = true, 2600); }

const S = {
  game: LS.get('cs_game', null),
  archive: LS.get('cs_archive', []),
  tour: LS.get('cs_tour', {players: [], pairs: []}),
  tab: 'game', sel: null, flipped: false, review: null, back: 'archive'
};
if (S.game && S.game.clock && S.game.clock.running) { S.game.clock.running = false; }
const saveGame = () => LS.set('cs_game', S.game);
const saveArchive = () => LS.set('cs_archive', S.archive);
const saveTour = () => LS.set('cs_tour', S.tour);

/* ================= board helpers ================= */
const fenOf = g => g.moves.length ? g.moves[g.moves.length - 1].fen : g.startFen;
const turnOf = fen => fen.split(' ')[1];
const isW = p => p === p.toUpperCase();
const idx = sq => (8 - +sq[1]) * 8 + sq.charCodeAt(0) - 97;
const sqName = i => String.fromCharCode(97 + i % 8) + (8 - Math.floor(i / 8));
function parse(fen) {
  const b = [];
  for (const ch of fen.split(' ')[0]) {
    if (ch === '/') continue;
    if (/\d/.test(ch)) for (let i = 0; i < +ch; i++) b.push(null); else b.push(ch);
  }
  return b;
}
function placement(b) {
  let s = '';
  for (let r = 0; r < 8; r++) {
    let e = 0;
    for (let f = 0; f < 8; f++) {
      const p = b[r * 8 + f];
      if (!p) e++; else { if (e) { s += e; e = 0; } s += p; }
    }
    if (e) s += e;
    if (r < 7) s += '/';
  }
  return s;
}
const PV = {p: 1, n: 3, b: 3, r: 5, q: 9, k: 0};

function applyFree(fen, from, to, promo) {
  const [, turn, cast, , hm, fm] = fen.split(' ');
  const b = parse(fen);
  const piece = b[idx(from)], cap = b[idx(to)];
  b[idx(to)] = promo ? (isW(piece) ? promo.toUpperCase() : promo.toLowerCase()) : piece;
  b[idx(from)] = null;
  let c = cast === '-' ? '' : cast;
  const kill = {e1: 'KQ', a1: 'Q', h1: 'K', e8: 'kq', a8: 'q', h8: 'k'};
  for (const s of [from, to]) if (kill[s]) for (const ch of kill[s]) c = c.replace(ch, '');
  const nt = isW(piece) ? 'b' : 'w';
  const nhm = (piece.toLowerCase() === 'p' || cap) ? 0 : (+hm || 0) + 1;
  const nfm = nt === 'w' ? (+fm || 1) + 1 : (+fm || 1);
  return `${placement(b)} ${nt} ${c || '-'} - ${nhm} ${nfm}`;
}
function chessOf(fen) { try { return new Chess(fen); } catch { return null; } }
function kingSq(fen, color) {
  const b = parse(fen), k = color === 'w' ? 'K' : 'k';
  const i = b.indexOf(k);
  return i < 0 ? null : sqName(i);
}

function renderBoard(el, o) {
  const b = parse(o.fen);
  let h = '';
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    const rr = o.flipped ? 7 - r : r, ff = o.flipped ? 7 - f : f;
    const i = rr * 8 + ff, sq = sqName(i), p = b[i];
    let c = 'sq ' + ((rr + ff) % 2 === 0 ? 'l' : 'd');
    if (o.last && (o.last[0] === sq || o.last[1] === sq)) c += ' last';
    if (o.sel === sq) c += ' sel';
    if (o.check === sq) c += ' chk';
    h += `<div class="${c}" data-sq="${sq}">`
      + (f === 0 ? `<i class="rk">${8 - rr}</i>` : '') + (r === 7 ? `<i class="fl">${String.fromCharCode(97 + ff)}</i>` : '')
      + (o.targets && o.targets.has(sq) ? `<b class="${p ? 'cap' : 'dot'}"></b>` : '')
      + (p ? `<img draggable="false" alt="" src="pieces/${isW(p) ? 'w' : 'b'}${p.toUpperCase()}.svg">` : '') + '</div>';
  }
  el.innerHTML = h;
}
function drawArrow(svg, from, to, flipped, color = '#81b64c') {
  const pt = sq => { let x = sq.charCodeAt(0) - 97, y = 8 - +sq[1]; if (flipped) { x = 7 - x; y = 7 - y; } return [x + .5, y + .5]; };
  const [x1, y1] = pt(from), [x2, y2] = pt(to);
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
  const hx = x2 - ux * .32, hy = y2 - uy * .32;
  svg.innerHTML = `<g opacity=".85" fill="${color}" stroke="none"><line x1="${x1}" y1="${y1}" x2="${hx}" y2="${hy}" stroke="${color}" stroke-width=".17" stroke-linecap="round"/>`
    + `<polygon points="${x2},${y2} ${hx - uy * .26},${hy + ux * .26} ${hx + uy * .26},${hy - ux * .26}"/></g>`;
}

/* ================= modal ================= */
function openModal(html, buttons = [], onMount) {
  const m = $('#modal');
  m.innerHTML = `<div class="sheet">${html}<div class="btns"></div></div>`;
  const box = $('.btns', m);
  buttons.forEach(b => {
    const bt = document.createElement('button');
    bt.className = 'btn ' + (b.cls || '');
    bt.textContent = b.label;
    bt.onclick = async () => { const r = b.fn ? await b.fn() : undefined; if (r !== false) closeModal(); };
    box.appendChild(bt);
  });
  if (!buttons.length) box.remove();
  m.hidden = false;
  m.onclick = e => { if (e.target === m) closeModal(); };
  onMount && onMount(m);
}
function closeModal() { const m = $('#modal'); m.hidden = true; m.innerHTML = ''; if (m._res) { const r = m._res; m._res = null; r(null); } }
function choose(title, options) {
  return new Promise(res => {
    const m = $('#modal');
    openModal(`<h3>${esc(title)}</h3><div class="list">${options.map((o, i) => `<button data-i="${i}">${esc(o.label)}</button>`).join('')}</div>`,
      [{label: 'Отмена'}], mm => {
        m._res = res;
        mm.querySelectorAll('.list button').forEach(bt => bt.onclick = () => { m._res = null; closeModal(); res(options[+bt.dataset.i].value); });
      });
  });
}
function askPromo(white) {
  return new Promise(res => {
    const m = $('#modal');
    openModal(`<h3>Превращение пешки</h3><div class="promo">${['q', 'r', 'b', 'n'].map(p => `<button data-p="${p}"><img src="pieces/${white ? 'w' : 'b'}${p.toUpperCase()}.svg"></button>`).join('')}</div>`,
      [{label: 'Отмена'}], mm => {
        m._res = res;
        mm.querySelectorAll('.promo button').forEach(bt => bt.onclick = () => { m._res = null; closeModal(); res(bt.dataset.p); });
      });
  });
}
const confirmBox = (title, text, yes = 'Да') => new Promise(res => {
  const m = $('#modal');
  openModal(`<h3>${esc(title)}</h3><p>${esc(text)}</p>`, [{label: 'Отмена'}, {label: yes, cls: 'pri', fn: () => { m._res = null; res(true); }}], () => { m._res = res; });
});

/* ================= game logic ================= */
const clockMs = (g, c) => {
  const ck = g.clock;
  if (!ck || !ck.on) return 0;
  let v = ck[c];
  if (ck.running && !g.result && turnOf(fenOf(g)) === c) v -= Date.now() - ck.last;
  return Math.max(0, v);
};
function fmtClock(ms) {
  const s = Math.ceil(ms / 1000);
  if (ms < 10000 && ms > 0) return '0:0' + (ms / 1000).toFixed(1);
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
function newGame(opts) {
  const g = {
    id: uid(), created: Date.now(), white: opts.white || 'Белые', black: opts.black || 'Чёрные',
    startFen: opts.fen || START, moves: [], result: null, reason: '', pairId: opts.pairId || null,
    clock: opts.base ? {on: true, base: opts.base, inc: opts.inc || 0, w: opts.base, b: opts.base, running: false, last: 0} : {on: false}
  };
  S.game = g; S.sel = null; S.flipped = false;
  saveGame(); go('game');
}
async function onSquare(sq) {
  const g = S.game;
  if (!g || g.result) return;
  const fen = fenOf(g), b = parse(fen), p = b[idx(sq)];
  if (S.sel) {
    if (sq === S.sel) { S.sel = null; return renderGame(); }
    const sp = b[idx(S.sel)];
    if (p && isW(p) === isW(sp)) { S.sel = sq; return renderGame(); }
    const from = S.sel;
    S.sel = null;
    if (!allowed(fen, from, sq)) return renderGame();
    let promo;
    if (sp.toLowerCase() === 'p' && ((isW(sp) && sq[1] === '8') || (!isW(sp) && sq[1] === '1'))) {
      promo = await askPromo(isW(sp));
      if (!promo) return renderGame();
    }
    makeMove(from, sq, promo);
  } else if (p) { S.sel = sq; renderGame(); }
}
const isStrict = g => g.strict !== false;
function allowed(fen, from, to) {
  const g = S.game;
  if (!isStrict(g)) return true;
  const c = chessOf(fen);
  if (!c) return true; // позиция недопустима для проверки
  let ok = false;
  try { ok = c.moves({square: from, verbose: true}).some(m => m.to === to); } catch { ok = false; }
  if (!ok) {
    const p = parse(fen)[idx(from)], mine = (turnOf(fen) === 'w') === isW(p);
    toast(!mine ? '⛔ Сейчас ходят ' + (turnOf(fen) === 'w' ? 'белые' : 'чёрные') : c.isCheck() ? '⛔ Король под шахом: этот ход его не спасает' : '⛔ Так ходить нельзя');
  }
  return ok;
}
function makeMove(from, to, promo) {
  const g = S.game, fenB = fenOf(g), b = parse(fenB), piece = b[idx(from)], cap = !!b[idx(to)];
  let legal = false, san, fen;
  const c = chessOf(fenB);
  if (c) {
    try { const mv = c.move({from, to, promotion: promo}); san = mv.san; fen = c.fen(); legal = true; } catch { /* free move */ }
  }
  if (!legal) {
    fen = applyFree(fenB, from, to, promo);
    san = (piece.toUpperCase() === 'P' ? '' : piece.toUpperCase()) + from + (cap ? 'x' : '-') + to + (promo ? '=' + promo.toUpperCase() : '');
    toast('⚠️ Нелегальный ход — записан, его можно отменить');
  }
  const ck = g.clock, mover = turnOf(fenB);
  if (ck && ck.on) {
    if (ck.running) { ck[mover] = Math.max(0, ck[mover] - (Date.now() - ck.last)) + ck.inc; ck.last = Date.now(); }
    else if (!g.moves.some(m => !m.edit)) { ck.running = true; ck.last = Date.now(); ck[mover] += ck.inc; }
  }
  g.moves.push({from, to, promo: promo || null, san, fen, legal, piece, cap, t: ck && ck.on ? [ck.w, ck.b] : null});
  afterMove();
}
function undoMove() {
  const g = S.game;
  if (!g || !g.moves.length) return;
  if (g.result) { g.result = null; g.reason = ''; archiveRemove(g.id); unlinkPair(g); }
  g.moves.pop(); g.analysis = null; S.sel = null; S.claim = null;
  const ck = g.clock;
  if (ck && ck.on) {
    const last = [...g.moves].reverse().find(m => m.t);
    ck.w = last ? last.t[0] : ck.base; ck.b = last ? last.t[1] : ck.base; ck.last = Date.now();
    if (!g.moves.length) ck.running = false;
  }
  saveGame(); renderGame();
}
function afterMove() {
  const g = S.game, fen = fenOf(g), c = chessOf(fen);
  S.claim = null;
  if (c) {
    const loser = c.turn();
    if (c.isCheckmate()) return endGame(loser === 'w' ? '0-1' : '1-0', 'Мат');
    if (c.isStalemate()) return endGame('1/2-1/2', 'Пат');
    if (c.isInsufficientMaterial()) return endGame('1/2-1/2', 'Недостаточно материала');
    const key = f => f.split(' ').slice(0, 4).join(' ');
    const k = key(fen), cnt = g.moves.filter(m => key(m.fen) === k).length + (key(g.startFen) === k ? 1 : 0);
    if (cnt >= 3) S.claim = 'Трёхкратное повторение позиции';
    else if (+fen.split(' ')[4] >= 100) S.claim = 'Правило 50 ходов';
  }
  saveGame(); renderGame();
}
function endGame(result, reason) {
  const g = S.game;
  g.result = result; g.reason = reason; g.ended = Date.now(); S.sel = null; S.claim = null;
  if (g.clock && g.clock.on) { g.clock.w = clockMs({...g, result: null}, 'w'); g.clock.b = clockMs({...g, result: null}, 'b'); g.clock.running = false; }
  saveGame();
  archivePut(g);
  linkPair(g);
  renderGame();
  const txt = resultText(g);
  openModal(`<h3>${esc(txt)}</h3><p>${esc(g.white)} — ${esc(g.black)}<br>Ходов: ${Math.ceil(g.moves.filter(m => !m.edit).length / 2)}</p>`,
    [{label: 'Закрыть'}, {label: 'Разобрать партию', cls: 'pri', fn: () => { openReview(g.id, 'game'); }}]);
}
function resultText(g) {
  if (!g.result) return '';
  const w = g.result === '1-0' ? `Победили белые (${g.white})` : g.result === '0-1' ? `Победили чёрные (${g.black})` : 'Ничья';
  return `${g.result} · ${g.reason} · ${w}`;
}
function archivePut(g) {
  const i = S.archive.findIndex(x => x.id === g.id);
  const copy = JSON.parse(JSON.stringify(g));
  if (i >= 0) S.archive[i] = copy; else S.archive.unshift(copy);
  saveArchive();
}
function archiveRemove(id) { S.archive = S.archive.filter(x => x.id !== id); saveArchive(); }
function linkPair(g) {
  const p = S.tour.pairs.find(x => x.id === g.pairId);
  if (p) { p.result = g.result; p.gameId = g.id; saveTour(); }
}
function unlinkPair(g) {
  const p = S.tour.pairs.find(x => x.id === g.pairId);
  if (p && p.gameId === g.id) { p.result = null; p.gameId = null; saveTour(); }
}
function pgn(g) {
  const d = new Date(g.created);
  const hd = [['Event', 'Турнир'], ['Date', `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`],
    ['White', g.white], ['Black', g.black], ['Result', g.result || '*']];
  if (g.startFen !== START) hd.push(['SetUp', '1'], ['FEN', g.startFen]);
  let txt = '', fenB = g.startFen, need = true;
  for (const m of g.moves) {
    if (m.edit) { need = true; fenB = m.fen; continue; }
    const [, t, , , , n] = fenB.split(' ');
    if (t === 'w') txt += `${n}. `; else if (need) txt += `${n}... `;
    txt += m.san + (m.legal ? '' : ' {нелегальный}') + ' ';
    need = false; fenB = m.fen;
  }
  return hd.map(([k, v]) => `[${k} "${v}"]`).join('\n') + '\n\n' + txt + (g.result || '*');
}
async function copyText(t, ok) {
  try { await navigator.clipboard.writeText(t); toast(ok); } catch { openModal(`<h3>Скопируйте вручную</h3><textarea rows="8" readonly>${esc(t)}</textarea>`, [{label: 'Закрыть'}]); }
}

/* ================= clocks ================= */
setInterval(() => {
  const g = S.game;
  if (!g || !g.clock || !g.clock.on || g.result) return;
  const act = turnOf(fenOf(g));
  for (const c of ['w', 'b']) {
    const el = $('#clk-' + c);
    if (el) { el.textContent = fmtClock(clockMs(g, c)); el.parentElement.classList.toggle('low', clockMs(g, c) < 20000 && g.clock.running); }
  }
  if (g.clock.running && clockMs(g, act) <= 0) {
    const opp = act === 'w' ? 'b' : 'w', c = chessOf(fenOf(g));
    g.clock[act] = 0; g.clock.running = false;
    // недостаточно материала у соперника → ничья; проверка упрощённая
    const ob = parse(fenOf(g)).filter(p => p && (opp === 'w' ? isW(p) : !isW(p)) && p.toLowerCase() !== 'k');
    const noMat = ob.length === 0 || (ob.length === 1 && 'nb'.includes(ob[0].toLowerCase()));
    if (noMat) endGame('1/2-1/2', 'Время вышло, у соперника недостаточно материала');
    else endGame(act === 'w' ? '0-1' : '1-0', 'Время вышло');
  }
}, 100);
function toggleClock() {
  const g = S.game;
  if (!g || !g.clock.on || g.result) return;
  const ck = g.clock;
  if (ck.running) { const act = turnOf(fenOf(g)); ck[act] = clockMs(g, act); ck.running = false; }
  else { ck.running = true; ck.last = Date.now(); }
  saveGame(); renderGame();
}

/* ================= game screen ================= */
function plHtml(c) {
  const g = S.game, act = !g.result && turnOf(fenOf(g)) === c;
  return `<div class="pl ${act ? 'act' : ''}"><span class="dot ${c}"></span><span class="nm">${esc(c === 'w' ? g.white : g.black)}</span>${g.clock.on ? `<span class="clk" id="clk-${c}">${fmtClock(clockMs(g, c))}</span>` : ''}</div>`;
}
function renderGame() {
  const el = $('#s-game'), g = S.game;
  if (!g) {
    el.innerHTML = `<div class="empty"><div style="font-size:64px">♟</div><h1>Шахматный судья</h1><p>Песочница для турнира: двигай фигуры за игроков, в конце получи разбор партии.</p><button class="btn pri big" data-act="new">Новая партия</button></div>`;
    return;
  }
  const top = S.flipped ? 'w' : 'b', bot = S.flipped ? 'b' : 'w';
  el.innerHTML = `${plHtml(top)}<div id="bw"><div class="board" id="board"></div><svg class="arr" viewBox="0 0 8 8"></svg></div>${plHtml(bot)}<div id="mv"></div><div id="st"></div>
  <div class="acts"><button data-act="undo">↶ Отмена</button><button data-act="flip">⇅ Повернуть</button>${g.clock.on && !g.result ? `<button data-act="clock">${g.clock.running ? '⏸ Пауза' : '▶ Часы'}</button>` : ''}<button data-act="more">⋯ Ещё</button></div>`;
  const fen = fenOf(g), c = chessOf(fen), last = [...g.moves].reverse().find(m => !m.edit);
  let targets = null;
  if (S.sel && c) { try { targets = new Set(c.moves({square: S.sel, verbose: true}).map(m => m.to)); } catch { targets = null; } }
  const chk = c && c.isCheck() ? kingSq(fen, c.turn()) : null;
  renderBoard($('#board'), {fen, flipped: S.flipped, last: last && g.moves[g.moves.length - 1] === last ? [last.from, last.to] : null, sel: S.sel, targets, check: chk});
  // moves strip
  let mv = '', fenB = g.startFen, first = true;
  g.moves.forEach(m => {
    if (m.edit) { mv += '<b>✎</b>'; fenB = m.fen; first = true; return; }
    const [, t, , , , n] = fenB.split(' ');
    if (t === 'w') mv += `<b>${n}.</b>`; else if (first) mv += `<b>${n}…</b>`;
    mv += `<span class="${m.legal ? '' : 'ill'}">${esc(m.san)}${m.legal ? '' : ' ⚠️'}</span>`;
    first = false; fenB = m.fen;
  });
  $('#mv').innerHTML = mv || '<span style="color:var(--mut)">Ходов пока нет</span>';
  $('#mv').scrollLeft = 1e6;
  // status
  let st = '';
  if (g.result) st = `<div class="res">${esc(resultText(g))}</div><button class="btn pri" data-act="review" data-arg="${g.id}">Разобрать партию</button><button class="btn" data-act="new">Новая партия</button>`;
  else {
    st = `<span>Ход ${turnOf(fen) === 'w' ? 'белых' : 'чёрных'}${c && c.isCheck() ? ' · <b style="color:#ff7769">шах</b>' : ''}</span>`;
    if (!c) st += `<span class="warn">⚠️ Позиция недопустима: проверка правил отключена</span>`;
    if (S.claim) st += `<button class="btn sm" data-act="claim">${esc(S.claim)}: зафиксировать ничью</button>`;
    if (g.clock.on && !g.clock.running) st += `<span class="warn">Часы на паузе</span>`;
    st += `<span class="pill">${isStrict(g) ? '🔒 Проверка правил' : '🔓 Свободный режим'}</span>`;
  }
  $('#st').innerHTML = st;
}
async function moreMenu() {
  const g = S.game;
  if (!g) return;
  const o = [];
  if (!g.result) o.push(
    {label: '🏳️ Сдались белые', value: 'rw'}, {label: '🏳️ Сдались чёрные', value: 'rb'}, {label: '🤝 Ничья по согласию', value: 'draw'},
    {label: '⏱ Время вышло у белых', value: 'tw'}, {label: '⏱ Время вышло у чёрных', value: 'tb'},
    {label: '✎ Редактор позиции', value: 'edit'},
    {label: isStrict(g) ? '🔓 Разрешить нелегальные ходы (свободный режим)' : '🔒 Включить проверку правил', value: 'strict'});
  o.push({label: '📋 Скопировать PGN', value: 'pgn'}, {label: '➕ Новая партия', value: 'new'});
  const v = await choose('Действия', o);
  if (v === 'rw') endGame('0-1', 'Сдача'); else if (v === 'rb') endGame('1-0', 'Сдача');
  else if (v === 'draw') endGame('1/2-1/2', 'Ничья по согласию');
  else if (v === 'tw') endGame('0-1', 'Время вышло'); else if (v === 'tb') endGame('1-0', 'Время вышло');
  else if (v === 'edit') openEditor();
  else if (v === 'strict') { g.strict = !isStrict(g); saveGame(); renderGame(); toast(g.strict ? '🔒 Проверка правил включена' : '🔓 Свободный режим: нелегальные ходы помечаются ⚠️'); }
  else if (v === 'pgn') copyText(pgn(g), 'PGN скопирован');
  else if (v === 'new') newGameDialog();
}

/* ---- new game dialog ---- */
const PRESETS = [['', 'Без часов'], ['1+0', '1 + 0'], ['3+0', '3 + 0'], ['3+2', '3 + 2'], ['5+0', '5 + 0'], ['10+0', '10 + 0'], ['15+10', '15 + 10'], ['30+0', '30 + 0'], ['custom', 'Свой вариант…']];
async function newGameDialog(pre = {}) {
  const g = S.game;
  if (g && !g.result && g.moves.length) {
    const v = await choose('Текущая партия не закончена', [{label: 'Сохранить в архив без результата', value: 'save'}, {label: 'Удалить её', value: 'drop'}]);
    if (!v) return;
    if (v === 'save') { g.reason = 'Не завершена'; archivePut(g); }
  }
  const last = LS.get('cs_last', {});
  const names = S.tour.players.map(p => `<option value="${esc(p.name)}">`).join('');
  openModal(`<h3>Новая партия</h3>
  <label>Белые</label><input id="nw" list="pl" value="${esc(pre.white ?? last.white ?? '')}" placeholder="Имя игрока">
  <label>Чёрные</label><input id="nb" list="pl" value="${esc(pre.black ?? last.black ?? '')}" placeholder="Имя игрока"><datalist id="pl">${names}</datalist>
  <label>Контроль времени (мин + прибавка сек)</label><select id="nt">${PRESETS.map(([v, l]) => `<option value="${v}" ${(last.t ?? '10+0') === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
  <div class="row2" id="cu" hidden><div><label>Минуты</label><input id="cm" type="number" value="10" min="1"></div><div><label>Прибавка, сек</label><input id="ci" type="number" value="0" min="0"></div></div>
  <label>Начальная позиция (FEN, необязательно)</label><textarea id="nf" rows="2" placeholder="пусто = стандартная расстановка"></textarea>`,
    [{label: 'Отмена'}, {label: '⇄ Поменять цвета', fn: () => { const a = $('#nw'), b = $('#nb'); [a.value, b.value] = [b.value, a.value]; return false; }},
      {label: 'Начать', cls: 'pri', fn: () => {
        const t = $('#nt').value, fen = $('#nf').value.trim();
        if (fen && !chessOf(fen)) { toast('Неверный FEN'); return false; }
        let base = 0, inc = 0;
        if (t === 'custom') { base = (+$('#cm').value || 10) * 60000; inc = (+$('#ci').value || 0) * 1000; }
        else if (t) { const [m, i] = t.split('+'); base = +m * 60000; inc = +i * 1000; }
        LS.set('cs_last', {white: $('#nw').value, black: $('#nb').value, t});
        newGame({white: $('#nw').value.trim(), black: $('#nb').value.trim(), fen, base, inc, pairId: pre.pairId});
      }}],
    m => { const sel = $('#nt', m); const f = () => $('#cu', m).hidden = sel.value !== 'custom'; sel.onchange = f; f(); });
}

/* ---- position editor ---- */
function openEditor() {
  const g = S.game;
  let fen = fenOf(g), tool = null, board = parse(fen);
  const [, turn0, cast0] = fen.split(' ');
  const pieces = ['K', 'Q', 'R', 'B', 'N', 'P', 'k', 'q', 'r', 'b', 'n', 'p'];
  const draw = m => {
    renderBoard($('#eb', m), {fen: placement(board) + ' w - - 0 1'});
    $('.pal', m).innerHTML = pieces.map(p => `<button data-p="${p}" class="${tool === p ? 'on' : ''}"><img src="pieces/${isW(p) ? 'w' : 'b'}${p.toUpperCase()}.svg"></button>`).join('')
      + `<button data-p="x" class="${tool === 'x' ? 'on' : ''}" style="background:#a33;color:#fff">✕</button>`;
  };
  openModal(`<div class="edit"><h3>Редактор позиции</h3><p style="color:var(--mut);margin:0">Выбери фигуру и тапай по клеткам. ✕ стирает. Партия не потеряется: исправление запишется в историю.</p>
    <div class="board" id="eb"></div><div class="pal"></div>
    <div class="row2"><div><label>Ход</label><select id="et"><option value="w" ${turn0 === 'w' ? 'selected' : ''}>белых</option><option value="b" ${turn0 === 'b' ? 'selected' : ''}>чёрных</option></select></div>
    <div><label>Рокировка</label><input id="ec" value="${cast0 === '-' ? '' : cast0}" placeholder="KQkq"></div></div></div>`,
    [{label: 'Отмена'}, {label: 'Начальная', fn: () => { board = parse(START); draw($('#modal')); return false; }}, {label: 'Очистить', fn: () => { board = Array(64).fill(null); draw($('#modal')); return false; }},
      {label: 'Применить', cls: 'pri', fn: () => {
        const c = ($('#ec').value || '').replace(/[^KQkq]/g, '');
        let cs = c;
        const chk = (ch, sq, p) => { if (board[idx(sq)] !== p) cs = cs.replace(ch, ''); };
        chk('K', 'h1', 'R'); chk('Q', 'a1', 'R'); chk('k', 'h8', 'r'); chk('q', 'a8', 'r');
        if (board[idx('e1')] !== 'K') cs = cs.replace(/[KQ]/g, ''); if (board[idx('e8')] !== 'k') cs = cs.replace(/[kq]/g, '');
        const nf = `${placement(board)} ${$('#et').value} ${cs || '-'} - 0 ${fen.split(' ')[5] || 1}`;
        if (!chessOf(nf)) { toast('Позиция неверна: нужны по одному королю каждого цвета, пешек не на крайних рядах'); return false; }
        const ck = g.clock;
        g.moves.push({edit: true, san: '✎', fen: nf, legal: null, t: ck && ck.on ? [ck.w, ck.b] : null});
        g.analysis = null; S.sel = null; saveGame(); renderGame();
      }}],
    m => {
      draw(m);
      m.onclick = e => {
        if (e.target === m) return closeModal();
        const pb = e.target.closest('.pal button');
        if (pb) { tool = pb.dataset.p; return draw(m); }
        const sq = e.target.closest('.sq');
        if (sq && tool) { board[idx(sq.dataset.sq)] = tool === 'x' ? null : tool; draw(m); }
      };
    });
}

/* ================= tournament ================= */
const pName = id => (S.tour.players.find(p => p.id === id) || {name: '—'}).name;
function standings() {
  const st = {};
  S.tour.players.forEach(p => st[p.id] = {id: p.id, name: p.name, pts: 0, g: 0, w: 0, d: 0, l: 0});
  S.tour.pairs.forEach(p => {
    if (!p.result || !st[p.white] || !st[p.black]) return;
    const a = st[p.white], b = st[p.black];
    a.g++; b.g++;
    if (p.result === '1-0') { a.pts++; a.w++; b.l++; } else if (p.result === '0-1') { b.pts++; b.w++; a.l++; } else { a.pts += .5; b.pts += .5; a.d++; b.d++; }
  });
  return Object.values(st).sort((x, y) => y.pts - x.pts || x.l - y.l);
}
function roundRobin() {
  const ids = S.tour.players.map(p => p.id);
  if (ids.length < 2) return toast('Нужно минимум 2 участника');
  const arr = [...ids]; if (arr.length % 2) arr.push(null);
  const n = arr.length, pairs = [];
  for (let r = 0; r < n - 1; r++) {
    for (let i = 0; i < n / 2; i++) {
      const a = arr[i], b = arr[n - 1 - i];
      if (a && b) pairs.push({id: uid(), round: r + 1, white: (r + i) % 2 ? b : a, black: (r + i) % 2 ? a : b, result: null, gameId: null});
    }
    arr.splice(1, 0, arr.pop());
  }
  S.tour.pairs = pairs; saveTour(); renderTour();
}
function renderTour() {
  const T = S.tour, el = $('#s-tour');
  const rounds = [...new Set(T.pairs.map(p => p.round))].sort((a, b) => a - b);
  const stand = standings();
  el.innerHTML = `<h1>Турнир</h1>
  <div class="card"><div class="row2"><input id="np" placeholder="Имя участника"><button class="btn pri" style="flex:0 0 auto" data-act="addp">Добавить</button></div>
  <div style="margin-top:8px">${T.players.map(p => `<span class="chip">${esc(p.name)}<button data-act="delp" data-arg="${p.id}">×</button></span>`).join('') || '<span style="color:var(--mut)">Пока нет участников</span>'}</div>
  <div class="btns"><button class="btn" data-act="rr">Составить круговой турнир</button><button class="btn" data-act="addpair">+ Пара вручную</button></div></div>
  ${stand.length ? `<h2>Таблица</h2><div class="card"><table><tr><th>#</th><th>Игрок</th><th>Очки</th><th>И</th><th>В-Н-П</th></tr>${stand.map((s, i) => `<tr><td>${i + 1}</td><td style="text-align:left">${esc(s.name)}</td><td><b>${s.pts}</b></td><td>${s.g}</td><td>${s.w}-${s.d}-${s.l}</td></tr>`).join('')}</table></div>` : ''}
  ${rounds.map(r => `<h2>Раунд ${r}</h2>${T.pairs.filter(p => p.round === r).map(p => `<div class="item"><div class="t"><div>${esc(pName(p.white))} — ${esc(pName(p.black))}</div><div>${p.result ? `Результат: ${p.result}` : 'Не сыграна'}</div></div>
    ${p.gameId ? `<button class="btn sm" data-act="review" data-arg="${p.gameId}">Разбор</button>` : ''}
    <button class="btn sm" data-act="pairres" data-arg="${p.id}">Итог</button>
    ${p.result ? '' : `<button class="btn sm pri" data-act="play" data-arg="${p.id}">Играть</button>`}</div>`).join('')}`).join('')}`;
}
async function pairResult(id) {
  const p = S.tour.pairs.find(x => x.id === id);
  const v = await choose(`${pName(p.white)} — ${pName(p.black)}`, [{label: '1-0 победа белых', value: '1-0'}, {label: '½-½ ничья', value: '1/2-1/2'}, {label: '0-1 победа чёрных', value: '0-1'}, {label: 'Сбросить результат', value: ''}, {label: 'Удалить пару', value: 'del'}]);
  if (v === null) return;
  if (v === 'del') S.tour.pairs = S.tour.pairs.filter(x => x.id !== id); else p.result = v || null;
  saveTour(); renderTour();
}
function addPairDialog() {
  const ps = S.tour.players;
  if (ps.length < 2) return toast('Добавьте минимум 2 участников');
  const opts = ps.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('');
  const mr = Math.max(0, ...S.tour.pairs.map(p => p.round));
  openModal(`<h3>Новая пара</h3><label>Раунд</label><input id="pr" type="number" value="${mr || 1}" min="1"><label>Белые</label><select id="pw">${opts}</select><label>Чёрные</label><select id="pbk">${opts}</select>`,
    [{label: 'Отмена'}, {label: 'Добавить', cls: 'pri', fn: () => {
      const w = $('#pw').value, b = $('#pbk').value;
      if (w === b) { toast('Выберите разных игроков'); return false; }
      S.tour.pairs.push({id: uid(), round: +$('#pr').value || 1, white: w, black: b, result: null, gameId: null}); saveTour(); renderTour();
    }}]);
}

/* ================= archive ================= */
function renderArchive() {
  const el = $('#s-archive');
  el.innerHTML = `<h1>Архив партий</h1>
  <div class="acts" style="margin-bottom:6px"><button data-act="export">⬆ Резервная копия</button><button data-act="import">⬇ Загрузить копию</button></div>
  ${S.archive.map(g => `<div class="item"><div class="t"><div>${esc(g.white)} — ${esc(g.black)} <span class="pill">${g.result || '*'}</span></div>
  <div>${new Date(g.created).toLocaleString('ru-RU', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'})} · ${Math.ceil(g.moves.filter(m => !m.edit).length / 2)} ход. · ${esc(g.reason || '')}${g.analysis ? ` · точность ${g.analysis.acc.w}% / ${g.analysis.acc.b}%` : ''}</div></div>
  <button class="btn sm pri" data-act="review" data-arg="${g.id}">Разбор</button><button class="btn sm" data-act="delg" data-arg="${g.id}">🗑</button></div>`).join('') || '<div class="empty"><p>Завершённые партии появятся здесь.</p></div>'}`;
}
function exportAll() {
  const data = JSON.stringify({v: 1, archive: S.archive, tour: S.tour, game: S.game}, null, 1);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], {type: 'application/json'}));
  a.download = 'chess-backup-' + new Date().toISOString().slice(0, 10) + '.json';
  document.body.appendChild(a); a.click(); a.remove();
  toast('Файл копии сохранён');
}
function importAll() {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = '.json,application/json';
  inp.onchange = async () => {
    try {
      const d = JSON.parse(await inp.files[0].text());
      if (!d.archive || !d.tour) throw 0;
      if (!await confirmBox('Загрузить копию?', 'Текущие партии и турнир будут заменены данными из файла.', 'Заменить')) return;
      S.archive = d.archive; S.tour = d.tour; S.game = d.game || null;
      saveArchive(); saveTour(); saveGame(); go('archive'); toast('Копия загружена');
    } catch { toast('Не удалось прочитать файл'); }
  };
  inp.click();
}

/* ================= analysis ================= */
const CATS = {
  brilliant: {l: 'Блестящий', s: '!!', c: '#1baca6'}, great: {l: 'Гениальный', s: '!', c: '#5c8bb0'}, best: {l: 'Лучший', s: '★', c: '#96bc4b'},
  excellent: {l: 'Отличный', s: '✓', c: '#7fa650'}, good: {l: 'Хороший', s: '•', c: '#8a8f78'}, book: {l: 'Дебют', s: '≡', c: '#a88865'},
  inaccuracy: {l: 'Неточность', s: '?!', c: '#d9a81a'}, mistake: {l: 'Ошибка', s: '?', c: '#e58f2a'}, miss: {l: 'Упущенный выигрыш', s: '✗', c: '#ff7769'},
  blunder: {l: 'Грубая ошибка', s: '??', c: '#fa412d'}
};
const CAT_ORDER = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'];
const BOOK = ['e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5',
  'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4', 'e4 e5 f4 exf4 Nf3 g5', 'e4 e5 Nc3 Nf6 f4', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6', 'e4 c5 c3 d5 exd5 Qxd5 d4 Nf6', 'e4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7',
  'e4 e6 d4 d5 Nc3 Bb4 e5 c5 a3 Bxc3+ bxc3', 'e4 e6 d4 d5 Nd2 Nf6 e5 Nfd7', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6', 'e4 c6 d4 d5 e5 Bf5 Nf3 e6', 'e4 d5 exd5 Qxd5 Nc3 Qa5', 'e4 d6 d4 Nf6 Nc3 g6 f4 Bg7 Nf3',
  'e4 g6 d4 Bg7 Nc3 d6 f4', 'e4 Nf6 e5 Nd5 d4 d6 Nf3', 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4', 'd4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5', 'd4 d5 Nf3 Nf6 Bf4 e6 e3 c5 c3',
  'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5', 'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7', 'd4 Nf6 Nf3 g6 g3 Bg7 Bg2 O-O O-O d6 c4', 'd4 Nf6 Bg5 Ne4 Bf4 c5 f3 Qa5+',
  'd4 f5 g3 Nf6 Bg2 e6 Nf3 Be7 O-O O-O c4 d6', 'c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5', 'c4 c5 Nf3 Nf6 Nc3 Nc6 g3 g6 Bg2 Bg7', 'c4 Nf6 Nc3 e6 e4 d5 e5 d4 exf6 dxc3', 'Nf3 d5 g3 Nf6 Bg2 c6 O-O Bg4', 'Nf3 Nf6 c4 g6 Nc3 Bg7 e4 d6 d4 O-O', 'g3 d5 Bg2 Nf6 Nf3 e6 O-O Be7 d3', 'b3 e5 Bb2 Nc6 e3 d5 Bb5 Bd6', 'f4 d5 Nf3 Nf6 e3 g6 Be2 Bg7', 'e4 e5 d4 exd4 Qxd4 Nc6 Qe3 Nf6', 'e4 e5 Bc4 Nf6 d3 c6 Nf3 d5 Bb3'];
const BOOKSET = new Set();
BOOK.forEach(l => { const p = l.split(' '); for (let i = 1; i <= p.length; i++) BOOKSET.add(p.slice(0, i).join(' ')); });
const winPct = cp => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);

class Engine {
  constructor() {
    this.w = new Worker('lib/stockfish.js'); this.cb = null;
    this.w.onmessage = e => this.cb && this.cb(String(e.data));
  }
  cmd(c) { this.w.postMessage(c); }
  wait(f) { return new Promise(res => { this.cb = t => { if (f(t)) { this.cb = null; res(t); } }; }); }
  async init() {
    this.cmd('uci'); await this.wait(t => t === 'uciok');
    this.cmd('setoption name MultiPV value 2'); this.cmd('setoption name Hash value 16'); this.cmd('setoption name Contempt value 0');
    this.cmd('isready'); await this.wait(t => t === 'readyok'); this.cmd('ucinewgame');
  }
  go(fen, ms) {
    const lines = {};
    return new Promise(res => {
      this.cb = t => {
        if (t.startsWith('info') && t.includes(' score ') && t.includes(' pv ') && !t.includes('bound')) {
          const mp = +((/multipv (\d+)/.exec(t) || [])[1] || 1), sc = /score (cp|mate) (-?\d+)/.exec(t);
          if (sc) lines[mp] = {cp: sc[1] === 'cp' ? +sc[2] : null, mate: sc[1] === 'mate' ? +sc[2] : null, pv: t.split(' pv ')[1].split(' ')};
        } else if (t.startsWith('bestmove')) { this.cb = null; res({lines, best: t.split(' ')[1]}); }
      };
      this.cmd('position fen ' + fen); this.cmd('go movetime ' + ms);
    });
  }
  stop() { this.w.terminate(); }
}
const lineW = l => l.mate != null ? (l.mate > 0 ? 100 : 0) : winPct(l.cp);

let analysing = null, wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen');
    else if (wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { /* не критично */ }
}
async function analyze(g, onProg) {
  const fens = [g.startFen, ...g.moves.map(m => m.fen)];
  const ms = Math.max(350, Math.min(2500, Math.floor(90000 / fens.length)));
  const eng = new Engine(); analysing = {eng, cancel: false};
  keepAwake(true);
  const ev = [];
  try {
    await eng.init();
    for (let i = 0; i < fens.length; i++) {
      if (analysing.cancel) return null;
      onProg(i / fens.length);
      const fen = fens[i], c = chessOf(fen), t = turnOf(fen);
      if (!c) { ev.push(null); continue; }
      if (c.isCheckmate()) { ev.push({w: 0, cp: t === 'w' ? -100000 : 100000, mate: 0, best: null, sw: null}); continue; }
      if (c.isDraw() || c.isStalemate()) { ev.push({w: 50, cp: 0, best: null, sw: null}); continue; }
      const r = await eng.go(fen, ms);
      const l1 = r.lines[1];
      if (!l1) { ev.push(null); continue; }
      const sgn = t === 'w' ? 1 : -1;
      ev.push({w: lineW(l1), cp: l1.cp != null ? l1.cp * sgn : null, mate: l1.mate != null ? l1.mate * sgn : null, best: r.best, sw: r.lines[2] ? lineW(r.lines[2]) : null});
    }
  } finally { eng.stop(); analysing = null; keepAwake(false); }
  onProg(1);
  return classify(g, ev);
}
function classify(g, ev) {
  const cls = [], loss = [], seq = [];
  let acc = {w: [], b: []};
  const fens = [g.startFen, ...g.moves.map(m => m.fen)];
  for (let i = 0; i < g.moves.length; i++) {
    const m = g.moves[i], before = ev[i], after = ev[i + 1];
    cls.push(null); loss.push(null);
    if (m.edit) { seq.length = 0; continue; }
    seq.push(m.san.replace(/[+#]/g, ''));
    if (!m.legal || !before || !after) continue;
    const mover = turnOf(fens[i]);
    const wB = before.w, wA = 100 - after.w;
    const played = m.from + m.to + (m.promo || '');
    const isBest = played === before.best;
    const l = isBest ? 0 : Math.max(0, wB - wA);
    loss[i] = l;
    const accv = Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * l) - 3.1669));
    acc[mover].push(accv);
    const prevLoss = i > 0 ? loss[i - 1] : null, prevSan = i > 0 ? g.moves[i - 1].san : '';
    let k;
    if (BOOKSET.has(seq.join(' ')) && l <= 5) k = 'book';
    else if (l > 20) k = 'blunder';
    else if (l > 10) k = prevLoss != null && prevLoss >= 10 && wB >= 60 ? 'miss' : 'mistake';
    else if (l > 5) k = prevLoss != null && prevLoss >= 10 && wB >= 60 ? 'miss' : 'inaccuracy';
    else if (l > 2) k = 'good';
    else if (!isBest && l > 0.2) k = 'excellent';
    else {
      k = 'best';
      const recap = i > 0 && g.moves[i - 1].to === m.to && !g.moves[i - 1].edit;
      if (l <= 2 && isSacrifice(fens[i], m, mover) && wB < 90 && wA >= 45) k = 'brilliant';
      else if (isBest && before.sw != null && wB - before.sw >= 15 && wB < 97 && !prevSan.includes('+') && !recap) k = 'great';
    }
    cls[i] = k;
  }
  const mean = a => a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length * 10) / 10 : 0;
  const counts = {w: {}, b: {}};
  let t = turnOf(g.startFen);
  g.moves.forEach((m, i) => {
    if (m.edit) { t = turnOf(m.fen); return; }
    const c = turnOf(i ? g.moves[i - 1].fen : g.startFen);
    if (cls[i]) counts[c][cls[i]] = (counts[c][cls[i]] || 0) + 1;
  });
  return {ev, cls, loss, acc: {w: mean(acc.w), b: mean(acc.b)}, counts, ver: 1};
}
function isSacrifice(fenB, m, mover) {
  const p = m.piece.toLowerCase();
  if (p === 'p' || p === 'k') return false;
  const capB = parse(fenB)[idx(m.to)], cv = capB ? PV[capB.toLowerCase()] : 0, pv = PV[p];
  if (pv - cv < 2) return false;
  const c = chessOf(m.fen);
  if (!c) return false;
  const att = c.moves({verbose: true}).filter(x => x.to === m.to && x.captured);
  if (!att.length) return false;
  const low = Math.min(...att.map(x => PV[x.piece]));
  return low < pv || !c.isAttacked(m.to, mover);
}

/* ================= review ================= */
function openReview(id, back = 'archive') {
  const g = (S.game && S.game.id === id ? S.game : null) || S.archive.find(x => x.id === id);
  if (!g) return toast('Партия не найдена');
  closeModal();
  const copy = JSON.parse(JSON.stringify(g));
  S.review = {g: copy, ply: 0, flipped: false};
  S.back = back; go('review');
  if (!copy.analysis && copy.moves.length) startAnalysis();
}
async function startAnalysis() {
  const R = S.review;
  if (!R || analysing) return;
  let res = null;
  try {
    const job = analyze(R.g, p => { const b = $('#prog'); if (b) { b.style.width = Math.round(p * 100) + '%'; $('#pt').textContent = Math.round(p * 100) + '%'; } });
    renderReview(0);
    res = await job;
  } catch (e) { toast('Движок не запустился: ' + (e.message || e)); }
  if (!res) { if (S.tab === 'review') renderReview(); return; }
  R.g.analysis = res;
  const inA = S.archive.findIndex(x => x.id === R.g.id);
  if (inA >= 0) { S.archive[inA].analysis = res; saveArchive(); }
  if (S.game && S.game.id === R.g.id) { S.game.analysis = res; saveGame(); }
  R.ply = R.g.moves.length;
  if (S.tab === 'review') renderReview();
}
const evText = e => !e ? '' : e.mate != null ? (e.mate === 0 ? '#' : (e.mate > 0 ? '+' : '−') + '#' + Math.abs(e.mate)) : ((e.cp >= 0 ? '+' : '−') + (Math.abs(e.cp) / 100).toFixed(1));
function badge(k) { const c = CATS[k]; return `<span class="badge" style="background:${c.c}">${c.s}</span>`; }
function renderReview(keepPly) {
  const R = S.review, el = $('#s-review');
  if (!R) return;
  const g = R.g, a = g.analysis, n = g.moves.length;
  if (keepPly === undefined) keepPly = R.ply;
  const ply = Math.max(0, Math.min(n, keepPly)); R.ply = ply;
  const fen = ply ? g.moves[ply - 1].fen : g.startFen;
  const last = ply ? g.moves[ply - 1] : null, c = chessOf(fen);
  const top = R.flipped ? 'w' : 'b', bot = R.flipped ? 'b' : 'w';
  const nm = col => `<div class="pl"><span class="dot ${col}"></span><span class="nm">${esc(col === 'w' ? g.white : g.black)}</span>${a ? `<span class="pill">${a.acc[col]}%</span>` : ''}</div>`;
  let h = `<div class="rv-top"><button class="btn sm" data-act="back">‹ Назад</button><div style="flex:1;text-align:center;font-weight:700">${esc(g.result || '*')} ${esc(g.reason || '')}</div><button class="btn sm" data-act="rflip">⇅</button></div>
  ${nm(top)}<div id="bw"><div class="board" id="rb"></div><svg class="arr" id="ra" viewBox="0 0 8 8"></svg></div>${nm(bot)}`;
  if (!a) {
    h += analysing ? `<div class="card">Анализ партии Stockfish… <b id="pt">0%</b><div class="bar"><div id="prog"></div></div><div class="btns"><button class="btn" data-act="cancelan">Отменить</button></div></div>`
      : `<div class="card">${n ? 'Партия ещё не проанализирована.' : 'В партии нет ходов.'}<div class="btns">${n ? '<button class="btn pri" data-act="runan">Запустить анализ (1–2 мин)</button>' : ''}</div></div>`;
  } else {
    let info = '';
    if (ply === 0) info = `<span style="color:var(--mut)">Начальная позиция ${evText(a.ev[0]) ? '· оценка ' + evText(a.ev[0]) : ''}</span>`;
    else {
      const m = g.moves[ply - 1], k = a.cls[ply - 1], num = Math.ceil((g.moves.slice(0, ply).filter(x => !x.edit).length) / 2);
      info = `<b>${esc(m.san)}</b> `;
      if (m.edit) info = '<b>✎ Исправление позиции</b>';
      else if (!m.legal) info += '<span class="warn">⚠️ нелегальный ход, без оценки</span>';
      else if (k) {
        info += `${badge(k)} <b style="color:${CATS[k].c}">${CATS[k].l}</b>`;
        const l = a.loss[ply - 1]; if (l > 0.5) info += ` <span style="color:var(--mut)">(−${l.toFixed(0)}% шансов)</span>`;
        const bst = a.ev[ply - 1] && a.ev[ply - 1].best;
        if (bst && bst !== m.from + m.to + (m.promo || '') && ['good', 'inaccuracy', 'mistake', 'miss', 'blunder', 'excellent'].includes(k)) {
          const cc = chessOf(ply > 1 ? g.moves[ply - 2].fen : g.startFen);
          try { const bm = cc.move({from: bst.slice(0, 2), to: bst.slice(2, 4), promotion: bst[4]}); info += `<br><span style="color:var(--mut)">Лучше было: </span><b>${esc(bm.san)}</b>`; } catch { /* ignore */ }
        }
      }
      info += `<div style="color:var(--mut);font-size:13px;margin-top:4px">Оценка позиции: ${evText(a.ev[ply])}</div>`;
    }
    h += `<div class="mvcard">${info}</div>`;
  }
  h += `<div class="nav"><button data-act="rgo" data-arg="0">⏮</button><button data-act="rgo" data-arg="${ply - 1}">◀</button><button data-act="rgo" data-arg="${ply + 1}">▶</button><button data-act="rgo" data-arg="${n}">⏭</button></div>`;
  if (a) {
    h += graphSvg(g, a, ply);
    h += `<div class="acc"><div><small>${esc(g.white)}</small><b>${a.acc.w}%</b><small>точность</small></div><div><small>${esc(g.black)}</small><b>${a.acc.b}%</b><small>точность</small></div></div>
    <div class="card"><table><tr><th></th><th>Бел.</th><th>Чёрн.</th></tr>${CAT_ORDER.map(k => `<tr><td>${badge(k)} ${CATS[k].l}</td><td>${a.counts.w[k] || 0}</td><td>${a.counts.b[k] || 0}</td></tr>`).join('')}</table></div>
    <div class="acts"><button class="btn pri" data-act="card">📤 Карточка итога</button><button data-act="rpgn">PGN</button><button data-act="runan">↻ Заново</button></div>`;
  }
  // moves list
  let ml = '', t = '', num = 0, row = '';
  const items = [];
  let fb = g.startFen;
  g.moves.forEach((m, i) => { if (m.edit) { fb = m.fen; return; } items.push({i, m, col: turnOf(i ? g.moves[i - 1].fen : g.startFen), num: +(i ? g.moves[i - 1].fen : g.startFen).split(' ')[5] || 1}); });
  let html = '', k = 0;
  while (k < items.length) {
    const it = items[k];
    const cell = x => `<button data-act="rgo" data-arg="${x.i + 1}" class="${x.i + 1 === ply ? 'cur' : ''}">${a && a.cls[x.i] ? badge(a.cls[x.i]) : ''}${esc(x.m.san)}</button>`;
    if (it.col === 'w') {
      html += `<span class="n">${it.num}.</span>${cell(it)}`;
      if (items[k + 1] && items[k + 1].col === 'b') { html += cell(items[k + 1]); k += 2; } else { html += '<span></span>'; k++; }
    } else { html += `<span class="n">${it.num}…</span><span></span>${cell(it)}`; k++; }
  }
  h += `<h2>Ходы</h2><div class="mlist">${html}</div>`;
  el.innerHTML = h;
  renderBoard($('#rb'), {fen, flipped: R.flipped, last: last && !last.edit ? [last.from, last.to] : null, check: c && c.isCheck() ? kingSq(fen, c.turn()) : null});
  if (a && ply > 0 && !g.moves[ply - 1].edit) {
    const bst = a.ev[ply - 1] && a.ev[ply - 1].best, m = g.moves[ply - 1];
    if (bst && bst !== m.from + m.to + (m.promo || '') && m.legal) drawArrow($('#ra'), bst.slice(0, 2), bst.slice(2, 4), R.flipped);
  }
}
function graphSvg(g, a, ply) {
  const n = a.ev.length;
  if (n < 2) return '';
  const fens = [g.startFen, ...g.moves.map(m => m.fen)];
  const pts = a.ev.map((e, i) => { const wv = e ? (turnOf(fens[i]) === 'w' ? e.w : 100 - e.w) : 50; return [i / (n - 1) * 100, 100 - wv]; });
  const line = pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
  return `<div class="graph"><svg viewBox="0 0 100 100" preserveAspectRatio="none" data-act="graph"><rect width="100" height="100" fill="#3a3835"/>
  <polygon points="0,100 ${line} 100,100" fill="#e8e8e8"/><line x1="0" y1="50" x2="100" y2="50" stroke="#888" stroke-width=".5" vector-effect="non-scaling-stroke"/>
  <line x1="${ply / (n - 1) * 100}" y1="0" x2="${ply / (n - 1) * 100}" y2="100" stroke="#81b64c" stroke-width="2" vector-effect="non-scaling-stroke"/></svg></div>`;
}
function shareCard() {
  const R = S.review, g = R.g, a = g.analysis;
  const cv = document.createElement('canvas'); cv.width = 1080; cv.height = 1350;
  const x = cv.getContext('2d');
  x.fillStyle = '#262421'; x.fillRect(0, 0, 1080, 1350);
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = '700 52px -apple-system,sans-serif'; x.fillText('Итоги партии', 540, 90);
  x.fillStyle = '#a7a6a2'; x.font = '36px -apple-system,sans-serif'; x.fillText(`${g.result || '*'} · ${g.reason || ''}`, 540, 142);
  const side = (cx, name, accv) => {
    x.fillStyle = '#312e2b'; x.beginPath(); x.roundRect(cx - 240, 190, 480, 250, 28); x.fill();
    x.fillStyle = '#fff'; x.font = '700 40px -apple-system,sans-serif'; x.fillText(name.slice(0, 18), cx, 250);
    x.fillStyle = '#81b64c'; x.font = '700 110px -apple-system,sans-serif'; x.fillText(accv + '%', cx, 370);
    x.fillStyle = '#a7a6a2'; x.font = '30px -apple-system,sans-serif'; x.fillText('точность', cx, 418);
  };
  side(290, g.white + ' ○', a.acc.w); side(790, g.black + ' ●', a.acc.b);
  let y = 520;
  CAT_ORDER.forEach(k => {
    const cw = a.counts.w[k] || 0, cb = a.counts.b[k] || 0;
    x.fillStyle = CATS[k].c; x.beginPath(); x.arc(360, y - 12, 22, 0, 7); x.fill();
    x.fillStyle = '#fff'; x.font = '700 22px -apple-system,sans-serif'; x.fillText(CATS[k].s, 360, y - 4);
    x.textAlign = 'left'; x.font = '34px -apple-system,sans-serif'; x.fillStyle = '#e8e8e8'; x.fillText(CATS[k].l, 400, y);
    x.textAlign = 'center'; x.font = '700 40px -apple-system,sans-serif'; x.fillStyle = '#fff';
    x.fillText(cw, 150, y); x.fillText(cb, 930, y);
    y += 74;
  });
  x.fillStyle = '#6a6762'; x.font = '28px -apple-system,sans-serif'; x.fillText('Разбор: Stockfish', 540, 1300);
  cv.toBlob(async blob => {
    const url = URL.createObjectURL(blob), file = new File([blob], 'chess-result.png', {type: 'image/png'});
    openModal(`<h3>Карточка итога</h3><img src="${url}" style="width:100%;border-radius:12px"><p style="color:var(--mut);font-size:13px">Нажмите «Поделиться» или удерживайте картинку, чтобы сохранить.</p>`,
      [{label: 'Закрыть'}, ...(navigator.canShare && navigator.canShare({files: [file]}) ? [{label: 'Поделиться', cls: 'pri', fn: async () => { try { await navigator.share({files: [file]}); } catch { /* отменено */ } return false; }}] : [])]);
  });
}

/* ================= navigation & events ================= */
function go(tab) {
  S.tab = tab;
  document.querySelectorAll('.scr').forEach(s => s.hidden = s.id !== 's-' + tab);
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.arg === (tab === 'review' ? 'archive' : tab)));
  $('main').scrollTop = 0;
  if (tab === 'game') { renderGame(); keepAwake(true); } else keepAwake(!!analysing);
  if (tab === 'tour') renderTour();
  if (tab === 'archive') renderArchive();
  if (tab === 'review') renderReview();
}
const ACT = {
  tab: a => go(a), new: () => newGameDialog(), undo: undoMove, flip: () => { S.flipped = !S.flipped; renderGame(); }, clock: toggleClock, more: moreMenu,
  claim: () => endGame('1/2-1/2', S.claim), review: (a) => openReview(a, S.tab === 'game' ? 'game' : S.tab),
  back: () => { if (analysing) analysing.cancel = true; go(S.back || 'archive'); },
  rflip: () => { S.review.flipped = !S.review.flipped; renderReview(); }, rgo: a => renderReview(+a),
  runan: () => { if (S.review) { S.review.g.analysis = null; startAnalysis(); } }, cancelan: () => { if (analysing) analysing.cancel = true; },
  rpgn: () => copyText(pgn(S.review.g), 'PGN скопирован'), card: shareCard,
  addp: () => { const i = $('#np'), v = i.value.trim(); if (!v) return; S.tour.players.push({id: uid(), name: v}); saveTour(); renderTour(); },
  delp: async a => { if (await confirmBox('Удалить участника?', 'Его пары в расписании тоже удалятся.', 'Удалить')) { S.tour.players = S.tour.players.filter(p => p.id !== a); S.tour.pairs = S.tour.pairs.filter(p => p.white !== a && p.black !== a); saveTour(); renderTour(); } },
  rr: async () => { if (!S.tour.pairs.length || await confirmBox('Составить заново?', 'Текущее расписание и результаты будут сброшены.', 'Составить')) roundRobin(); },
  addpair: addPairDialog, pairres: pairResult,
  play: a => { const p = S.tour.pairs.find(x => x.id === a); go('game'); newGameDialog({white: pName(p.white), black: pName(p.black), pairId: p.id}); },
  delg: async a => { if (await confirmBox('Удалить партию?', 'Это действие нельзя отменить.', 'Удалить')) { archiveRemove(a); if (S.game && S.game.id === a) { S.game = null; saveGame(); } renderArchive(); } },
  export: exportAll, import: importAll
};
document.addEventListener('click', e => {
  const sq = e.target.closest('#board .sq');
  if (sq) return onSquare(sq.dataset.sq);
  const gr = e.target.closest('svg[data-act="graph"]');
  if (gr) { const r = gr.getBoundingClientRect(), n = S.review.g.moves.length; return renderReview(Math.round((e.clientX - r.left) / r.width * n)); }
  const b = e.target.closest('[data-act]');
  if (b && ACT[b.dataset.act]) ACT[b.dataset.act](b.dataset.arg);
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.tab === 'game') keepAwake(true); });
window.addEventListener('pagehide', () => { if (S.game) { const g = S.game; if (g.clock && g.clock.on && g.clock.running && !g.result) { const act = turnOf(fenOf(g)); g.clock[act] = clockMs(g, act); g.clock.running = false; } saveGame(); } });
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
go('game');
