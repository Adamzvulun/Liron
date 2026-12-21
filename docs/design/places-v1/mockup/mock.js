const q=new URLSearchParams(location.search),at=q.get('at')||'khan',W=innerWidth,H=innerHeight,ph=W<600,$=(s)=>document.getElementById(s);
const scene=$('scene'),ui=$('ui'),INK='#24160E',ns='http://www.w3.org/2000/svg';
// ---- backgrounds: stage pixels, 1920 wide; `s` px per stage px, `cx` the stage x in the middle, `y0` the stage y at the top
const bg=(markup,s,cx,y0)=>{const e=document.createElementNS(ns,'svg');e.setAttribute('class','bg');e.setAttribute('viewBox',`${cx-W/2/s} ${y0} ${W/s} ${H/s}`);e.innerHTML=markup;scene.append(e);return e};
const rays=(y1,y2,color,w=3,n=22,vx=960,vy=520)=>{let o='';for(let i=-n;i<=n;i++){const a=i*130;const X=y=>vx+a*(y-vy)/300;o+=`<path d="M${X(y1)} ${y1} L${X(y2)} ${y2}" stroke="${color}" stroke-width="${w}"/>`}return o};
const OUT=(w=4)=>`stroke="${INK}" stroke-width="${w}" stroke-linejoin="round"`;
const boards=(y,h,a,b)=>`<defs><linearGradient id="fl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect x="-400" y="${y}" width="2720" height="${h}" fill="url(#fl)"/>${rays(y,y+h,'rgb(30 14 6/45%)',3,30,960,y-330)}<path d="M-400 ${y}H2320" ${OUT(5)}/>`;
const rug=(cx,cy,rx,ry,c1,c2)=>`<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${c1}" ${OUT(4)}/><ellipse cx="${cx}" cy="${cy}" rx="${rx*.86}" ry="${ry*.82}" fill="none" stroke="${c2}" stroke-width="5" stroke-dasharray="22 14"/><ellipse cx="${cx}" cy="${cy}" rx="${rx*.5}" ry="${ry*.45}" fill="none" stroke="${c2}" stroke-width="5"/>`;
const glow=(x,y,r,o=.6)=>`<radialGradient id="g${x|0}${y|0}"><stop offset="0" stop-color="#FFE0A0" stop-opacity="${o}"/><stop offset="1" stop-color="#FFB347" stop-opacity="0"/></radialGradient><circle cx="${x}" cy="${y}" r="${r}" fill="url(#g${x|0}${y|0})"/>`;
// ---- stations
const part=(p,x,y,w,cap,where='below')=>{if(ph)w*=k0;const h=w*p.box.h/p.box.w,d=document.createElement('div');d.className='st';d.style.cssText=`left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
 d.innerHTML=`<svg width="${w}" height="${h}" viewBox="${p.box.x} ${p.box.y} ${p.box.w} ${p.box.h}">${p.svg}</svg>`;scene.append(d);sign(x,where==='below'?y+4:y-h-58,cap)};
const sign=(x,y,[t,s,k=''])=>{const e=document.createElement('div');e.className='sign '+k;e.style.cssText=`left:${x}px;top:${y}px`;e.innerHTML=`<b>${t}</b><small>${s}</small>`;scene.append(e)};
const flag=(c)=>`<svg viewBox="0 0 20 24"><path d="M2 2H18V22L10 16L2 22Z" fill="${c}" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/></svg>`;
const frame=({rank,color,rooms,on,dot,chapter,next,back='Square'})=>{ui.innerHTML=`<div class="top"><span class="pill">← ${back}</span><span class="sp"></span><span class="pill rank">${flag(color)}<em>${rank}</em></span></div>
 <div class="sw">${rooms.map((r,i)=>`<span class="${i===on?'on':''}">${r}${dot===i&&i!==on?'<i></i>':''}</span>`).join('')}</div>
 <div class="next"><div><span class="ch">${chapter}</span><div class="do">${next}</div></div><span class="go">Go</span></div>`};
const X=f=>W*f;
// a phone's room lies between the switch and the Next bar; everything in it shrinks together on a short phone
const T=112,A=H-(H<700?112:100)-T,k0=Math.min(1,A/627),R1=T+A*.45,R2=T+A*.825;
const fit=(s,y0)=>[s*k0,y0+T/s-T/(s*k0)];
if(H<700)document.body.classList.add('short');

if(at==='khan'||at==='inn'){
 const k=paintedKhan(),defs=`<defs>${k.defs}</defs>`,S=k.stations;
 if(at==='khan'){
  const [s,y0]=ph?fit(.66,235):[Math.max(W/1920,H/1080),0].map((v,i,a)=>i?(1080-H/a[0])*.55:v);
  const ext=`<rect x="-200" y="1070" width="2400" height="900" fill="#BE946A"/>${rays(1070,1900,'#8F6A48',3)}${[1150,1260,1400,1580].map(y=>`<path d="M-200 ${y}H2200" stroke="#8F6A48" stroke-width="3"/>`).join('')}<path d="M1138 1060 C1170 1190 1130 1400 980 1640 L1520 1640 C1500 1380 1440 1190 1358 1060Z" fill="#DDB888" stroke="#8F6A48" stroke-width="4"/>`;
  bg(defs+(ph?ext:'')+k.back+paintMilestones(2,8),s,960,y0);
  const c=[['The scribe’s table','Lesson 1 · <span lang="ar">ا ب ت ن ي</span>'],['The slate','Write your letters'],['The fountain','Listen: which letter?'],['The echo well','Hear ḥ or h']];
  if(ph){part(S.slate,X(.25),R1,104,c[1]);part(S.fountain,X(.74),R1,150,c[2]);part(S.scribe,X(.29),R2,196,c[0]);part(S.well,X(.78),R2,100,c[3])}
  else{part(S.slate,X(.37),H*.68,112,c[1]);part(S.fountain,X(.67),H*.69,190,c[2]);part(S.scribe,X(.15),H*.775,310,c[0]);part(S.well,X(.88),H*.775,130,c[3])}
 }else{
  const wall=paintInnTable();
  const floor=boards(610,1500,'#7A4A2A','#4A2A17');
  const [s,y0]=ph?fit(.74,120):[Math.max(W/1920,H/1080),20];
  bg(`<defs><clipPath id="wl"><rect x="0" y="0" width="1920" height="612"/></clipPath></defs><clipPath id="wr"><rect x="1306" y="0" width="614" height="612"/></clipPath><g clip-path="url(#wl)">${wall}</g><g clip-path="url(#wr)"><g transform="translate(1260 0)">${wall}</g></g>${floor}${ph?rug(960,990,430,120,'#8E2F2A','#E8B34A'):rug(960,850,560,120,'#8E2F2A','#E8B34A')}${glow(650,240,300,.5)}${glow(1270,240,300,.5)}`,s,960,y0);
  const d=document.createElement('div');d.innerHTML=`<svg width="0" height="0" style="position:absolute">${defs}</svg>`;scene.append(d);
  const singer={box:{x:0,y:0,w:240,h:230},svg:`<ellipse cx="120" cy="206" rx="112" ry="20" fill="#3b2012" opacity=".5"/><path d="M22 190Q30 150 120 150T218 190Q220 214 120 214T22 190Z" fill="#2E8FA3" ${OUT()}/><path d="M40 184Q120 160 200 184" stroke="#E8B34A" stroke-width="5" fill="none"/><g transform="rotate(28 120 100)"><path d="M112 -14h16v90h-16z" fill="#4a2a17" ${OUT()}/><path d="M106 -34h28l-6 24h-16z" fill="#4a2a17" ${OUT()}/><path d="M120 66C176 72 178 176 120 180C62 176 64 72 120 66Z" fill="#C98A45" ${OUT()}/><circle cx="120" cy="112" r="17" fill="#4a2a17" stroke="#E8B34A" stroke-width="4"/><path d="M104 152h32" ${OUT(7)}/><path d="M114 -10V150M120 -10V150M126 -10V150" stroke="#F6E7C4" stroke-width="1.6"/></g>`};
  const c=[['Coffee corner','Phrases · At the door','now'],['The storyteller','Read short words'],['The innkeeper’s table','Opens at step 25','shut'],['The singer’s corner','Opens after a trial','shut']];
  if(ph){part(S.innkeeper,X(.27),R1,176,c[2]);part(singer,X(.76),R1,96,c[3]);part(S.coffee,X(.26),R2,132,c[0]);part(S.storyteller,X(.73),R2,184,c[1]);}
  else{part(S.innkeeper,X(.38),H*.665,250,c[2]);part(singer,X(.63),H*.67,125,c[3]);part(S.coffee,X(.13),H*.775,210,c[0]);part(S.storyteller,X(.87),H*.775,270,c[1])}
 }
 frame({rank:'Stranger',color:'#C8553D',rooms:['Courtyard','Common room'],on:at==='inn'?1:0,dot:1,chapter:'Chapter 1: The Stranger at the Gate',next:'Learn the greetings at the coffee corner.'});
}
if(at==='tower'||at==='top'){
 const t=paintedTower(),S=t.stations,defs=`<defs>${t.defs}</defs>`;
 if(at==='tower'){
  const [s,y0]=ph?fit(.46,-250):[Math.max(W/1920,H/1080),0].map((v,i,a)=>i?(1080-H/a[0])*.6:v);
  const e=bg(defs+(ph?`<rect x="-100" y="-400" width="2200" height="500" fill="#2b1a10"/><g>${boards(1060,900,'#5d3820','#3a2213')}</g>`:'')+`<g id="b">${t.back}</g>${t.gate.shut}`,s,960,y0);
  // the story's scroll and the rank's cloth come off the wall
  for(const n of [...e.querySelector('#b').children]){let b;try{b=n.getBBox()}catch{continue}
   const c=[b.x+b.width/2,b.y+b.height/2];if((n.tagName==='circle'&&c[0]<640&&c[1]<730)||(b.x<100&&b.y<200&&b.width>100&&b.width<600&&b.height<120))n.dataset.cut=1;if(b.width<620&&b.height<640&&((c[0]>40&&c[0]<570&&c[1]>90&&c[1]<720&&(b.width>480||b.height>480||b.width<40||(b.x<90&&b.width>300)))||(c[0]>1440&&c[0]<1740&&c[1]>80&&c[1]<540)))n.dataset.cut=1}
  if(!ph||1)e.querySelectorAll('[data-cut]').forEach(n=>n.remove());
  const L='PTLWIJZF'.split(''),sp=lampSpots(8);let o='';sp.forEach((p,i)=>{const on=i<5;o+=`<g transform="translate(${p.x} ${p.y})">${on?`<radialGradient id="tg"><stop offset="0" stop-color="#FFE7A0" stop-opacity=".9"/><stop offset="1" stop-color="#FFD36B" stop-opacity="0"/></radialGradient><circle r="95" fill="url(#tg)"/>`:''}<path d="M0 -40V-60H-24V-48" fill="none" ${OUT(6)}/><circle r="33" fill="${on?'#FFD36B':'#4d3f34'}" stroke="${on?INK:'#9A7A44'}" stroke-width="5"/><text y="12" text-anchor="middle" font-family="Fg,Cz" font-weight="900" font-size="34" fill="${INK}">${on?L[i]:''}</text></g>`});
  e.insertAdjacentHTML('beforeend',o);
  const c=[['Lessons','Lesson 11 · Add W','now'],['Instant Recognition','Name it before it fades']];
  if(ph){part(S.lessons,X(.27),R2,196,c[0]);part(S.recognition,X(.75),R2,140,c[1])}
  else{part(S.lessons,X(.17),H*.775,370,c[0]);part(S.recognition,X(.83),H*.775,245,c[1])}
 }else{
  const [s,y0]=ph?fit(.66,0):[Math.max(W/1920,H/1080),20];
  const win=(x,w)=>`<path d="M${x} 560V210Q${x} 110 ${x+w/2} 110T${x+w} 210V560Z" fill="url(#ns)" stroke="#8D7F74" stroke-width="22"/><path d="M${x} 560V210Q${x} 110 ${x+w/2} 110T${x+w} 210V560Z" fill="none" ${OUT(5)}/><path d="M${x+11} 430H${x+w-11}V549H${x+11}Z" fill="#17365a"/><path d="M${x+30} 470h60M${x+w*.5} 500h70M${x+w*.3} 525h50" stroke="#5f8fb0" stroke-width="4"/><path d="M${x+w/2} 112V556M${x} 330H${x+w}" ${OUT(8)}/><path d="M${x-26} 560h${w+52}v24h${-w-52}z" fill="#7D7168" ${OUT()}/>`;
  let bricks='';for(let r=0;r<13;r++)for(let i=-3;i<18;i++){const a=(i*7+r*13)%5;bricks+=`<rect x="${i*130+(r%2)*65}" y="${r*50-20}" width="124" height="44" rx="6" fill="${['#5b5060','#665a63','#554a5a','#6d6068','#5f5460'][Math.abs(a)]}"/>`}
  let stars='';for(let i=0;i<46;i++)stars+=`<circle cx="${(i*397)%1920}" cy="${130+(i*83)%280}" r="${1.5+i%3}" fill="#FFF3D0"/>`;
  bg(`${defs}<defs><linearGradient id="ns" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b1c48"/><stop offset=".8" stop-color="#4a3a70"/></linearGradient><clipPath id="wc">${[[150,330],[600,330],[1050,330]].map(([x,w])=>`<path d="M${x+11} 420V210Q${x+11} 122 ${x+w/2} 122T${x+w-11} 210V420Z"/>`).join('')}</clipPath></defs><rect x="-400" y="-300" width="2720" height="920" fill="#3a3140"/>${bricks}${win(150,330)}${win(600,330)}${win(1050,330)}<g clip-path="url(#wc)">${stars}<circle cx="1270" cy="215" r="34" fill="#FBF1D8"/><circle cx="1286" cy="205" r="30" fill="#25234f"/></g>
  <path d="M-400 -300H2320V40Q960 110 -400 40Z" fill="#4a2c1a" ${OUT(6)}/>${boards(640,1500,'#6d4326','#3f2415')}<rect x="-400" y="622" width="2720" height="26" fill="#7D7168" ${OUT()}/>${ph?rug(960,1010,400,105,'#1f6675','#E8B34A'):rug(960,850,520,110,'#1f6675','#E8B34A')}
  <g><path d="M960 -60V70" ${OUT(8)}/>${glow(960,190,340,.75)}<path d="M905 250V130L960 70L1015 130V250Z" fill="#FFE49A" ${OUT(6)}/><path d="M895 130L960 60L1025 130Z M895 250H1025V276H895Z" fill="#C98A2A" ${OUT(6)}/><path d="M942 130V250M978 130V250" ${OUT(5)}/></g>`,s,960,y0);
  const c=[['Sending','Key letters by hand'],['Radio Room','Opens at step 60','shut'],['Codebook','Copy whole words']],send={...S.sending,box:{...S.sending.box,h:225}};
  const radio={box:S.radio.box,svg:S.radio.svg+(S.radio.locked||'')};
  if(ph){part(S.codebook,X(.25),R1+20,120,c[2]);part(radio,X(.78),R1+40,112,c[1]);part(send,X(.45),R2+20,210,c[0])}else{part(send,X(.5),H*.775,330,c[0]);part(S.codebook,X(.18),H*.76,165,c[2]);part(radio,X(.84),H*.735,170,c[1])}
 }
 frame({rank:'Initiate',color:'#2E8FA3',rooms:['Ground floor','Lamp room'],on:at==='top'?1:0,dot:0,chapter:'Chapter 2: The Upper Stair',next:'Add W to the letters you know.'});
}
if(at==='square'){
 document.body.classList.add('sq');
 const c=paintCity(),seg=a=>a.map(s=>typeof s==='string'?s:s.svg).join('');
 const s=ph?(H-148)/1115:Math.max(W/1920,H/1080),cx=ph?+(q.get('cx')||1040):960,y0=ph?-95:22;
 const av=(look,x,y,k,o)=>`<g transform="translate(${x-100*k} ${y-300*k}) scale(${k})">${paintAvatar(look,{idPrefix:'a'+x,shadow:true,pet:false,sit:false,pole:false,...o})}</g>`;
 bg(`<defs>${c.defs}</defs>${ph?'<rect x="-200" y="-300" width="2400" height="500" fill="#3F78C4"/><rect x="-200" y="1000" width="2400" height="400" fill="#A98660"/>':''}${seg(c.layers.sky)}${seg(c.layers.ground)}${seg(c.layers.mid)}${c.plots.map(p=>seg(p.segments)).join('')}${Object.values(c.places).map(p=>seg(p.segments)).join('')}${seg(c.avatar.segments)}${av(NOUR_LOOK,1130,912,.6,{pole:true})}${av(DEFAULT_LOOK,1010,938,.74)}${seg(c.layers.front)}`,s,cx,y0);
 const sx=x=>W/2+(x-cx)*s,sy=y=>(y-y0)*s;
 for(const[t,x,y,k='']of[['Signal Tower',615,704],['Caravanserai',1135,708,'now'],['Notice Board',810,808],['Your House',240,944],['Market',1560,948],['The Arena',250,236]]){const e=document.createElement('div');e.className='cs '+k;e.textContent=t;e.style.cssText=`left:${sx(x)}px;top:${sy(y)}px`;scene.append(e)}
 const face=`<span class="face"><svg viewBox="46 20 108 108">${paintAvatar(DEFAULT_LOOK,{idPrefix:'f',shadow:false,pet:false})}</svg></span>`;
 const chips=`<span class="pill chip"><i style="background:#E8A93A"></i>31</span><span class="pill chip"><i style="background:#5BB8D6"></i>2</span><span class="pill chip"><i style="background:#D9784F"></i>2 days</span><span class="pill chip"><i style="background:#F3E2BC"></i>6/15 min</span>`;
 const D={Tower:'<path d="M9 24V11h8v13zM7 11l6-8 6 8z"/>',Caravanserai:'<path d="M3 24V11h20v13zM10 24v-6a3 3 0 016 0v6M8 11a5 5 0 0110 0"/>',Board:'<path d="M4 7h18v11H4zM7 18v6M19 18v6M8 11h10M8 14h7"/>',House:'<path d="M3 13L13 4l10 9M6 12v12h14V12M11 24v-7h4v7"/>',Market:'<path d="M3 10l3-6h14l3 6zM5 10v14h16V10M5 17h16"/>'};
 ui.innerHTML=`<div class="top">${face}<span class="pill" style="display:block;padding:5px 14px 7px"><span style="font:700 16px Al">Adam · Lv 3</span><span class="xp" style="display:block"><b></b></span></span><span class="sp"></span>${ph?'':chips}<span class="pill" aria-label="Settings">⚙︎</span></div>${ph?`<div class="top row2">${chips}</div>`:''}
 <div class="next"><div><span class="ch">Caravanserai${ph?'':' · Chapter 1: The Stranger at the Gate'}</span><div class="do">Learn the greetings at the coffee corner.</div></div><span style="display:flex;gap:8px"><span class="go wide" style="background:#fff7e2">Quests · 4</span><span class="go">Go</span></span></div>
 <nav class="dock">${Object.entries(D).map(([n,p])=>`<span><svg viewBox="0 0 26 27" fill="none" stroke="#FFD36B" stroke-width="2.2" stroke-linejoin="round">${p}</svg>${n}</span>`).join('')}</nav>`;
}
const open=q.get('open');
if(open==='story')ui.insertAdjacentHTML('beforeend',`<div class="dim"></div><div class="sheet story"><span class="x">×</span><p class="k">Main questline: The Long Road In</p><h2>Chapter 1: The Stranger at the Gate</h2><q>Dust on your boots, the sun going down behind you. The caravanserai’s gate stands open, and lamplight spills across the courtyard. Over the arch, words are painted that you can’t read. The innkeeper, a broad woman with flour on her sleeves, looks you over. “You can’t read the signs on the road? Then sit. Every traveler starts with a few letters.”</q><p><u>Step 2 of 297 · the road so far</u></p></div>`);
if(open==='rank')ui.insertAdjacentHTML('beforeend',`<div class="dim"></div><div class="sheet"><span class="x">×</span><p class="k" style="color:#1f6675">Guild of Signalers</p><h2>Initiate</h2><p>Next: <b>Listener</b>. Learn all 41 Koch characters (0 of 2 done).</p><dl><dt>Receive</dt><dd>Not rated yet</dd><dt>Send</dt><dd>Not rated yet</dd><dt>Speed</dt><dd>10 wpm, letters at 20</dd></dl><b>Letter speed</b><div class="b"><span>18</span><span>20</span><span class="on">Auto</span></div></div>`);
document.fonts.ready.then(()=>window.ready=1);
