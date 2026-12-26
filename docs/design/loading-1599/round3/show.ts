// The page and the sheet Adam chooses from: the two he liked, drawn better, played at the slow phone's true times.
//   node --experimental-strip-types docs/design/loading-1599/round3/show.ts STILLS OUT
// STILLS is shoot.ts's folder. Writes OUT.html (one file, plays offline) and OUT.png.
import { readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { brotliCompressSync } from 'node:zlib';
import { chromium } from '@playwright/test';
import { fakeSession } from '../../../../tests/e2e/fake-supabase.ts';
import { database, packedCss, round2, serve, stylesOf } from '../serve.ts';

const [stills = '', out = ''] = process.argv.slice(2);
if (!out) throw new Error('Say where the stills are, and what to write');
const here = import.meta.dirname;

/** Medians of film.ts's rounds, in seconds: this build, on the slow phone. */
const SQUARE = 2.2;
const SETTLED = 4.2;
const AGAIN = { paint: 0.27, square: 0.44, settled: 1.2 };
const SAMPLES = {
  gates3: {
    name: 'Through the gate',
    old: 'gates',
    what: 'You stand at the city gate, the doors open a little more the longer it takes, and then you walk through into the square.',
    changes: [
      'The whole gate is there at once, in one picture, with its towers, lanterns and palms.',
      'The sign over the arch says Waymark.',
      'Behind the doors you see the real square, and the light falls on the road as they open.',
      'You walk in: the gate passes you, the doors swing wide, and the square comes closer until it stands in its place.',
      'Opened before that day? The doors stand open already, and it takes 0.2 seconds.',
    ],
    paint: 0.65,
  },
  drawing3: {
    name: 'The gold drawing',
    old: 'drawing',
    what: 'A gold pen draws the square on the dark wood, and then the paint fills in under the lines.',
    changes: [
      'Every line is drawn new, clean and whole, exactly on its painted edge: heavier in front, finer behind.',
      'The compass and its circle come first, then the road, then the places from near to far.',
      'The front has its lines too: the road, the greens, the trees and the front roofs.',
      'While you wait, lamps glow in the windows and a glint walks round the circle.',
      'The paint runs out from the compass, and the gold goes last. Opened before that day? The drawing is there at once.',
    ],
    paint: 0.63,
  },
};
const PAINT_OLD: Record<string, [paint: number, art: number]> = { gates: [0.66, 1], drawing: [0.57, 0] };

const data = (file: string) =>
  `data:image/${{ '.svg': 'svg+xml', '.avif': 'avif', '.jpg': 'jpeg' }[extname(file)]};base64,${readFileSync(file).toString('base64')}`;
const inlined = (css: string, dir: string) =>
  css.replace(/url\(["']?([\w-]+\.(?:svg|avif))["']?\)/g, (_, f: string) => `url(${data(join(dir, 'drawn', f))})`);
const br = (s: Buffer | string) => brotliCompressSync(s).length;
const parts = Object.fromEntries(
  Object.entries(SAMPLES).flatMap(([id, { old }]) => [id, old]).map((id) => {
    const dir = id.endsWith('3') ? here : round2;
    const html = readFileSync(join(dir, `${id}.html`), 'utf8');
    const css = packedCss(stylesOf(id)).toString();
    // The phone's pictures only: a phone doesn't fetch the wide ones.
    const art = [...new Set([...css.matchAll(/([\w-]+\.(?:svg|avif))/g)].map((m) => m[1] ?? ''))]
      .filter((f) => !f.includes('-wide'))
      .map((f) => readFileSync(join(dir, 'drawn', f)))
      .reduce((sum, f) => sum + Math.min(f.length, br(f)), 0);
    const kb = ((br(html) + br(css) + art) / 1000).toFixed(1);
    console.log(id, `page ${br(html)}, styles ${br(css)}, pictures ${art}: ${kb} kB`);
    return [id, { html, css: inlined(css, dir), kb }];
  }),
);

// The app itself, once it has everything: the end of every film.
const browser = await chromium.launch();
const stop = [await database(), await serve(4495, 'today')];
const jpg: Record<string, string> = {};
for (const [name, width, height, landed] of [
  ['phone', 412, 915, 'gates3-square'],
  ['computer', 1440, 900, 'gates3-computer-square'],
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

const card = ([id, s]: [string, (typeof SAMPLES)['gates3']], i: number) => `
<article data-id="${id}" data-old="${s.old}">
  <h2>${i + 1}. ${s.name}</h2>
  <p>${s.what}</p>
  <div class="pair"><figure class="old" hidden><figcaption>Last round</figcaption><div class="screen"><iframe title="${s.name}, last round, playing" tabindex="-1" scrolling="no"></iframe></div></figure>
  <figure><figcaption hidden>Now</figcaption><div class="screen"><iframe title="${s.name}, playing" tabindex="-1" scrolling="no"></iframe></div></figure></div>
  <div class="row"><button data-how="">First visit of the day</button><button class="plain" data-how="again">A repeat visit</button><button class="plain" data-how="late">If it takes too long</button><button class="plain beside" aria-pressed="false">Last round beside it</button><output>0.0 s</output></div>
  <h3>What is better</h3><ul>${s.changes.map((c) => `<li>${c}</li>`).join('')}</ul>
  <h3>On a slow phone</h3><p>First seen after ${s.paint.toFixed(2)} s. The square is ready after about ${SQUARE} s, as it is today, and opens in 0.4 s. Adds ${parts[id]?.kb} kB (last round ${parts[s.old]?.kb} kB).</p>
</article>`;

const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Two ways to open Waymark</title><style>
*{box-sizing:border-box}
body{margin:0;background:#2a1a10;color:#f9e9c4;font:1rem/1.5 system-ui,sans-serif}
header,main{max-width:1500px;margin:auto;padding:20px 16px}
h1{margin:0 0 8px;font-size:1.6rem;line-height:1.2;color:#f0b13c}h2{margin:0;font-size:1.2rem;color:#f0b13c}
p{margin:0 0 12px;max-width:70ch}
nav{position:sticky;top:0;z-index:5;background:#1f110a;border-block:2px solid #70482c}
nav div{display:flex;flex-wrap:wrap;gap:8px;max-width:1500px;margin:auto;padding:8px 16px}
button{min-height:44px;padding:8px 14px;border:2px solid #1f110a;border-radius:5px;background:#f0b13c;color:#24160e;font:700 .95rem system-ui,sans-serif;cursor:pointer}
button.plain:not([aria-pressed=true]),nav button[aria-pressed=false]{background:#5a3823;color:#f9e9c4}
button:focus-visible{outline:3px solid #fff3cf;outline-offset:2px}
main{display:grid;gap:36px;grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr))}
main.computer{grid-template-columns:repeat(auto-fit,minmax(min(100%,600px),1fr))}
article{min-width:0}[hidden]{display:none!important}
.pair{display:flex;gap:10px;justify-content:center}figure{margin:0;flex:1 1 0;min-width:0;max-width:420px}.computer figure{max-width:none}figcaption{text-align:center;font-weight:700}
@media(max-width:700px){.computer .pair{flex-direction:column}}
h3{margin:12px 0 2px;font-size:1rem;color:#f0b13c}ul{margin:0;padding-left:1.2em;max-width:70ch}
.screen{box-sizing:content-box;width:calc(100% - 8px);position:relative;overflow:hidden;max-width:412px;margin:0 auto;border:4px solid #120a05;border-radius:18px;background:#fff;aspect-ratio:412/915}
.computer .screen{max-width:none;border-radius:8px;aspect-ratio:1440/900}
iframe{position:absolute;left:0;top:0;border:0;transform-origin:0 0;pointer-events:none}
.row{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:12px 0}output{font-variant-numeric:tabular-nums;font-weight:700}
</style></head><body>
<header><h1>Two ways to open Waymark, drawn better</h1>
<p>Each one plays at the true speed of a slow phone, from tapping the link to the finished square. The white moment at the start is the phone waiting for the first answer. Today it stays white for 1 second and then plain brown until the square is there.</p></header>
<nav><div><button id="all">Play all</button><button id="phone" aria-pressed="true">Phone</button><button id="computer" aria-pressed="false">Computer</button></div></nav>
<main>${Object.entries(SAMPLES).map(card).join('')}</main>
<script>
const SAMPLES=${JSON.stringify(
  Object.fromEntries(
    Object.entries(SAMPLES).flatMap(([id, s]) => [
      [id, { ...parts[id], paint: s.paint, art: 0 }],
      [s.old, { ...parts[s.old], paint: PAINT_OLD[s.old]?.[0], art: PAINT_OLD[s.old]?.[1] }],
    ]),
  ),
).replaceAll('</', '<\\/')};
const AGAIN=${JSON.stringify(AGAIN)};
const JPG=${JSON.stringify(jpg)};
const SQUARE=${SQUARE},SETTLED=${SETTLED};
let kind='phone';
const cards=[...document.querySelectorAll('article')],timers=new Map();
function fit(a){const[w,h]=kind==='phone'?[412,915]:[1440,900];for(const f of a.querySelectorAll('iframe')){
 f.style.width=w+'px';f.style.height=h+'px';f.style.transform='scale('+f.parentElement.clientWidth/w+')'}}
// The film lives in the frame itself, so it needs nothing from this page once it has started.
function film(id,how){const late=how==='late',again=how==='again',s={...SAMPLES[id],...(again?{paint:AGAIN.paint,art:0}:{})},SQ=again?AGAIN.square:SQUARE,SE=again?AGAIN.settled:SETTLED;
 return '<!doctype html><html lang="en"'+' data-opening="square"'+(again?' data-again':'')+'><head><meta name="viewport" content="width=device-width"><style>'+s.css+
 'body{margin:0;background:#fff}#root .city__stage,#root .place-picture{position:fixed;inset:0}#root img,div>img{position:absolute;inset:0;width:100%;height:100%}#root img+img{opacity:0;transition:opacity .3s!important}#root .settled img+img{opacity:1}#root .bars{opacity:1;clip-path:'+(kind==='phone'?'polygon(0 0,100% 0,100% 11%,0 11%,0 85%,100% 85%,100% 100%,0 100%)':'polygon(0 0,18% 0,18% 9%,82% 9%,82% 0,100% 0,100% 9%,0 9%)')+'}.no-art .gate__wall{background-image:none!important}'+
 '</style></head><body><div id="root"></div><script>'+
 'const s='+JSON.stringify({html:s.html,paint:s.paint,art:s.art,a:JPG[kind+'-landed'],b:JPG[kind+'-settled'],late}).replaceAll('<','\\\\u003c')+';'+
 'const at=(t,f)=>setTimeout(f,t*1000),root=document.getElementById("root");ims=[s.a,s.b,s.a].map(u=>{const i=new Image();i.alt="";i.decoding="sync";i.src=u;i.decode();return i}),pre=document.createElement("div");pre.style="position:fixed;inset:0;opacity:.004";pre.append(...ims);document.body.prepend(pre);ims[2].className="bars";'+
 'const open=()=>{root.insertAdjacentHTML("afterend",s.html)};'+
 'if(s.late){open();document.getAnimations().forEach(a=>{if(!/out|swing|through|step|runs|nears/.test(a.animationName))a.currentTime=10300})}else{'+
 'at(s.paint,()=>{if(s.art)document.body.className="no-art";open()});if(s.art)at(s.art,()=>document.body.className="");'+
 'at('+SQ+',()=>{root.innerHTML="<div class=city><div class=city__stage><div class=\\'place-picture place-picture--in\\'></div></div></div>";root.querySelector(".place-picture").append(ims[0],ims[1]);root.firstChild.append(ims[2]);pre.remove()});'+
 'at('+SE+',()=>{root.querySelector(".place-picture").classList.add("settled");root.querySelector(".bars").remove()})}'+
 '<\\/script></body></html>'}
function play(a,how=''){a.dataset.seen=1;fit(a);clearInterval(timers.get(a));const o=a.querySelector('output'),end=(how==='again'?AGAIN.settled:SETTLED)+.4;
 const[old,now]=a.querySelectorAll('iframe'),beside=!old.closest('figure').hidden;
 now.onload=()=>{const t=performance.now();clearInterval(timers.get(a));if(how==='late'){o.textContent='after 10 s';return}
  timers.set(a,setInterval(()=>{const n=Math.min((performance.now()-t)/1000,end);o.textContent=n.toFixed(1)+' s';if(n>=end)clearInterval(timers.get(a))},100))};
 now.srcdoc=film(a.dataset.id,how);old.srcdoc=beside?film(a.dataset.old,how):''}
const all=()=>cards.forEach(a=>play(a));
document.getElementById('all').onclick=all;
for(const k of['phone','computer'])document.getElementById(k).onclick=()=>{kind=k;document.querySelector('main').className=k;
 for(const b of['phone','computer'])document.getElementById(b).setAttribute('aria-pressed',b===k);all()};
for(const a of cards){for(const b of a.querySelectorAll('[data-how]'))b.onclick=()=>play(a,b.dataset.how);
 const b=a.querySelector('.beside'),[old,now]=a.querySelectorAll('figure');
 b.onclick=()=>{old.hidden=!old.hidden;now.firstChild.hidden=old.hidden;b.setAttribute('aria-pressed',!old.hidden);play(a)}}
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
.r{display:flex;gap:14px}h3{margin:10px 0 4px;font-size:16px}figure{margin:0}img{display:block;height:480px;border:2px solid #120a05;border-radius:6px}figcaption{margin-top:3px;font-size:15px}</style>
<h1>Two ways to open Waymark, drawn better</h1>On a slow phone, and on a computer
${Object.entries(SAMPLES)
  .map(
    ([id, s], i) =>
      `<h2>${i + 1}. ${s.name} <small>${s.what}</small></h2>${[
        [s.old, 'Last round'],
        [id, 'Now'],
      ]
        .map(
          ([which, label]) => `<h3>${label}</h3><div class="r">${[
            ['early', '1.0 s'],
            ['mid', '1.8 s'],
            ['arrives', `${(SQUARE + 0.2).toFixed(1)} s, opening`],
            ['computer', 'Computer'],
          ]
            .map(([m, t]) => `<figure>${png(`${which}-${m}`)}<figcaption>${t}</figcaption></figure>`)
            .join('')}</div>`,
        )
        .join('')}`,
  )
  .join('')}`);
await sheet.screenshot({ path: `${out}.png`, fullPage: true });
await browser.close();
stop.forEach((s) => s());
process.exit(0);
