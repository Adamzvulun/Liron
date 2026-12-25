// Throwaway mockup: a three-quarter (2:1 dimetric) room and a jointed walking figure.
const INK='#24160e', TW=64, TH=32, COLS=14, ROWS=10, OX=ROWS*TW+70, OY=390, WALL=318;
export const STAGE={w:(COLS+ROWS)*TW+140,h:OY+(COLS+ROWS)*TH+90};
const P=(c,r,h=0)=>[OX+(c-r)*TW, OY+(c+r)*TH-h];
const pts=a=>a.map(p=>p.map(n=>n.toFixed(1)).join()).join(' ');
const poly=(a,fill,sw=2.5,x='')=>`<polygon points="${pts(a)}" fill="${fill}" stroke="${INK}" stroke-width="${sw}" stroke-linejoin="round" ${x}/>`;
const shadow=(c,r,w,d,h=40)=>{const k=h/150;return `<polygon points="${pts([P(c,r+d),P(c,r),P(c+w,r),P(c+w+k,r+k*.35),P(c+w+k,r+d+k*.35),P(c+k,r+d+k*.35)])}" fill="#1a0d06" opacity=".3"/>`};
const box=(c,r,w,d,h0,h1,[t,f,s],sw=2.5)=>poly([P(c,r+d,h1),P(c+w,r+d,h1),P(c+w,r+d,h0),P(c,r+d,h0)],f,sw)+poly([P(c+w,r,h1),P(c+w,r+d,h1),P(c+w,r+d,h0),P(c+w,r,h0)],s,sw)+poly([P(c,r,h1),P(c+w,r,h1),P(c+w,r+d,h1),P(c,r+d,h1)],t,sw);
const WOOD=['#b07642','#8a5430','#643a20'],DARK=['#8a5430','#6b3f24','#4a2a17'],TEAL=['#3f93a0','#2b6f7c','#1f5563'],LINEN=['#fbf1d8','#e6d3ae','#cbb488'],BRASS=['#ffd98a','#e8a93a','#b57a22'],RED=['#c25048','#a03038','#741f28'],GREEN=['#7fae62','#4e8a4a','#356336'];
const line=(a,s='#fff',w=2,o=.5,x='')=>`<polyline points="${pts(a)}" fill="none" stroke="${s}" stroke-width="${w}" opacity="${o}" stroke-linecap="round" stroke-linejoin="round" ${x}/>`;
const legs=(c,r,w,d,h,t=.14,k=DARK)=>[[0,0],[w-t,0],[0,d-t],[w-t,d-t]].map(([a,b])=>box(c+a,r+b,t,t,0,h,k,2)).join('');
const wallR=(c,h,s)=>`<g transform="matrix(1 .5 0 1 ${P(c,0,h).join(' ')})">${s}</g>`; // r=0 wall
const wallL=(r,h,s)=>`<g transform="matrix(-1 .5 0 1 ${P(0,r,h).join(' ')})">${s}</g>`; // c=0 wall
const O=(w=2.5)=>`stroke="${INK}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
export const PIECES=[
 {id:'bed',at:[0.15,0.1],size:[3,4],svg:()=>{let s=shadow(0.15,.1,3,4,60)+box(.15,.1,3,.25,0,150,WOOD)+box(.2,.35,2.9,3.7,18,52,DARK)+box(.22,.4,2.86,3.6,52,78,LINEN)+box(.55,.55,2.2,.75,78,98,['#fffaf0','#efe2c4','#d8c69c'])+box(.18,1.55,2.96,2.52,40,84,TEAL);
   for(const k of [.75,1.5,2.25])s+=line([P(.18+k,1.55,84),P(.18+k,4.07,84),P(.18+k,4.07,42)],'#bfe6ea',2,.45,'stroke-dasharray="6 6"');
   for(const k of [.8,1.6])s+=line([P(.18,1.55+k,84),P(3.14,1.55+k,84),P(3.14,1.55+k,42)],'#bfe6ea',2,.45,'stroke-dasharray="6 6"');
   return s+box(.15,4.02,3,.18,0,66,WOOD)}},
 {id:'lamp',at:[3.35,.2],size:[1,1],svg:()=>shadow(3.4,.25,.8,.8,30)+legs(3.4,.25,.8,.8,62)+box(3.35,.2,.9,.9,62,74,WOOD)+(()=>{const [x,y]=P(3.8,.65,74);return `<g transform="translate(${x} ${y})"><path d="M-13 0 H13 L10 -8 H-10Z" fill="#b57a22" ${O()}/><path d="M-10 -8 L-13 -40 H13 L10 -8Z" fill="#ffe9a8" ${O()}/><path d="M-15 -40 L0 -56 L15 -40Z" fill="#6b3f24" ${O()}/></g>`})()},
 {id:'desk',at:[8,.1],size:[2.4,1.2],svg:()=>shadow(8,.1,2.4,1.2,70)+legs(8.05,.15,2.3,1.1,92,.16)+box(8,.1,2.4,1.2,92,106,WOOD)+box(8.1,.95,.9,.3,70,92,DARK,2)+`<polygon points="${pts([P(8.7,.35,107),P(9.7,.35,107),P(9.7,1,107),P(8.7,1,107)])}" fill="#fbf1d8" ${O(2)}/>`+line([P(9.2,.35,108),P(9.2,1,108)],INK,1.5,.6)+[.5,.62,.74,.86].map(k=>line([P(8.8,k,108),P(9.1,k,108)],INK,1.2,.45)+line([P(9.3,k,108),P(9.6,k,108)],INK,1.2,.45)).join('')+(()=>{const [x,y]=P(8.3,.5,106);return `<ellipse cx="${x}" cy="${y}" rx="10" ry="5" fill="#e8a93a" ${O(2)}/><rect x="${x-4}" y="${y-22}" width="8" height="20" fill="#fbf1d8" ${O(2)}/><path d="M${x} ${y-36} q7 8 0 13 q-7 -5 0 -13" fill="#ffd36b" ${O(1.5)}/>`})()},
 {id:'stool',at:[8.7,1.7],size:[.9,.9],svg:()=>shadow(8.75,1.75,.8,.8,30)+legs(8.8,1.8,.7,.7,48,.12)+box(8.7,1.7,.9,.9,48,60,RED)},
 {id:'cupboard',at:[11.1,.05],size:[2.6,1.25],svg:()=>{let s=shadow(11.1,.05,2.6,1.25,150)+box(11.1,.05,2.6,1.25,0,232,WOOD)+box(11,0,2.8,1.4,232,246,DARK);
   for(const [a,b] of [[11.2,12.36],[12.44,13.6]]){s+=poly([P(a,1.3,222),P(b,1.3,222),P(b,1.3,14),P(a,1.3,14)],'#7a4a2a',2);for(const [u,v] of [[210,126],[112,26]])s+=poly([P(a+.16,1.3,u),P(b-.16,1.3,u),P(b-.16,1.3,v),P(a+.16,1.3,v)],'#93603a',1.8)}
   for(const c of [12.27,12.53]){const [x,y]=P(c,1.3,118);s+=`<circle cx="${x}" cy="${y}" r="4.5" fill="#ffd36b" ${O(1.8)}/>`}return s}},
 {id:'rug',flat:1,at:[4.6,3.4],size:[5,3.6],svg:()=>{const q=(i,f,sw)=>poly([P(4.6+i,3.4+i),P(9.6-i,3.4+i),P(9.6-i,7-i),P(4.6+i,7-i)],f,sw);let s=q(0,'#8e2a36',2.5)+q(.22,'#e0b455',1)+q(.3,'#8e2a36',1)+q(.62,'#215a68',1.8)+q(.8,'#e0b455',1)+q(.88,'#215a68',1);
   for(let k=0;k<18;k++){const r=3.5+k*.2;s+=line([P(4.6,r),P(4.42,r)],'#e8cf98',2.5,.9)+line([P(9.6,r),P(9.78,r)],'#e8cf98',2.5,.9)}return s}},
 {id:'table',at:[6.2,4.4],size:[1.8,1.6],svg:()=>shadow(6.2,4.4,1.8,1.6,45)+legs(6.3,4.5,1.6,1.4,44,.16)+box(6.2,4.4,1.8,1.6,44,56,WOOD)+(()=>{const [x,y]=P(7.1,5.2,57);return `<ellipse cx="${x}" cy="${y}" rx="40" ry="19" fill="#e8a93a" ${O(2)}/><ellipse cx="${x}" cy="${y-2}" rx="33" ry="14" fill="#ffd98a" stroke="${INK}" stroke-width="1"/><path d="M${x-22} ${y-4} q-2 -26 10 -34 l-2 -8 h12 l-2 8 q14 8 10 34 q-14 7 -28 0" fill="#2e8fa3" ${O(2)}/><path d="M${x+14} ${y-2} v-10 h12 v10 q-6 4 -12 0" fill="#fbf1d8" ${O(1.8)}/>`})()},
 {id:'chest',at:[11.4,4.6],size:[1.5,2.4],svg:()=>{let s=shadow(11.4,4.6,1.5,2.4,60)+box(11.4,4.6,1.5,2.4,0,56,WOOD)+box(11.35,4.55,1.6,2.5,56,84,DARK);for(const r of [4.95,6.5])s+=poly([P(12.95,r,84),P(12.95,r+.22,84),P(12.95,r+.22,0),P(12.95,r,0)],'#e8a93a',1.8)+poly([P(11.35,r,84.5),P(12.95,r,84.5),P(12.95,r+.22,84.5),P(11.35,r+.22,84.5)],'#ffd98a',1.8);
   return s+poly([P(12.96,5.65,68),P(12.96,5.98,68),P(12.96,5.98,42),P(12.96,5.65,42)],'#ffd36b',1.8)}},
 {id:'shelf2',at:[.05,6.4],size:[.9,2.6],svg:()=>{let s=shadow(.05,6.4,.9,2.6,120)+box(.05,6.4,.9,2.6,0,188,DARK);const cols=['#a03038','#2b6f7c','#e8a93a','#4e8a4a','#5b4a8a'];
   for(const h of [14,72,130]){s+=poly([P(.95,6.52,h+46),P(.95,8.88,h+46),P(.95,8.88,h),P(.95,6.52,h)],'#2e1a0e',1.8);let r=6.58,i=h;while(r<8.7){const w=.15+((i*7)%5)*.025,hh=28+((i*13)%14);if((i*5)%7!==3)s+=poly([P(.95,r,h+hh),P(.95,r+w,h+hh),P(.95,r+w,h),P(.95,r,h)],cols[i%5],1.4);r+=w+.015;i++}}return s}},
 {id:'plant',at:[12.6,8.4],size:[1,1],svg:()=>{const [x,y]=P(13.1,8.9,0);let s=shadow(12.7,8.5,.8,.8,60)+`<path d="M${x-26} ${y-42} L${x-18} ${y+4} Q${x} ${y+13} ${x+18} ${y+4} L${x+26} ${y-42}Z" fill="#c8693f" ${O()}/><ellipse cx="${x}" cy="${y-42}" rx="26" ry="11" fill="#3a2414" ${O()}/>`;
   for(const [a,l] of [[-60,66],[60,68],[-34,88],[36,86],[-12,100],[14,98],[0,74]])s+=`<path d="M0 0 Q${-l*.24} ${-l*.55} 0 ${-l} Q${l*.24} ${-l*.55} 0 0Z" transform="translate(${x} ${y-44}) rotate(${a})" fill="${a%4?'#4e8a4a':'#6aa257'}" ${O(2)}/>`;return s}},
 {id:'cushion',at:[4,7.6],size:[1.2,1.2],svg:()=>{const [x,y]=P(4.6,8.2,0);return shadow(4.2,7.8,.9,.9,14)+`<ellipse cx="${x}" cy="${y-8}" rx="52" ry="27" fill="#1f5563" ${O()}/><ellipse cx="${x}" cy="${y-16}" rx="50" ry="24" fill="#3f93a0" ${O()}/><ellipse cx="${x}" cy="${y-17}" rx="34" ry="15" fill="none" stroke="#ffd98a" stroke-width="2.5" stroke-dasharray="5 5"/>`}},
];
export function shell(){
 let s=`<defs><linearGradient id="wr" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#e2bd84"/><stop offset="1" stop-color="#c79a63"/></linearGradient><linearGradient id="wl" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="#bd8f5b"/><stop offset="1" stop-color="#95693f"/></linearGradient><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b2458"/><stop offset=".6" stop-color="#7a4a80"/><stop offset="1" stop-color="#e88a5a"/></linearGradient><linearGradient id="ao" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1a0d06" stop-opacity=".42"/><stop offset="1" stop-color="#1a0d06" stop-opacity="0"/></linearGradient><radialGradient id="glow"><stop offset="0" stop-color="#ffd98a" stop-opacity=".75"/><stop offset=".4" stop-color="#ffb04a" stop-opacity=".24"/><stop offset="1" stop-color="#ffb04a" stop-opacity="0"/></radialGradient></defs>`;
 const T=.38; // wall thickness
 // slab under the floor: the cutaway's thickness
 s+=poly([P(-T,ROWS),P(COLS,ROWS),P(COLS,ROWS,-34),P(-T,ROWS,-34)],'#4a2a17',3)+poly([P(COLS,-T),P(COLS,ROWS),P(COLS,ROWS,-34),P(COLS,-T,-34)],'#351c0e',3);
 // floor
 const tones=['#a4683c','#9a6036','#ae7143','#935a31','#a86c3f'];
 for(let r=0;r<ROWS;r+=.5){let c=-((r*7.3)%3),i=Math.round(r*2);while(c<COLS){const a=Math.max(0,c),b=Math.min(COLS,c+3.4);if(b>a)s+=`<polygon points="${pts([P(a,r),P(b,r),P(b,r+.5),P(a,r+.5)])}" fill="${tones[(i*3+Math.round(c+9))%5]}" stroke="#5e3820" stroke-width="1.3"/>`;c+=3.4;i++}}
 s+=line([P(0,ROWS),P(COLS,ROWS),P(COLS,0)],INK,3.5,1);
 // walls
 s+=poly([P(0,0,WALL),P(COLS,0,WALL),P(COLS,0),P(0,0)],'url(#wr)',3)+poly([P(0,0,WALL),P(0,ROWS,WALL),P(0,ROWS),P(0,0)],'url(#wl)',3);
 s+=poly([P(-T,-T,WALL),P(COLS,-T,WALL),P(COLS,0,WALL),P(0,0,WALL),P(0,ROWS,WALL),P(-T,ROWS,WALL)],'#7a4a2a',3)+poly([P(COLS,-T,WALL),P(COLS,0,WALL),P(COLS,0,-34),P(COLS,-T,-34)],'#4a2a17',3)+poly([P(-T,ROWS,WALL),P(0,ROWS,WALL),P(0,ROWS,-34),P(-T,ROWS,-34)],'#5e3820',3);
 // wainscot, beams
 s+=poly([P(0,0,92),P(COLS,0,92),P(COLS,0),P(0,0)],'#8a5430',2.5)+poly([P(0,0,92),P(0,ROWS,92),P(0,ROWS),P(0,0)],'#6b3f24',2.5);
 for(let c=1;c<COLS;c++)s+=line([P(c,0,84),P(c,0,12)],INK,2,.45);for(let r=1;r<ROWS;r++)s+=line([P(0,r,84),P(0,r,12)],INK,2,.45);
 for(const [a,b] of [[92,100],[WALL-16,WALL]])s+=poly([P(0,0,b),P(COLS,0,b),P(COLS,0,a),P(0,0,a)],'#9a6238',2)+poly([P(0,0,b),P(0,ROWS,b),P(0,ROWS,a),P(0,0,a)],'#74462a',2);
 for(const c of [4.6,10.6])s+=poly([P(c,0,WALL-16),P(c+.3,0,WALL-16),P(c+.3,0,100),P(c,0,100)],'#8a5430',2);
 // ambient shade where floor meets walls
 s+=`<g opacity=".8"><g transform="matrix(1 .5 -1 .5 ${OX} ${OY})"><rect width="${COLS*TW}" height="46" fill="url(#ao)"/><rect transform="matrix(0 1 1 0 0 0)" width="${ROWS*TW}" height="60" fill="url(#ao)"/></g></g>`;
 // window on the back wall, its light on the floor
 s+=wallR(5.2,292,`<path d="M0 176 V60 Q0 0 82 0 Q164 0 164 60 V176Z" fill="url(#sky)" ${O(5)}/><g fill="#3a2350"><path d="M4 174 V128 H26 V112 L38 100 L50 112 V130 H78 V96 L86 80 L94 96 V132 H120 V118 H140 V136 H160 V174Z"/></g><circle cx="122" cy="44" r="13" fill="#ffe9a8"/><g fill="#fff"><circle cx="34" cy="46" r="2"/><circle cx="66" cy="26" r="2"/><circle cx="92" cy="54" r="1.6"/></g><path d="M82 0 V176 M0 92 H164" stroke="#6b3f24" stroke-width="7"/><path d="M0 176 V60 Q0 0 82 0 Q164 0 164 60 V176" fill="none" stroke="#6b3f24" stroke-width="8"/><rect x="-14" y="174" width="192" height="13" fill="#9a6238" ${O(2.5)}/><path d="M-26 -14 Q-6 80 -30 172 L6 172 Q18 70 22 -14Z" fill="#a03038" ${O()}/><path d="M190 -14 Q170 80 194 172 L158 172 Q146 70 142 -14Z" fill="#a03038" ${O()}/><rect x="-34" y="-22" width="232" height="10" rx="5" fill="#e8a93a" ${O(2.5)}/>`);
 s+=`<polygon points="${pts([P(5.4,2.2),P(7.7,2.2),P(9.2,6.6),P(6.9,6.6)])}" fill="#ffd9a0" opacity=".15"/>`;
 // picture, shelves with trophies, letterbox
 s+=wallR(1.1,268,`<rect width="96" height="70" fill="#6b3f24" ${O()}/><rect x="8" y="8" width="80" height="54" fill="#f3e2bc" ${O(1.5)}/><path d="M16 50 Q30 24 46 38 T78 20" fill="none" stroke="#6b3f24" stroke-width="2.5" stroke-dasharray="5 4"/><circle cx="78" cy="20" r="4" fill="#a03038"/>`);
 s+=wallR(8.3,250,`<rect y="34" width="128" height="9" fill="#9a6238" ${O()}/><path d="M22 34 v-7 h20 v7 M32 27 v-7 q-15 -2 -15 -18 h30 q0 16 -15 18" fill="#ffd36b" ${O(2)}/><circle cx="68" cy="24" r="9" fill="#e8a93a" ${O(2)}/><path d="M62 16 l-5 -14 h22 l-5 14" fill="#2b6f7c" ${O(1.8)}/><path d="M94 4 h24 v14 q0 11 -12 16 q-12 -5 -12 -16Z" fill="#a03038" ${O(2)}/>`);
 // door on the left wall
 s+=wallL(3.9,226,`<path d="M0 226 V40 Q0 0 60 0 Q120 0 120 40 V226Z" fill="#5e3820" ${O(5)}/><path d="M12 226 V46 Q12 12 60 12 Q108 12 108 46 V226Z" fill="#9a6238" ${O()}/><path d="M36 18 V226 M60 12 V226 M84 18 V226" stroke="${INK}" stroke-width="2" opacity=".5"/><path d="M12 70 h34 M12 180 h34" stroke="#e8a93a" stroke-width="7"/><circle cx="94" cy="130" r="6" fill="#ffd36b" ${O(2)}/>`);
 s+=wallL(1.8,214,`<rect width="50" height="58" rx="5" fill="#2b6f7c" ${O()}/><rect x="9" y="13" width="32" height="7" rx="3" fill="${INK}"/><path d="M14 34 h22 v13 h-22Z l11 8 l11 -8" fill="#fbf1d8" ${O(1.6)}/>`);
 s+=wallL(8.6,280,`<g><path d="M0 0 h64 v78 l-32 24 l-32 -24Z" fill="#2e8fa3" ${O()}/><circle cx="32" cy="38" r="15" fill="#ffd36b" ${O(2)}/><path d="M32 28 v20 M24 38 h16" stroke="${INK}" stroke-width="3"/></g>`);
 return s;
}
export const light=()=>{const [x,y]=P(3.8,.65,96);return `<circle cx="${x}" cy="${y}" r="300" fill="url(#glow)"/><circle cx="${P(8.3,.5,128)[0]}" cy="${P(8.3,.5,128)[1]}" r="130" fill="url(#glow)" opacity=".7"/>`};
// ---- the figure. phase 0..1 is one cycle (two steps); dir: 'fr','fl','br','bl' (front or back, right or left)
const limb=(a,k,b,w,f)=>{const d=`M${a} Q${k} ${b}`.replace(/,/g,' ');const p=`M${a.join(' ')} L${k.join(' ')} L${b.join(' ')}`;return `<path d="${p}" fill="none" stroke="${INK}" stroke-width="${w+6}" stroke-linecap="round" stroke-linejoin="round"/><path d="${p}" fill="none" stroke="${f}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`};
const ik=(a,b,L,bend)=>{const dx=b[0]-a[0],dy=b[1]-a[1],D=Math.min(Math.hypot(dx,dy),2*L-.01),h=Math.sqrt(L*L-D*D/4),m=[(a[0]+b[0])/2,(a[1]+b[1])/2];const u=[dx/D,dy/D];return [m[0]+u[1]*h*bend,m[1]-u[0]*h*bend]};
export function figure(phase,dir,amp=1){
 const back=dir[0]==='b';const fx=.894,fy=back?-.447:.447; // walking to the right on screen; the left is mirrored
 const S=43*amp; const foot=p=>{p=((p%1)+1)%1;const st=.56;if(p<st){const k=1-2*p/st;return {x:k*S,l:0,t:0}}const q=(p-st)/(1-st);const e=(1-Math.cos(Math.PI*q))/2;return {x:(-1+2*e)*S,l:Math.sin(Math.PI*q)*20*amp,t:Math.sin(Math.PI*2*q)*16*amp}};
 const A=foot(phase),B=foot(phase+.5);const bob=amp*(-5*Math.abs(Math.sin(phase*2*Math.PI+.35)))+amp*2, roll=Math.sin(phase*2*Math.PI)*1.6*amp;
 // near leg is toward the viewer: side offset across the walk
 const side=back?[-.894*.0+ -12,-5]:[-12,6];
 const leg=(F,o,shade)=>{const hip=[100+o[0]*.8,216+bob+o[1]*.3],ft=[100+o[0]+F.x*fx,286+o[1]+F.x*fy-F.l];const kn=ik(hip,[ft[0],ft[1]-4],38,back?-1:-1);
  const boot=`<g transform="translate(${ft[0]} ${ft[1]}) rotate(${F.t+(back?-10:8)})"><path d="M-11 -12 H9 Q12 -4 ${back?18:24} 0 Q28 9 18 10 H-10 Q-14 0 -11 -12Z" fill="${shade?'#2c1a0e':'#3a2414'}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/></g>`;return limb(hip,kn,[ft[0],ft[1]-6],17,shade?'#2c3850':'#46557a')+boot};
 const near=[-side[0]*0-11,back?6:8],far=[12,back?-6:-6];
 const arm=(F,o,shade)=>{const sh=[100+o[0],152+bob],sw=-F.x*.72;const el=[sh[0]+sw*fx*.45-3,sh[1]+31+Math.abs(sw)*.03],ha=[sh[0]+sw*fx+3*amp,sh[1]+58+sw*fy*.7-Math.abs(sw)*.2];return limb(sh,el,ha,16,shade?'#1d6473':'#3a9fb2')+`<circle cx="${ha[0]}" cy="${ha[1]+3}" r="9.5" fill="${shade?'#c98f63':'#e8b083'}" stroke="${INK}" stroke-width="3"/>`};
 const farArm=arm(A,[27,0],1),nearArm=arm(B,[-29,3],0);
 const y=bob;const lean=(back?1.5:2.5)*amp;
 const torso=`<path d="M82 ${132+y} Q100 ${126+y} 120 ${134+y} Q133 ${142+y} 131 ${168+y} L129 ${226+y} Q${102+roll*2} ${239+y} 70 ${230+y} L69 ${168+y} Q67 ${142+y} 82 ${132+y}Z" fill="url(#tun)" stroke="${INK}" stroke-width="3.5" stroke-linejoin="round"/>`+(back?`<path d="M124 ${140+y} L74 ${204+y}" stroke="${INK}" stroke-width="10"/><path d="M124 ${140+y} L74 ${204+y}" stroke="#8a5530" stroke-width="5"/>`:`<path d="M80 ${138+y} L128 ${204+y}" stroke="${INK}" stroke-width="10"/><path d="M80 ${138+y} L128 ${204+y}" stroke="#8a5530" stroke-width="5"/><path d="M98 ${130+y} l10 16 l10 -13" fill="#fbf1d8" stroke="${INK}" stroke-width="2.5"/>`)+`<path d="M69 ${204+y} Q100 ${213+y} 130 ${203+y}" fill="none" stroke="${INK}" stroke-width="12"/><path d="M69 ${204+y} Q100 ${213+y} 130 ${203+y}" fill="none" stroke="#8a5530" stroke-width="7"/>`+(back?'':`<rect x="102" y="${201+y}" width="13" height="13" rx="2" fill="#ffd36b" stroke="${INK}" stroke-width="2"/>`);
 const hy=y*1.15;
 const head=back?`<g transform="translate(0 ${hy}) rotate(${roll*.6} 100 120)"><path d="M93 108 h16 v24 h-16Z" fill="#d89a6e" stroke="${INK}" stroke-width="3"/><circle cx="128" cy="88" r="8" fill="#e8b083" stroke="${INK}" stroke-width="3"/><circle cx="102" cy="78" r="40" fill="url(#skn)" stroke="${INK}" stroke-width="3.5"/><path d="M62 84 Q54 34 102 34 Q146 36 142 76 Q138 92 130 98 Q122 114 98 114 Q70 112 62 84Z" fill="url(#hr)" stroke="${INK}" stroke-width="3.5"/><path d="M84 46 Q104 40 122 52 M76 62 Q70 80 78 98" stroke="#a8713e" stroke-width="4" fill="none" stroke-linecap="round" opacity=".7"/></g>`
 :`<g transform="translate(0 ${hy}) rotate(${roll*.6} 100 120)"><path d="M93 108 h16 v24 h-16Z" fill="#d89a6e" stroke="${INK}" stroke-width="3"/><circle cx="104" cy="80" r="40" fill="url(#skn)" stroke="${INK}" stroke-width="3.5"/><path d="M66 92 Q54 34 104 35 Q144 38 142 68 Q124 66 116 52 Q100 68 84 68 Q84 86 78 96Z" fill="url(#hr)" stroke="${INK}" stroke-width="3.5" stroke-linejoin="round"/><circle cx="74" cy="90" r="8.5" fill="#e8b083" stroke="${INK}" stroke-width="3"/><ellipse cx="107" cy="82" rx="3.8" ry="5.4" fill="${INK}"/><ellipse cx="131" cy="82" rx="3.4" ry="5.2" fill="${INK}"/><circle cx="108.4" cy="80" r="1.4" fill="#fff"/><circle cx="132" cy="80" r="1.3" fill="#fff"/><path d="M101 70 q6 -4 12 -1 M126 69 q5 -3 9 0" stroke="${INK}" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M121 86 q6 5 0 8" fill="none" stroke="#a8663e" stroke-width="2.6" stroke-linecap="round"/><path d="M109 101 q9 7 19 0" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/><ellipse cx="98" cy="96" rx="6" ry="3.6" fill="#e0785a" opacity=".45"/></g>`;
 const satchel=back?'':`<path d="M116 ${196+y+Math.abs(roll)} q16 -3 22 3 l-2 28 q-12 5 -22 0Z" fill="#8a5530" stroke="${INK}" stroke-width="3"/>`;
 const body=farArm+leg(B,far,1)+leg(A,near,0)+`<g transform="rotate(${lean} 100 230)">${torso}${satchel}${head}</g>`+nearArm;
 const m=dir[1]==='l'?'translate(200 0) scale(-1 1)':'';
 return `<ellipse cx="100" cy="294" rx="${44-Math.abs(bob)*.8}" ry="15" fill="#1a0d06" opacity=".38"/><g transform="${m}">${body}</g>`;
}
export const figDefs=`<defs><linearGradient id="tun" x1="0" y1="0" x2="1" y2=".7"><stop offset="0" stop-color="#5fc0d2"/><stop offset=".5" stop-color="#2e8fa3"/><stop offset="1" stop-color="#174e5a"/></linearGradient><radialGradient id="skn" cx=".4" cy=".35"><stop offset="0" stop-color="#f8cfa4"/><stop offset=".7" stop-color="#e8b083"/><stop offset="1" stop-color="#c98f63"/></radialGradient><linearGradient id="hr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7a4a28"/><stop offset="1" stop-color="#3a2010"/></linearGradient></defs>`;
export {P,COLS,ROWS};
