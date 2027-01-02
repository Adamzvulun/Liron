// The dice table's screens as pages, in the words and with the class names the app can take over.
// shoot.cjs takes their pictures.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../../../..');
const T = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/assets/dice/table.json')));
const file = (f) => 'file://' + path.join(ROOT, 'src/assets/dice', f);
const pct = (n) => `${+(n * 100).toFixed(4)}%`;
const coin = '<svg aria-hidden="true" viewBox="0 0 20 20"><circle cx="10" cy="10" r="8" fill="#e8a93a" stroke="#24160e" stroke-width="2.5"/><path d="M10 6v8" stroke="#24160e" stroke-width="2"/></svg>';
const ear = '<svg aria-hidden="true" width="1.1em" height="1.1em" viewBox="0 0 20 20" fill="currentColor"><path d="M2 7h4l5-4v14l-5-4H2z"/><path d="M14 6.5q2.5 3.500 0 7M16.500 4q4 6 0 12" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round"/></svg>';
const btn = (kind, words, x = '') => `<button class="btn btn--${kind}" ${x}>${words}</button>`;
const OFF = 'aria-disabled="true"';
const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const flat = (n) => `<svg class="dice__flat" role="img" aria-label="${n}" viewBox="0 0 30 30"><rect x="1.5" y="1.5" width="27" height="27" rx="4" fill="#FFF6E2" stroke="#1F110A" stroke-width="2"/>${PIPS[n].map((i) => `<circle cx="${7 + 8 * (i % 3)}" cy="${7 + 8 * Math.floor(i / 3)}" r="2.7" fill="#2A1810"/>`).join('')}</svg>`;

// ---- the rules (content/core/dice.json) and what follows from them
const RULES = { stakes: [5, 10, 20], rounds: 10, down: 60, pays: { under: 2, seven: 5, over: 2 } };
const betOf = (sum) => (sum < 7 ? 'under' : sum > 7 ? 'over' : 'seven');
const WAYS = {}; for (let a = 1; a < 7; a++) for (let b = 1; b < 7; b++) WAYS[a + b] = (WAYS[a + b] || 0) + 1;
const waysOf = (bet) => Object.entries(WAYS).filter(([s]) => betOf(+s) === bet).reduce((n, [, w]) => n + w, 0);
const BETS = [['under', 'Under 7', '2 to 6'], ['seven', 'Exactly 7', '7'], ['over', 'Over 7', '8 to 12']];
const times = (n) => (n === 2 ? 'Pays double' : `Pays ${n} times`);
const back = Math.round((waysOf('under') * RULES.pays.under * 100) / 36);
const SUM = ['', '', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
const EN = ['', 'one', 'two', 'three', 'four', 'five', 'six'];
// Stand-ins: the app shows the deck's own spelling (pcav:3970, 3971, 3973 to 3976).
const AR = ['', 'واحد', 'تْنين', 'تَلاتة', 'أرْبعة', 'خَمْسة', 'سِتّة'];
const CODE = ['', '.----', '..---', '...--', '....-', '.....', '-....'];
const signal = (n) => { let x = 0; const marks = [...CODE[n]].map((k) => { const w = k === '.' ? 10 : 24, r = `<rect x="${x}" width="${w}" height="10" rx="5"/>`; x += w + 5; return r; }).join(''); return `<svg role="img" aria-label="${[...CODE[n]].map((k) => (k === '.' ? 'dot' : 'dash')).join(' ')}" viewBox="0 0 ${x - 5} 10" fill="#f9e9c4">${marks}</svg>`; };

// ---- the picture. `state` is a name in table.json's files; the dice lie on `lifted` alone
function table(state, dice, calm) {
  const one = (p, cls) => {
    const d = p.dice;
    const die = (n, row, [x, y]) => `<span class="dice__die" style="left:${pct(x / p.width)};top:${pct(y / p.height)};width:${pct(d.cell[0] / p.width)};height:${pct(d.cell[1] / p.height)};background-image:url(${file(d.file)});background-size:600% 200%;background-position:${(n - 1) * 20}% ${row * 100}%"></span>`;
    const [l, t, r, b] = p.calm.box;
    return `<div class="only-${cls}">${state ? `<img class="dice__picture" src="${file(p.files[state])}" alt="">` : ''}${calm ? `<img class="dice__calm" alt="" src="${file(p.calm.file)}" style="left:${pct(l / p.width)};top:${pct(t / p.height)};width:${pct((r - l) / p.width)};height:${pct((b - t) / p.height)}">` : ''}${dice ? die(dice[0], 0, d.left) + die(dice[1], 1, d.right) : ''}</div>`;
  };
  return `<div class="dice__table"><div class="dice__stage" aria-hidden="true" style="--dice-ground:${T.ground}">${one(T.pictures[0], 'wide')}${one(T.pictures[1], 'phone')}</div><p class="dice__sign"><span>Played with Waymark gold only.</span> <span>Never real money.</span></p></div>`;
}
const top = `<div class="dice__top"><button class="btn btn--plain back" aria-label="Back to the common room">← Back</button></div>`;
const how = btn('quiet', 'How it works', 'aria-haspopup="dialog"');
const page = (pic, body) => `<main class="dice"><div class="dice__screen">${top}${pic}<section class="panel wood-board dice__panel" aria-label="Dice with Abu Sami"><div class="panel__head"><h1 class="panel__title">Dice with Abu Sami</h1></div>${body}</section></div></main>`;

// ---- the board's parts
const toggles = (o) => `<div class="dice__ways-to-hear">${btn('plain', ear + 'Hear again', o.deaf ? OFF : '')}${btn('quiet', o.words ? 'Hide words' : 'Show words')}${btn('quiet', o.morse ? 'In Arabic' : 'In Morse')}</div>`;
const numbers = ([a, b], morse) => (morse ? `<span class="dice__numbers">${signal(a)}${signal(b)}</span>` : `<span class="dice__numbers" lang="ar" dir="rtl"><span>${AR[a]}</span> <span>${AR[b]}</span></span>`);
const words = (o) => (o.words ? `<p class="dice__words">${o.hush ? '' : numbers(o.dice, o.morse)}${o.done ? `<span class="dice__meaning">${EN[o.dice[0]]}, ${EN[o.dice[1]]}</span>` : ''}</p>` : '');
const call = (o) => `<div class="dice__call"><p class="dice__said" role="status">${o.said}</p>${words(o)}${o.quiet ? '' : toggles(o)}</div>`;
const result = ([a, b], paid, stake) => `${flat(a)}${flat(b)}<span><b>${SUM[a + b]}. ${BETS.find(([id]) => id === betOf(a + b))[1]}.</b> ${paid ? `You get ${paid} gold.` : `You lose ${stake} gold.`}</span>`;
const row = (o) => `<h2 class="dice__label">Your bet</h2><div class="dice__row dice__bets" role="group" aria-label="Your bet">${BETS.map(([id, name]) => `<button class="btn btn--plain${o.bet === id ? ' is-mine' : ''}" aria-pressed="${o.bet === id}" ${o.locked && o.bet !== id ? OFF : ''}><b>${name}</b><span>${times(RULES.pays[id])}</span><span>${waysOf(id)} in 36</span>${o.bet === id ? '<span class="dice__mine">Your bet</span>' : ''}</button>`).join('')}</div>
<div class="dice__row dice__stakes" role="group" aria-label="Your stake, in gold">${RULES.stakes.map((n) => { const why = (o.why || {})[n]; return `<button class="btn btn--plain${o.stake === n ? ' is-mine' : ''}" aria-pressed="${o.stake === n}" aria-label="${n} gold${why ? `. ${why}` : ''}" ${why || (o.locked && o.stake !== n) ? OFF : ''}><span class="dice__coins">${coin}<b>${n}</b></span>${why ? `<span class="dice__why">${why}</span>` : ''}</button>`; }).join('')}</div>`;
const purse = (gold, left) => `<p class="dice__purse"><span class="dice__gold">${coin}<b>${gold}</b> gold</span>${left === undefined ? '' : `<span><b>${left}</b> of ${RULES.rounds} rounds left today</span>`}</p>`;
const average = `<div class="dice__foot"><p class="dice__average">On average, ${back} of every 100 gold come back.</p>${how}</div>`;
const play = (o) => call(o) + row(o) + btn(o.goKind || 'main', o.go, o.goOff ? OFF : '') + purse(o.gold, o.left) + average;
const shut = (title, text, go, kind, gold) => `<div class="dice__closed"><h2>${title}</h2>${text}</div>${btn(kind, go)}<div class="dice__foot">${purse(gold)}${how}</div>`;
const ASK = 'Choose a bet and a stake. Then Abu Sami throws, and calls the two dice.';
const OVER = { bet: 'over', stake: 10 }, TOMORROW = 'The table opens again tomorrow, once you’ve reached your daily goal.';
const meter = `<div class="dice__meter" role="img" aria-label="9 of 15 minutes today"><i style="width:60%"></i></div><p class="panel__note"><b>9 of 15 minutes</b> today</p>`;

const STATES = {
  loading: ['While the table is read', page(table(null), `<p class="dice__said" role="status">Setting the table…</p>`)],
  failed: ['The table couldn’t be read', page(table(null), `<div class="dice__closed"><p role="alert">The table couldn’t be read. Check your connection.</p></div>${btn('plain', 'Try again')}`)],
  choose: ['Before the first bet', page(table('cup'), play({ said: ASK, quiet: 1, go: 'Throw', goOff: 1, gold: 140, left: 8 }))],
  wait: ['Waiting for the call', page(table('cup'), play({ said: 'Abu Sami is calling the dice…', deaf: 1, locked: 1, ...OVER, go: 'Lift the cup', goOff: 1, gold: 140, left: 8 }))],
  called: ['Called, by ear', page(table('cup'), play({ said: 'Abu Sami has called the dice.', locked: 1, ...OVER, go: 'Lift the cup', gold: 140, left: 8 }))],
  words: ['Called, with the words', page(table('cup'), play({ said: 'Abu Sami calls:', words: 1, dice: [5, 3], locked: 1, ...OVER, go: 'Lift the cup', gold: 140, left: 8 }))],
  morse: ['Called in Morse', page(table('cup'), play({ said: 'Abu Sami taps:', words: 1, morse: 1, dice: [6, 1], locked: 1, ...OVER, go: 'Lift the cup', gold: 140, left: 8 }))],
  win: ['After a win', page(table('lifted', [5, 3]), play({ said: result([5, 3], 20, 10), words: 1, done: 1, dice: [5, 3], ...OVER, go: 'Throw again', gold: 150, left: 7 }))],
  loss: ['After a loss', page(table('lifted', [2, 4], true), play({ said: result([2, 4], 0, 10), words: 1, done: 1, dice: [2, 4], ...OVER, go: 'Throw again', gold: 130, left: 7 }))],
  seven: ['Seven, without the words', page(table('lifted', [6, 1]), play({ said: result([6, 1], 50, 10), bet: 'seven', stake: 10, go: 'Throw again', gold: 180, left: 6 }))],
  mute: ['The call couldn’t play', page(table('cup'), play({ said: 'The sound didn’t play, so here is the call in writing.', words: 1, dice: [5, 3], locked: 1, ...OVER, go: 'Lift the cup', gold: 140, left: 8 }))],
  lost: ['The answer got lost', page(table('cup'), play({ said: 'No answer came. Check your connection, then ask again. It is still the same throw, and it takes your gold only once.', quiet: 1, locked: 1, ...OVER, go: 'Ask again', gold: 140, left: 8 }))],
  refused: ['You also played in another window', page(table('cup'), play({ said: 'You also played in another window, so this bet wasn’t taken. The table is up to date now.', quiet: 1, ...OVER, go: 'Throw', gold: 120, left: 5 }))],
  poor: ['Too little gold for two stakes', page(table('cup'), play({ said: ASK, quiet: 1, why: { 10: 'Too little gold', 20: 'Too little gold' }, bet: 'under', stake: 5, go: 'Throw', gold: 8, left: 4 }))],
  broke: ['Too little gold for any stake', page(table('cup'), play({ said: 'You need 5 gold to play. You earn gold in your lessons.', quiet: 1, why: { 5: 'Too little gold', 10: 'Too little gold', 20: 'Too little gold' }, go: 'Go to a lesson', gold: 3, left: 4 }))],
  limit: ['Near the day’s limit of 60', page(table('cup'), play({ said: ASK, quiet: 1, why: { 20: 'Past today’s limit' }, ...OVER, go: 'Throw', gold: 95, left: 4 }))],
  last: ['After the tenth round', page(table('lifted', [3, 3], true), call({ said: result([3, 3], 0, 10), words: 1, done: 1, dice: [3, 3] }) + `<div class="dice__closed"><h2>That was today’s last round</h2><p>${TOMORROW}</p></div>${btn('plain', 'Back to the common room')}<div class="dice__foot">${purse(130)}${how}</div>`)],
  goal: ['Closed until today’s goal', page(table('closed'), shut('The dice table is closed', `<p>It opens once you reach today’s goal. Abu Sami is keeping a place for you.</p>${meter}`, 'Go to a lesson', 'main', 140))],
  today: ['Closed after ten rounds', page(table('today'), shut('Closed for today', `<p>You played your ten rounds, and Abu Sami has gone home. ${TOMORROW}</p>`, 'Back to the common room', 'plain', 120))],
  down: ['Closed: the next stake could pass 60 down', page(table('today'), shut('Closed for today', `<p>The table never costs you more than ${RULES.down} gold a day, and the next stake could. So Abu Sami has gone home. ${TOMORROW}</p>`, 'Back to the common room', 'plain', 80))],
};

// ---- How it works
const MARK = { under: ['#2E8FA3', '<path d="M15 5l5 5-5 5-5-5z"/>'], seven: ['#F3E6CE', '<circle cx="15" cy="10" r="4"/>'], over: ['#D8564A', '<path d="M8 6h14v3H8zM8 12h14v3H8z"/>'] };
const tile = (bet) => `<svg aria-hidden="true" viewBox="0 0 30 20"><rect x=".75" y=".75" width="28.5" height="18.5" fill="${MARK[bet][0]}" stroke="#1F110A" stroke-width="1.5"/><g fill="#1F110A">${MARK[bet][1]}</g></svg>`;
const nameOf = (bet) => BETS.find(([id]) => id === bet)[1];
const graph = `<ol class="dice-ways">${Object.entries(WAYS).map(([sum, n]) => `<li><span class="dice-ways__sum">${sum}<span class="visually-hidden">, ${nameOf(betOf(+sum)).toLowerCase()}: </span></span><span class="dice-ways__tiles">${tile(betOf(+sum)).repeat(n)}</span><span class="dice-ways__count">${n}<span class="visually-hidden"> of 36 ways</span></span></li>`).join('')}</ol>`;
const inAll = 36 * 10, outAll = waysOf('under') * 10 * RULES.pays.under;
const info = `${STATES.choose[1]}<div class="dialog" role="presentation"><div class="dialog__board wood-board" role="dialog" aria-modal="true" aria-labelledby="how"><p class="dialog__kicker">Dice with Abu Sami</p><h2 id="how" class="dialog__title">How it works</h2><div class="dice-info"><div class="dice-info__parts"><div>
<section class="dice-info__gold"><h3>Waymark gold only</h3><p>Never real money. You earn gold by learning. It can’t be bought, and it can’t be turned into money.</p></section>
<section><h3>A round</h3><ol><li>Choose a bet and a stake: ${RULES.stakes.slice(0, -1).join(', ')} or ${RULES.stakes.at(-1)} gold.</li><li>Abu Sami throws two dice under his cup and calls them, in Arabic or in Morse.</li><li>Lift the cup. The tops of the two dice, added up, are the throw.</li><li>If your bet was right, you get paid. If not, he keeps your stake.</li></ol></section>
<section><h3>What the bets pay</h3><ul class="dice-info__bets">${BETS.map(([id, name, sums]) => `<li><b>${tile(id)}${name}</b><span>A sum of ${sums}<br>${times(RULES.pays[id])}: bet 10, get ${10 * RULES.pays[id]}<br>${waysOf(id)} in 36, about ${Math.round((waysOf(id) * 100) / 36)}%</span></li>`).join('')}</ul><p class="panel__note">What you get includes your stake.</p></section>
</div><div>
<section><h3>The 36 ways two dice can fall</h3><p>Each tile is one way, at the sum it makes. Each way is as likely as any other.</p>${graph}</section>
<section><h3>What comes back</h3><p>On average, ${back} of every 100 gold come back, whichever bet you choose. Say you bet 10 gold 36 times, and every way came up once: you would put in ${inAll} gold and get ${outAll} back. The longer you play, the more it costs.</p></section>
<section><h3>Every throw is new</h3><p>The dice remember nothing. After five losses in a row, the next throw has the same chances as the first.</p></section>
<section><h3>The limits</h3><ul><li>The table opens once you reach today’s goal.</li><li>${RULES.rounds} rounds a day.</li><li>A day at the table never costs you more than ${RULES.down} gold.</li></ul></section>
<section><h3>How the throw is kept fair</h3><p>Waymark takes your stake first, and only then throws. Your bet, your gold and your earlier rounds change nothing. Once thrown, the dice stay as they are, even if you leave before the cup is lifted.</p></section>
</div></div></div><div class="dialog__foot"><button class="btn btn--main dialog__go">Back</button></div></div></div>`;
STATES.info = ['How it works', info];
module.exports = { STATES, css: ['dice.css'], dir: __dirname, extra: '@media (min-width: 63em) and (min-aspect-ratio: 5 / 4){.only-phone{display:none}}@media not ((min-width: 63em) and (min-aspect-ratio: 5 / 4)){.only-wide{display:none}}.dialog,.dialog *{animation:none!important}' };
