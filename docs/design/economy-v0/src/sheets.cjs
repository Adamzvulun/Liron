// node sheets.cjs: the pictures for Adam, put together from shots/ and pics/ (after shoot.cjs). Each is kept under 1 MB.
const fs=require('fs'),path=require('path'),{execFileSync}=require('child_process'),{chromium}=require('playwright'); const {RARE}=require('./pages.cjs');
const FONTS=process.env.FONTS||'../../../../node_modules/@fontsource'; const css=fs.readFileSync(path.join(__dirname,'style.css'),'utf8').replaceAll('FONTS',FONTS)+`
body{padding:28px;width:var(--w)}img{display:block}h1{font-size:40px}h1+p,.sub{font-size:22px;color:var(--soft);margin:2px 0 20px}.pair{display:flex;gap:24px;align-items:flex-start}figcaption{font:700 20px/1.3 Aleg;margin-bottom:8px}
.wares{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:22px 12px;text-align:center}.tight .wares{grid-template-columns:repeat(8,minmax(0,1fr))}.tight .wares .pic{height:120px}.tight .wares .pic img{max-width:84px;max-height:120px}.tight .wares b{font-size:21px}
.wares .pic{height:150px;display:flex;justify-content:center;align-items:flex-end;gap:10px;margin-bottom:8px}.wares .pic img{max-height:150px;max-width:140px;object-fit:contain}.wares b{font:400 24px/1.1 Rakkas;display:block}.wares span{font-size:19px;color:var(--soft)}
.letter{font:400 60px/1 Rakkas;color:var(--gold)}`;
const DICE={A:['The table from above','The bets are places on the wood. Your coins go on them.'],B:['Across from Abu Sami','A regular throws under his cup and calls the dice to you.'],C:['The inlaid board','All 36 ways the dice can fall are laid in the wood, so you see the odds.']};
const USE={A:'At home',B:'On the square',C:'At home, by day and after sunset'};
const shot=(n,w)=>`<img src="shots/${n}.png" style="width:${w}px">`, pic=(n,w)=>`<img src="pics/${n}.webp" style="width:${w}px">`, fig=(c,x)=>`<figure><figcaption>${c}</figcaption>${x}</figure>`;
const wares=k=>`<div class="wares">${RARE[k].list.map(([id,n,p])=>`<div><div class="pic">${pic('w-'+id,'').replace(' style="width:px"','')}${fs.existsSync(path.join(__dirname,'pics','w-'+id+'+on.webp'))?`<img src="pics/w-${id}+on.webp">`:''}</div><b>${n}</b><span>${p.toLocaleString('en-US')} gold</span></div>`).join('')}</div>`;
const use=(k,w)=>k==='A'?pic('house-A',w):k==='B'?[1,2,3].map(i=>pic('walk-'+i,(w-48)/3)).join(''):pic('house-C',(w-24)/2)+pic('house-Con',(w-24)/2);
const J={}; for(const k of 'ABC'){
 J['dice-'+k]=[1750,`<h1>${k}. ${DICE[k][0]}</h1><p>${DICE[k][1]}</p><div class="pair">${fig('Phone: the dice are called, still under the cup',shot(`dice-${k}-p`,390))}${fig('Computer: the cup is lifted',shot(`dice-${k}-w`,1280))}</div>`];
 J['rare-'+k]=[1750,`<h1>${k}. ${RARE[k].title}</h1><p>${RARE[k].kind}</p><div style="margin-bottom:26px">${fig(USE[k],`<div class="pair" style="justify-content:center;${k==='A'?'margin-top:-110px':''}">${use(k,k==='A'?1200:1694)}</div>`)}</div><div class="pair">${fig('At the Market, on a phone',shot(`rare-${k}-p`,390))}<div>${fig('At the Market, on a computer',shot(`rare-${k}-w`,1280))}<div style="margin-top:34px">${wares(k)}</div></div></div>`]; }
J['dice-states']=[1282,`<h1>B, in every state</h1><p>Across from Abu Sami, on a phone</p><div class="pair" style="flex-wrap:wrap;gap:28px 18px">${[['wait','Waiting for the call'],['morse','Called in Morse'],['win','After a win'],['loss','After a loss'],['closed','Closed until today’s goal'],['today','Closed for today']].map(([s,c])=>fig(c,shot('state-'+s,390))).join('')}</div>`];
J['dice-sheet']=[1400,`<h1>The dice table: three samples</h1><p>Played with Waymark gold only. Never real money.</p>`+[...'ABC'].map(k=>`<div style="margin-bottom:30px"><p class="sub" style="margin-bottom:8px;color:var(--cream)"><span class="letter">${k}</span> &nbsp;${DICE[k][0]}. ${DICE[k][1]}</p><div class="pair">${shot(`dice-${k}-p`,309)}${shot(`dice-${k}-w`,1010)}</div></div>`).join('')];
J['rare-sheet']=[1500,`<h1>Rare things: three sets</h1><p>Eight in each, from 1,000 to 3,000 gold, 14,000 for them all</p>`+[...'ABC'].map(k=>`<div style="margin-bottom:44px"><p class="sub" style="margin-bottom:8px;color:var(--cream)"><span class="letter">${k}</span> &nbsp;${RARE[k].title}. ${RARE[k].kind}</p>${k==='A'?`<div class="pair" style="align-items:center">${pic('house-A',760)}<div style="flex:1">${wares(k)}</div></div>`:`<div class="pair" style="margin-bottom:18px">${use(k,1444)}</div><div class="tight">${wares(k)}</div>`}</div>`).join('')];
(async()=>{ const br=await chromium.launch(), only=process.argv.slice(2), tmp=path.join(__dirname,'.sheet.html');
 for(const [n,[w,html]] of Object.entries(J)){ if(only.length&&!only.includes(n)) continue; fs.writeFileSync(tmp,`<!doctype html><meta charset="utf-8"><style>:root{--w:${w}px}${css}</style>${html}`);
  const p=await br.newPage({viewport:{width:w,height:600},deviceScaleFactor:2}); await p.goto('file://'+tmp); await p.evaluate(()=>document.fonts.ready); await p.waitForTimeout(200); const png=path.join(__dirname,'.sheet.png'); await p.screenshot({path:png,fullPage:true}); await p.close();
  // the best quality that stays under 1 MB; a very tall sheet is made a little smaller first, so its words stay sharp
  console.log(n,execFileSync('python3',['-c',`import sys,os
from PIL import Image
im=Image.open(sys.argv[1]).convert('RGB'); s=1
while True:
    j=im if s==1 else im.resize((round(im.width*s),round(im.height*s)),Image.LANCZOS)
    for q in(88,84,80,76,72,68):
        j.save(sys.argv[2],quality=q,optimize=True,progressive=True)
        if os.path.getsize(sys.argv[2])<990000: print(j.size,q,os.path.getsize(sys.argv[2])//1000,'KB'); sys.exit()
    s-=.1`,png,path.join(__dirname,'..',n+'.jpg')]).toString().trim()); fs.rmSync(png); }
 fs.rmSync(tmp,{force:true}); await br.close(); })();
