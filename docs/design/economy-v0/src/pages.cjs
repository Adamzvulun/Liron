// The samples' screens, as pages. shoot.cjs takes their pictures. Words on the wood are real text laid over the drawing.
const fs=require('fs'),path=require('path');
const S=n=>JSON.parse(fs.readFileSync(path.join(__dirname,'pics',n+'.json')));
const pc=([x,y,w,h])=>`left:${x*100}%;top:${y*100}%;width:${w*100}%;height:${h*100}%`;
const coin='<svg aria-hidden="true" width="1.25em" height="1.25em" viewBox="0 0 20 20"><circle cx="10" cy="10" r="8" fill="#e8a93a" stroke="#24160e" stroke-width="2.5"/><path d="M10 6v8" stroke="#24160e" stroke-width="2"/></svg>';
const ear='<svg aria-hidden="true" width="1.1em" height="1.1em" viewBox="0 0 20 20" fill="currentColor"><path d="M2 7h4l5-4v14l-5-4H2z"/><path d="M14 6.500q2.500 3.500 0 7M16.500 4q4 6 0 12" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round"/></svg>';
const btn=(kind,words,x='')=>`<button class="btn btn--${kind}" ${x}>${words}</button>`;
const back=(w='Back')=>`<a class="btn btn--plain back" href="#"${w==='Back'?' aria-label="Back to the common room"':''}><svg aria-hidden="true" width="9" height="15" viewBox="0 0 9 15"><path d="M8 1L2 7.500L8 14" fill="none" stroke="currentColor" stroke-width="2.500"/></svg>${w}</a>`;
const GOLD_ONLY='Played with Waymark gold only. <span>Never real money.</span>';
const pip={1:[4],2:[0,8],3:[0,4,8],4:[0,2,6,8],5:[0,2,4,6,8],6:[0,2,3,5,6,8]};
const die=n=>`<svg class="die" role="img" aria-label="${n}" viewBox="0 0 30 30"><rect x="1.500" y="1.500" width="27" height="27" rx="4" fill="#F3E6CE" stroke="#1F110A" stroke-width="2"/>${pip[n].map(i=>`<circle cx="${7+8*(i%3)}" cy="${7+8*Math.floor(i/3)}" r="2.600" fill="#2A1810"/>`).join('')}</svg>`;
const BETS=[['under','Under 7','Pays double','15 in 36'],['seven','Exactly 7','Pays 5 times','6 in 36'],['over','Over 7','Pays double','15 in 36']];
const morse=c=>`<svg class="morse" role="img" aria-label="${[...c].map(x=>x==='.'?'dot':'dash').join(' ')}" height="10" width="${[...c].reduce((a,x)=>a+(x==='.'?15:29),-5)}">${(()=>{let x=0;return [...c].map(k=>{const w=k==='.'?10:24,r=`<rect x="${x}" width="${w}" height="10" rx="5" fill="#f9e9c4"/>`;x+=w+5;return r}).join('')})()}</svg>`;
const CALL={ar:'خمْسة وتلاتة',en:'five and three'};
const stage=(pic,inner,cls='')=>`<div class="stage ${cls}"><img src="pics/${pic}.webp" alt="">${inner}</div>`;
const bet=(b,pos,on,off)=>`<button class="place ${on?'on':''}" aria-pressed="${on}" ${off?'aria-disabled="true"':''} ${pos?`style="${pc(pos)}"`:''}><b>${b[1]}</b><span>${b[2]}</span><span>${b[3]}</span>${on&&!pos?'<i>Your bet</i>':''}</button>`;
const stake=(n,pos,on)=>`<button class="stake ${on?'on':''}" aria-pressed="${on}" ${pos?`style="${pc(pos)}"`:''}>${pos?'':coin}<b>${n}</b>${pos?' gold':''}</button>`;
const hud=(gold,left)=>`<div class="hud"><span>${coin}<b>${gold}</b> gold</span><span><b>${left}</b> of 10 rounds left today</span></div>`;
const callRow=(shown,o={})=>`<div class="call"><p class="said"><span>${o.who||'Called'}:</span> ${o.morse?morse('.....')+morse('...--'):`<span lang="ar" dir="rtl">${CALL.ar}</span>`}${shown?` <em>${CALL.en}</em>`:''}</p><div class="row">${btn('plain',ear+'Hear again')}${btn('quiet','Hide words')}${btn('quiet',o.morse?'In Arabic':'In Morse')}</div></div>`;
const AVG='On average, 83 of every 100 gold come back.';
const WON=`<p class="result" role="status">${die(5)}${die(3)}<span><b>Eight. Over 7.</b> You get 20 gold.</span></p>`;

function A(v){ const w=v==='w', s=S(w?'a-w':'a-p');
 const on=BETS.map((b,i)=>bet(b,s[b[0]],i===2)).join('')+[5,10,20].map((n,i)=>stake(n,s['stake'+i],i===1)).join('')+`<p class="gold" style="${pc(s.gold)}">${GOLD_ONLY}</p>`;
 if(w) return `<main class="scr wide A">${stage('a-w',on)}<div class="top">${back()}</div><section class="bar wood">${callRow(true)}<div class="mid">${WON}<p class="soft">${AVG}</p></div><div class="end">${hud(150,6)}${btn('main','Throw again')}</div></section></main>`;
 return `<main class="scr phone A">${stage('a-p',on+`<div class="over wood" style="left:5%;width:90%;top:26.2%">${callRow(false)}</div>`)}<div class="top">${back()}</div><section class="bar wood">${hud(130,7)}${btn('main','Lift the cup')}<p class="soft">${AVG}</p></section></main>`; }

function C(v){ const w=v==='w', s=S(w?'c-w':'c-p'); const [x0,dx,y]=s.col;
 const nums=Array.from({length:11},(_,i)=>`<span class="num ${w&&i===6?'hit':''}" style="left:${(x0+dx*i)*100}%;top:${(s.numbers[1]+s.numbers[3]/2)*100}%">${i+2}</span>`).join('');
 const on=BETS.map((b,i)=>bet(b,s[b[0]],i===2)).join('')+[5,10,20].map((n,i)=>stake(n,s['stake'+i],i===1)).join('')+nums+`<p class="gold" style="${pc(s.gold)}">${GOLD_ONLY}</p><p class="ways" style="left:${w?53.4:10.5}%;top:${w?16.6:33.6}%;width:${w?17:24}%">36 ways the dice can fall</p>`;
 if(w) return `<main class="scr wide C">${stage('c-w',on)}<div class="top">${back()}</div><section class="bar wood">${callRow(true)}<div class="mid">${WON}<p class="soft">${AVG}</p></div><div class="end">${hud(150,6)}${btn('main','Throw again')}</div></section></main>`;
 return `<main class="scr phone C">${stage('c-p',on+`<div class="over" style="left:45%;width:47.5%;top:5.6%">${callRow(false)}</div>`)}<div class="top">${back()}</div><section class="bar wood">${hud(130,7)}${btn('main','Lift the cup')}<p class="soft">${AVG}</p></section></main>`; }

const ROW=`<div class="row">${btn('plain',ear+'Hear again')}${btn('quiet','Hide words')}${btn('quiet','In Morse')}</div>`;
const B_STATES={
 cup:{pic:'b-p',gold:130,left:7,say:callRow(false,{who:'Abu Sami calls'}),go:'Lift the cup'},
 morse:{pic:'b-p',gold:130,left:7,say:callRow(false,{who:'Abu Sami taps',morse:1}),go:'Lift the cup'},
 wait:{pic:'b-p',gold:130,left:7,say:`<div class="call"><p class="said">Abu Sami is calling the dice…</p><div class="row">${btn('plain',ear+'Hear again','aria-disabled="true"')}${btn('quiet','Show words')}${btn('quiet','In Morse')}</div></div>`,go:'Lift the cup',off:1},
 win:{pic:'b-win',gold:150,left:6,say:`<div class="call">${WON}<p class="said"><span lang="ar" dir="rtl">${CALL.ar}</span> <em>${CALL.en}</em></p>${ROW}</div>`,go:'Throw again'},
 loss:{pic:'b-loss',gold:130,left:6,say:`<div class="call"><p class="result" role="status">${die(2)}${die(4)}<span><b>Six. Under 7.</b> You lose 10 gold.</span></p><p class="said"><span lang="ar" dir="rtl">تْنيْن وأرْبعة</span> <em>two and four</em></p>${ROW}</div>`,go:'Throw again'},
 closed:{pic:'b-closed',closed:`<h1>The dice table is closed</h1><p>It opens once you reach today’s goal. Abu Sami is keeping a place for you.</p><div class="meter" role="img" aria-label="9 of 15 minutes today"><i style="width:60%"></i></div><p class="soft"><b>9 of 15 minutes</b> today</p>`,go:'Go to a lesson',gold:140},
 today:{pic:'b-today',closed:`<h1>Closed for today</h1><p>You played your ten rounds, and Abu Sami has gone home. The table opens again tomorrow, once you’ve reached your daily goal.</p><p class="soft">It also closes before you can be down more than 60 gold in a day.</p>`,go:'Back to the common room',gold:120,plain:1}};
function B(v){
 if(v==='w'){ const s=S('b-w'); return `<main class="scr wide B">${stage('b-w',`<p class="gold" style="${pc(s.gold)}">${GOLD_ONLY}</p>`)}<div class="top">${back()}</div><section class="panel wood"><h1>Dice with Abu Sami</h1>${B_STATES.win.say}<h2>Your bet</h2><div class="bets">${BETS.map((b,i)=>bet(b,null,i===2)).join('')}</div><div class="bets">${[5,10,20].map((n,i)=>stake(n,null,i===1)).join('')}</div>${btn('main','Throw again')}${hud(150,6)}<p class="soft">${AVG}</p></section></main>`; }
 const t=B_STATES[v==='p'?'cup':v], s=S(t.pic);
 const body=t.closed?`<div class="shut">${t.closed}</div>${btn(t.plain?'plain':'main',t.go)}<div class="hud"><span>${coin}<b>${t.gold}</b> gold</span></div>`
  :`${t.say}<div class="bets">${BETS.map((b,i)=>bet(b,null,i===2)).join('')}</div><div class="bets">${[5,10,20].map((n,i)=>stake(n,null,i===1)).join('')}</div>${btn('main',t.go,t.off?'aria-disabled="true"':'')}${hud(t.gold,t.left)}<p class="soft">${AVG}</p>`;
 return `<main class="scr phone B">${stage(t.pic,`<p class="gold" style="${pc(s.gold)}">${GOLD_ONLY}</p>`)}<div class="top">${back()}</div><section class="panel wood">${body}</section></main>`; }

const RARE={
 A:{title:'Grand furniture',kind:'Your house becomes another house.',try:'See it at home',list:[['fountain','Courtyard fountain',3000,'Cool water under your own roof.'],['canopy','Canopy bed',2500,'Curtains, and a cloth of stars.'],['divan','Long divan',2000,'Room for a whole evening of friends.'],['pearl','Pearl cabinet',1800,'Inlaid with mother-of-pearl.'],['lamptree','Lamp tree',1500,'Seven lamps of colored glass.'],['screen','Carved screen',1200,'Turned wood, as light as lace.'],['lemon','Lemon tree',1000,'Fruit all year, in a tiled pot.'],['loom','Standing loom',1000,'A rug, half woven on it.']]},
 B:{title:'What friends notice',kind:'On you and beside you, out on the square.',try:'See it with you',list:[['horse','Gray mare',3000,'Walks beside you on the square.'],['thobe','Embroidered thobe',2500,'Stitched by hand, a winter’s work.'],['gazelle','Gazelle',2000,'Follows you, a little shy.'],['starcoat','Star coat',1800,'The night sky in gold thread.'],['radiopack','Field radio',1500,'Worn on your back, its dial lit.'],['peacock','Peacock',1200,'Opens his tail when a friend is near.'],['parasol','Tasseled parasol',1000,'Seen from across the square.'],['drum','Inlaid drum',1000,'Carried in your arms.']]},
 C:{title:'Things that do something',kind:'They move when touched, or as the hours change.',try:'See it at home',list:[['orrery','Brass sky clock',3000,'Its planets turn with the real hours.'],['railway','Little railway',2500,'Touch it, and the train goes round.'],['shadow','Shadow theater',2000,'After sunset it lights up and plays.'],['gramophone','Gramophone',1800,'Plays the songs you have learned.'],['telegraph','Telegraph table',1500,'Taps a friend’s name when they visit.'],['telescope','Telescope',1200,'Shows tonight’s real moon.'],['moonflower','Moonflower',1000,'Opens after sunset, closes at dawn.'],['songbird','Clockwork songbird',1000,'Touch it, and it sings.']]}};
const num=n=>n.toLocaleString('en-US');
function market(k,v){ const r=RARE[k],w=v==='w',purse=1060;
 const li=r.list.map(([id,n,p,t])=>{const ok=p<=purse; return `<li><img src="pics/w-${id}.webp" alt=""><div class="words"><b>${n}</b><span>${t}</span></div><div class="price">${btn(ok?'main':'off',coin+num(p),ok?`aria-label="Buy ${n}, ${num(p)} gold"`:'aria-disabled="true"')}<small>${ok?'':num(p-purse)+' more gold'}</small></div><a class="btn btn--quiet more" href="#">${r.try}</a></li>`}).join('');
 return `<main class="scr mk ${w?'wide':'phone'}"><img class="bg" src="../../../../src/assets/places/market-${w?1920:780}.avif" alt=""><div class="top">${back('Square')}</div><section class="panel wood"><header><div><h1>Rare things</h1><p class="soft">Always here. Save up for the one you want.</p></div><span class="purse">${coin}<b>${num(purse)}</b></span></header><ul>${li}</ul></section></main>`; }
module.exports={A,B,C,market,RARE};
