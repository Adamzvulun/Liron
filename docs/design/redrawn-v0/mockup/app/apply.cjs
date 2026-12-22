// Throwaway: rewrites a COPY of the app so the "after" pictures are the real screens. Never run in the repo.
const fs=require('fs'),path=require('path'),postcss=require('postcss')
const walk=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(d+'/'+e.name):[d+'/'+e.name])
const hex=h=>{h=h.slice(1);if(h.length==3)h=[...h].map(c=>c+c).join('');return [0,2,4].map(i=>parseInt(h.slice(i,i+2),16))}
const V={'--parchment':'#f0d7a0','--vellum':'#fbeecb','--brass':'#e8a93a','--wood':'#6b3f20','--ink':'#24160e','--lamplight':'#ffd36b','--guild-morse':'#2e8fa3'}
const flat=(v)=>v.replace(/(linear|radial)-gradient\(((?:[^()]|\([^()]*\))*)\)/g,(m,k,a)=>{
 if(/transparent|rgb|px/.test(a))return m
 const cs=[...a.matchAll(/#[0-9a-f]{3,8}\b|var\((--[a-z-]+)\)/gi)].map(x=>x[1]?V[x[1]]:x[0]);if(cs.length<2||cs.some(c=>!c))return m
 const r=cs.map(hex),mid=r[0].map((_,i)=>Math.round(r.reduce((s,c)=>s+c[i],0)/r.length));const [R,G,B]=mid,L=.3*R+.59*G+.11*B
 if(R>225&&G>200&&B>140)return 'var(--parchment)';if(R>215&&G>150&&B<150)return 'var(--brass)'
 return '#'+mid.map(x=>x.toString(16).padStart(2,'0')).join('')})
for(const f of [...walk('src'),'welcome/welcome.css'].filter(f=>f.endsWith('.css')&&!/grounds\.css|admin\//.test(f))){
 const root=postcss.parse(fs.readFileSync(f,'utf8'))
 root.walkRules(r=>{
  const get=p=>{let x;r.walkDecls(p,d=>{x=d});return x}
  const b=get('border'),rad=get('border-radius'),round=rad&&/^50%/.test(rad.value)
  r.walkDecls(d=>{
   if(/^background(-image)?$/.test(d.prop))d.value=flat(d.value)
   if(d.prop=='text-transform'&&d.value=='uppercase')d.remove()
   else if(d.prop=='letter-spacing'&&/^0?\.(0\d|1\d?)em/.test(d.value))d.remove()
   else if(d.prop=='font-style'&&d.value=='italic')d.remove()
   else if(d.prop=='text-shadow')d.value='none'
   else if(d.prop=='box-shadow'&&!/lesson__letters|khan__milestone/.test(r.selector)){const keep=postcss.list.comma(d.value).filter(s=>/inset 0 0 0 \d/.test(s)&&/(brass|3e7ab8|8a4ec8)/.test(s));d.value=keep.length?keep.join(','):'none'}
   else if(d.prop=='border-left'&&/solid/.test(d.value)&&!/arena|admin/.test(f))d.remove()
   else if(/^border(-top|-bottom)?$/.test(d.prop)&&/dashed|dotted/.test(d.value))d.value=d.value.replace(/dashed|dotted/,'solid').replace('2px','1px')
   else if(d.prop=='font-weight'&&get('font-family')&&/display/.test(get('font-family').value))d.value='400'
   else if(d.prop=='font-family'&&/display/.test(d.value)&&!r.some(x=>x.prop=='font-weight'))d.cloneAfter({prop:'font-weight',value:'400'})
   else if(d.prop=='border-radius'&&!round)d.value=/180px/.test(d.value)?d.value.replace('18px 18px','2px 2px'):/999|99px/.test(d.value)?'4px':'2px'
  })
  if(b&&!round&&/^(var\(--outline-ui\)|[2-5]px solid (var\(--ink\)|#24160e|#2a1f18|#2a170b|#4a2a12|#b79d72))/.test(b.value)){
   const thin=/^2px/.test(b.value);b.value=(thin?'3px':'4px')+' solid var(--ink)';b.cloneAfter({prop:'border-image',value:'url(/ink-line.svg) 12 / '+(thin?'3px':'5px 4px 6px 5px')+' round'});r.append({prop:'background-clip',value:'padding-box'})
   if(!thin)b.cloneAfter({prop:'border-width',value:'5px 4px 6px 5px'})
  }
 })
 let t=root.toString();t=t.replace("'\\00a0·\\00a0'","',\\00a0'");if(f.startsWith('welcome'))t=t.replace("'@fontsource/cinzel/700.css'","'../src/core/rakkas.css'").replace(/'Cinzel'/g,"Marks, 'Rakkas'").replace(/700 1.25rem Marks/,"400 1.6rem Marks").replace(/(font-family: Marks, 'Rakkas', serif;\s*font-weight: )700/,'$1400')+fs.readFileSync(process.env.KIT+'/landing.css','utf8');if(f.endsWith('theme.css'))t=t.replace("'Waymark Figures', 'Cinzel'","Marks, 'Rakkas'").replace('--parchment: #f3e2bc','--parchment: #f0d7a0').replace('--vellum: #fbf1d8','--vellum: #fbeecb').replace('--radius-card: 14px','--radius-card: 2px').replace(/--outline-ui: [^;]+/,'--outline-ui: 4px solid var(--ink)')
 fs.writeFileSync(f,t)
}
// words: no middle dots, no "Said openly"
for(const f of walk('src').filter(f=>/\.tsx?$/.test(f)&&!/test|admin/.test(f))){let t=fs.readFileSync(f,'utf8');const o=t
 t=t.replace(/[ \t]+·(?=[ {])/g,(m,i)=>/\n$/.test(t.slice(0,i))?m:',').replace(/Said openly: ?([a-z])/g,(_,c)=>c.toUpperCase());t=t.replace(/\{' '\}\n\s+·(?=[ {])/g,',').replace(/\} (<span className="road__sofar">)/,'}$1').replace(/>· the road so far/g,'>, the road so far');if(t!=o)fs.writeFileSync(f,t)}
let F=fs.readFileSync('src/core/fonts.ts','utf8').replace(/import '@fontsource\/cinzel\/700.css';\n/,'').replace('@fontsource/cinzel/900.css','./rakkas.css');fs.writeFileSync('src/core/fonts.ts',F)
const RK='../fonts/node_modules/@fontsource/rakkas';fs.mkdirSync('src/core/files',{recursive:true});for(const x of fs.readdirSync(RK+'/files'))fs.copyFileSync(RK+'/files/'+x,'src/core/files/'+x);const AS='node_modules/@fontsource/alegreya-sans/files/alegreya-sans-';for(const x of ['latin','latin-ext'])fs.copyFileSync(AS+x+'-800-normal.woff2','src/core/files/marks-'+x+'.woff2')
// Rakkas has no dotted letters (ḥ, ṣ) and its apostrophe reads as an accent: Alegreya Sans draws those
fs.writeFileSync('src/core/rakkas.css',"@font-face{font-family:Marks;font-weight:400;font-display:swap;src:url(./files/marks-latin.woff2);unicode-range:U+2018-201D}@font-face{font-family:Marks;font-weight:400;font-display:swap;src:url(./files/marks-latin-ext.woff2);unicode-range:U+100-2AF,U+1E00-1E9F,U+2C60-2C7F}"+fs.readFileSync(RK+'/400.css','utf8'))
// the outline: drawn by hand, straight inside, uneven outside
let s=7;const rn=()=>(s=(s*16807)%2147483647)/2147483647
const N=240,K=12
const edge=(fn)=>{let w=2;return Array.from({length:23},(_,i)=>{w=Math.max(0,Math.min(5.4,w+(rn()-.5)*4.2));const t=(i+1)*10;return fn(t,(t<24||t>216)?w*.5+.6:w)})}
const P=[[3,2],...edge((t,w)=>[t,w]),[N-2,4],...edge((t,w)=>[N-w,t]),[N-4,N-1],...edge((t,w)=>[N-t,N-w]),[1,N-3],...edge((t,w)=>[w,N-t])]
const mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2],f1=p=>p.map(v=>v.toFixed(1)).join(' ')
const ring='M'+f1(mid(P[P.length-1],P[0]))+P.map((p,i)=>'Q'+f1(p)+' '+f1(mid(p,P[(i+1)%P.length]))).join('')+'Z'
const svg=(b,w=N,h=N)=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${b}</svg>`
fs.writeFileSync('public/ink-line.svg',svg(`<path fill="#24160e" fill-rule="evenodd" d="${ring}M${K} ${K}V${N-K}H${N-K}V${K}Z"/>`))
fs.writeFileSync('public/brass-line.svg',svg(`<path fill="#e8a93a" fill-rule="evenodd" d="${ring}M${K} ${K}V${N-K}H${N-K}V${K}Z"/>`))
// grain: a few long strokes of a dry brush, seamless left to right
let g='';for(let i=0;i<11;i++){const y=6+i*11+rn()*5,x=rn()*260,l=70+rn()*150,b=(rn()-.5)*5;for(const o of [0,-320])g+=`<path d="M${(x+o).toFixed(0)} ${y.toFixed(1)}q${(l/2).toFixed(0)} ${b.toFixed(1)} ${l.toFixed(0)} 0" stroke-width="${(1+rn()*1.6).toFixed(1)}"/>`}
fs.writeFileSync('public/grain.svg',svg(`<g fill="none" stroke="#24160e" stroke-opacity=".34" stroke-linecap="round">${g}</g>`,320,128))
// a rule that says WAYMARK in Morse
let x=0,m2='';for(const c of '.-- .- -.-- -- .- .-. -.-'.split(' ')){for(const k of c){const w=k=='.'?5:15;m2+=`<path d="M${x+2} 4h${w-4}"/>`;x+=w+4}x+=9}
for(const [n,c] of [['light','#ffd36b'],['ink','#24160e']])fs.writeFileSync(`public/rule-${n}.svg`,svg(`<g stroke="${c}" stroke-width="4" stroke-linecap="round">${m2}</g>`,x-13,8))
fs.writeFileSync('src/core/unslop.css',fs.readFileSync(process.env.KIT+'/panels.css','utf8'))
let m=fs.readFileSync('src/main.tsx','utf8');fs.writeFileSync('src/main.tsx',m.replace("import { App }","import './core/unslop.css';\nimport { App }"))
