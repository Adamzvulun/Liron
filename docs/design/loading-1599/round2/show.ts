// The page and the sheet Adam chooses from: the five samples played at the slow phone's true times.
//   node --experimental-strip-types docs/design/loading-1599/round2/show.ts STILLS OUT
// STILLS is shoot.ts's folder. Writes OUT.html (one file, plays offline) and OUT.png.
import { readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { brotliCompressSync } from 'node:zlib';
import { chromium } from '@playwright/test';
import { fakeSession } from '../../../../tests/e2e/fake-supabase.ts';
import { database, packedCss, ROUND2, serve, stylesOf } from '../serve.ts';

const [stills = '', out = ''] = process.argv.slice(2);
if (!out) throw new Error('Say where the stills are, and what to write');
const here = import.meta.dirname;

type Sample = {
  name: string;
  what: string;
  pro: string;
  con: string;
  other: string;
  /** Seconds on the slow phone, the middle of film.ts's rounds; `art` is when a picture file is in. */
  paint: number;
  art?: number;
  leave: number;
};
/** Today's build in the same rounds, and when the next step's bar comes. */
const SQUARE = 2.4;
const SETTLED = 4.3;
const SAMPLES: Record<string, Sample> = {
  gates: {
    name: 'Through the gate',
    what: 'You stand at the city gate, the doors open a little more the longer it takes, and then you walk through into the square.',
    pro: 'It shows what the words say. Nobody can take it for a broken page, and it is the gate you already see when you sign in.',
    con: 'The wall comes in 0.3 seconds after the doors on a slow phone, and you see the gate on every visit.',
    other: 'Sign-in: the same gate, which turns into the sign-in page’s own. A lesson: the same gate, then you walk into the lesson.',
    paint: 0.66,
    art: 1,
    leave: 0.4,
  },
  drawing: {
    name: 'The gold drawing',
    what: 'A gold pen draws the square on the dark wood, line by line, and then the painting fills in under the lines.',
    pro: 'The calmest way in: every line lies where the painted one will be, so nothing jumps. It carries the Waymark name.',
    con: 'It is the least playful of the five, and on a very slow phone the drawing is done before the square is there.',
    other: 'Everywhere: the same drawing, which fades into the page.',
    paint: 0.57,
    leave: 0.4,
  },
  night: {
    name: 'Night to morning',
    what: 'The square lies dark, its windows light up one after another, and when it is ready the day breaks.',
    pro: 'The warmest of the five, and the lights coming on show that something is happening. The whole picture is there at once.',
    con: 'It starts dark, and it is the heaviest of the five. In the first moment it is close to the brown screen of today.',
    other: 'Everywhere: the same night, which fades into the page.',
    paint: 0.58,
    leave: 0.4,
  },
  signs: {
    name: 'The signs go up',
    what: 'The square starts out of focus, the real buttons and bars are already in place, and each building turns sharp and gets its sign.',
    pro: 'It feels the fastest: you see where everything will be, and almost nothing moves when the square is there.',
    con: 'The buttons look ready but do nothing for the first 2 seconds. It has to be redrawn whenever the square changes.',
    other: 'Sign-in and lessons: the soft square and its buildings, without the bars and signs.',
    paint: 0.7,
    leave: 0.3,
  },
  compass: {
    name: 'The compass',
    what: 'The compass from the middle of the square turns and looks for north, then tilts and lands on the real one.',
    pro: 'By far the lightest, under 3 kB. It works the same for every page, and the landing is a nice surprise.',
    con: 'You don’t see the city until the end, and a turning compass is closest to the usual loading sign.',
    other: 'Everywhere: the same compass, which fades into the page.',
    paint: 0.56,
    leave: 0.4,
  },
};

const data = (file: string) =>
  `data:image/${{ '.svg': 'svg+xml', '.avif': 'avif', '.jpg': 'jpeg' }[extname(file)]};base64,${readFileSync(file).toString('base64')}`;
const inlined = (css: string) =>
  css.replace(/url\(["']?([\w-]+\.(?:svg|avif))["']?\)/g, (_, f: string) => `url(${data(join(here, 'drawn', f))})`);
const br = (s: Buffer | string) => brotliCompressSync(s).length;
const parts = Object.fromEntries(
  Object.keys(SAMPLES).map((id) => {
    const html = readFileSync(join(here, `${id}.html`), 'utf8');
    const css = packedCss(stylesOf(id)).toString();
    // The phone's pictures only: a phone doesn't fetch the wide ones.
    const art = [...new Set([...css.matchAll(/([\w-]+\.(?:svg|avif))/g)].map((m) => m[1] ?? ''))]
      .filter((f) => !f.includes('-wide'))
      .map((f) => readFileSync(join(here, 'drawn', f)))
      .reduce((sum, f) => sum + Math.min(f.length, br(f)), 0);
    const kb = ((br(html) + br(css) + art) / 1000).toFixed(1);
    console.log(id, `page ${br(html)}, styles ${br(css)}, pictures ${art}: ${kb} kB`);
    return [id, { html, css: inlined(css), kb }];
  }),
);

// The app itself, once it has everything: the end of every film.
const browser = await chromium.launch();
const stop = [await database(), await serve(4495, 'today')];
const jpg: Record<string, string> = {};
for (const [name, width, height, landed] of [
  ['phone', 412, 915, 'gates-square'],
  ['computer', 1440, 900, 'gates-computer-square'],
] as const) {
  const deviceScaleFactor = name === 'phone' ? 2 : 1;
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor, ignoreHTTPSErrors: true });
  await page.addInitScript((session) => {
    localStorage.setItem('sb-127-auth-token', JSON.stringify(session));
    localStorage.setItem('waymark:first-page-closed', '1');
  }, fakeSession());
  await page.goto('https://localhost:4495/');
  await page.locator('.city__stage .place-picture--in').waitFor();
  await page.waitForTimeout(3500);
  const shot = async (key: string) => {
    jpg[key] = `data:image/jpeg;base64,${(await page.screenshot({ type: 'jpeg', quality: 78 })).toString('base64')}`;
  };
  await shot(`${name}-settled`);
  await page.goto('about:blank');
  await page.setContent(
    `<style>body{margin:0}img{width:100vw;height:100vh;display:block}</style><img src="data:image/png;base64,${readFileSync(join(stills, `${landed}.png`)).toString('base64')}">`,
  );
  await shot(`${name}-landed`);
}

const card = ([id, s]: [string, Sample], i: number) => `
<article data-id="${id}">
  <h2>${i + 1}. ${s.name}</h2>
  <p class="what">${s.what}</p>
  <div class="screen"><iframe title="${s.name}, playing" tabindex="-1" scrolling="no"></iframe></div>
  <div class="row"><button class="play">Play again</button><button class="late plain">If it takes too long</button><output>0.0 s</output></div>
  <dl><dt>For</dt><dd>${s.pro}</dd><dt>Against</dt><dd>${s.con}</dd><dt>On other pages</dt><dd>${s.other}</dd>
  <dt>On a slow phone</dt><dd>First seen after ${s.paint.toFixed(2)} s. The square is ready after about ${SQUARE} s, as it is today, and opens in ${s.leave} s. Adds ${parts[id]?.kb} kB.</dd></dl>
</article>`;

const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Five ways to open Waymark</title><style>
*{box-sizing:border-box}
body{margin:0;background:#2a1a10;color:#f9e9c4;font:1rem/1.5 system-ui,sans-serif}
header,main{max-width:1500px;margin:auto;padding:20px 16px}
h1{margin:0 0 8px;font-size:1.6rem;line-height:1.2;color:#f0b13c}h2{margin:0;font-size:1.2rem;color:#f0b13c}
p{margin:0 0 12px;max-width:70ch}
nav{position:sticky;top:0;z-index:5;background:#1f110a;border-block:2px solid #70482c}
nav div{display:flex;flex-wrap:wrap;gap:8px;max-width:1500px;margin:auto;padding:8px 16px}
button{min-height:44px;padding:8px 14px;border:2px solid #1f110a;border-radius:5px;background:#f0b13c;color:#24160e;font:700 .95rem system-ui,sans-serif;cursor:pointer}
button.plain,nav button[aria-pressed=false]{background:#5a3823;color:#f9e9c4}
button:focus-visible{outline:3px solid #fff3cf;outline-offset:2px}
main{display:grid;gap:28px 20px;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))}
main.computer{grid-template-columns:repeat(auto-fit,minmax(min(100%,560px),1fr))}
article{min-width:0}.what{margin:4px 0 12px}
@media(min-width:1210px){main:not(.computer) .what{min-height:10.5em}}
.screen{box-sizing:content-box;width:calc(100% - 8px);position:relative;overflow:hidden;max-width:412px;margin:0 auto;border:4px solid #120a05;border-radius:18px;background:#fff;aspect-ratio:412/915}
.computer .screen{max-width:none;border-radius:8px;aspect-ratio:1440/900}
iframe{position:absolute;left:0;top:0;border:0;transform-origin:0 0;pointer-events:none}
.row{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:12px 0}output{font-variant-numeric:tabular-nums;font-weight:700}
dl{margin:0}dt{font-weight:700;color:#f0b13c}dd{margin:0 0 8px}
</style></head><body>
<header><h1>Five ways to open Waymark</h1>
<p>Each one plays at the true speed of a slow phone, from tapping the link to the finished square. The white moment at the start is the phone waiting for the first answer. Today it stays white for 1 second and then plain brown until the square is there.</p></header>
<nav><div><button id="all">Play all</button><button id="phone" aria-pressed="true">Phone</button><button id="computer" aria-pressed="false">Computer</button></div></nav>
<main>${Object.entries(SAMPLES).map(card).join('')}</main>
<script>
const SAMPLES=${JSON.stringify(Object.fromEntries(Object.entries(SAMPLES).map(([id, s]) => [id, { ...parts[id], paint: s.paint, art: s.art ?? 0 }]))).replaceAll('</', '<\\/')};
const JPG=${JSON.stringify(jpg)};
const SQUARE=${SQUARE},SETTLED=${SETTLED};
let kind='phone';
const cards=[...document.querySelectorAll('article')],timers=new Map();
function fit(a){const f=a.querySelector('iframe'),[w,h]=kind==='phone'?[412,915]:[1440,900];
 f.style.width=w+'px';f.style.height=h+'px';f.style.transform='scale('+f.parentElement.clientWidth/w+')'}
// The film lives in the frame itself, so it needs nothing from this page once it has started.
function film(id,late){const s=SAMPLES[id];
 return '<!doctype html><html lang="en"'+' data-opening="square"><head><meta name="viewport" content="width=device-width"><style>'+s.css+
 'body{margin:0;background:#fff}#root .place-picture{position:fixed;inset:0}#root img{position:absolute;inset:0;width:100%;height:100%}#root img+img{opacity:0;transition:opacity .3s!important}#root .settled img+img{opacity:1}.no-art .gate__wall{background-image:none!important}'+
 '</style></head><body><div id="root"></div><script>'+
 'const s='+JSON.stringify({html:s.html,paint:s.paint,art:s.art,a:JPG[kind+'-landed'],b:JPG[kind+'-settled'],late}).replaceAll('<','\\\\u003c')+';'+
 'const at=(t,f)=>setTimeout(f,t*1000),root=document.getElementById("root");for(const u of[s.a,s.b])new Image().src=u;'+
 'const open=()=>{root.insertAdjacentHTML("afterend",s.html)};'+
 'if(s.late){open();document.getAnimations().forEach(a=>{if(!/out|swing|through|lands|north/.test(a.animationName))a.currentTime=10300})}else{'+
 'at(s.paint,()=>{if(s.art)document.body.className="no-art";open()});if(s.art)at(s.art,()=>document.body.className="");'+
 'at('+SQUARE+',()=>{root.innerHTML="<div class=city><div class=\\'place-picture place-picture--in\\'><img alt=\\'\\' src="+s.a+"><img alt=\\'\\' src="+s.b+"></div></div>"});'+
 'at('+SETTLED+',()=>root.querySelector(".place-picture").classList.add("settled"))}'+
 '<\\/script></body></html>'}
function play(a,late){a.dataset.seen=1;fit(a);clearInterval(timers.get(a));const f=a.querySelector('iframe'),o=a.querySelector('output');
 f.onload=()=>{const t=performance.now();clearInterval(timers.get(a));if(late){o.textContent='after 10 s';return}
  timers.set(a,setInterval(()=>{const n=Math.min((performance.now()-t)/1000,SETTLED+.4);o.textContent=n.toFixed(1)+' s';if(n>SETTLED+.3)clearInterval(timers.get(a))},100))};
 f.srcdoc=film(a.dataset.id,late)}
const all=()=>cards.forEach(a=>play(a));
document.getElementById('all').onclick=all;
for(const k of['phone','computer'])document.getElementById(k).onclick=()=>{kind=k;document.querySelector('main').className=k;
 for(const b of['phone','computer'])document.getElementById(b).setAttribute('aria-pressed',b===k);all()};
for(const a of cards){a.querySelector('.play').onclick=()=>play(a);a.querySelector('.late').onclick=()=>play(a,true)}
addEventListener('resize',()=>cards.forEach(fit));
// Each plays by itself the first time you scroll to it.
const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting&&!e.target.closest('article').dataset.seen)play(e.target.closest('article'))}),{threshold:.35});
cards.forEach(a=>{fit(a);io.observe(a.querySelector('.screen'))});
</script></body></html>`;
writeFileSync(`${out}.html`, page);
console.log('html', (page.length / 1e6).toFixed(2), 'MB');

const png = (name: string) =>
  `<img src="data:image/png;base64,${readFileSync(join(stills, `${name}.png`)).toString('base64')}">`;
const sheet = await browser.newPage({ viewport: { width: 1560, height: 900 }, deviceScaleFactor: 2 });
await sheet.setContent(`<style>body{margin:0;padding:20px;background:#2a1a10;color:#f9e9c4;font:17px/1.4 system-ui}
h1{margin:0 0 4px;color:#f0b13c;font-size:26px}h2{margin:22px 0 8px;font-size:20px;color:#f0b13c}h2 small{color:#f9e9c4;font-weight:400;font-size:16px}
.r{display:flex;gap:14px}figure{margin:0}img{display:block;height:480px;border:2px solid #120a05;border-radius:6px}figcaption{margin-top:3px;font-size:15px}</style>
<h1>Five ways to open Waymark</h1>On a slow phone, and on a computer
${Object.entries(SAMPLES)
  .map(
    ([id, s], i) => `<h2>${i + 1}. ${s.name} <small>${s.what}</small></h2><div class="r">${[
      ['early', `${(s.paint + 0.35).toFixed(1)} s`],
      ['mid', '1.8 s'],
      ['arrives', `${SQUARE + 0.2} s, opening`],
      ['computer', 'Computer'],
    ]
      .map(([m, t]) => `<figure>${png(`${id}-${m}`)}<figcaption>${t}</figcaption></figure>`)
      .join('')}</div>`,
  )
  .join('')}`);
await sheet.screenshot({ path: `${out}.png`, fullPage: true });
await browser.close();
stop.forEach((s) => s());
process.exit(0);
