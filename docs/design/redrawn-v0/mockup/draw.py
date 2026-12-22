import sys; from ink import *
name,ss=sys.argv[1],int(sys.argv[2]); room=len(name)>1; k='A' if room or name in 'DEGS' else name; P=load(f'out/{name}.exr'); H,W=P['z'].shape; u=ss
if k=='B': P=warp(P,1.1*u,46*u,3)
col,n,z,pos,em=P['c'].copy(),P['n'],P['z'],P['pos'],P['d'][...,2]; bg=z>1e4; e=(em>0)[...,None]
sv=dict(A=(-.62,-.42,.66),B=(-.62,-.62,.55),C=(-.7,-.5,.5))[k]; sv=np.array(sv)/np.linalg.norm(sv); nl=(n*sv).sum(-1); lit=(P['l']>.35*np.maximum(nl,.02))&(nl>.02)
face=np.abs(P['d'][...,1]-.93)<.01; lit|=face&(nl>.02)   # no stray shadows on a face
yy,xx=np.mgrid[0:H,0:W].astype('f'); fx,fy=xx/W,yy/H; up=n[...,2]
if k=='A':
    t=np.where(nl>.62,1.04,np.where(nl>.35,1.0,np.where(nl>.02,.90,.80))); s=np.where(lit|(nl<=.02),1,.74); m=(t*s)[...,None]; shade=m+(1-m)*np.array([.10,.0,.10])*1; img=col*shade
    img*=1+.016*noise(H,W,160*u,4)[...,None]*(up>.9)[...,None]
    hz=np.clip((.62-fy)/.62,0,1)[...,None]**1.5*(0 if room or name=='S' else .42); img=img*(1-hz)+np.array([.99,.87,.66])*hz; ink=h2('#2A1810'); wd=(1.55,1.05,.6)
    vg=1-.30*np.clip(np.hypot((fx-.52)/.75,(fy-.62)/.75)-.55,0,1)[...,None]
if k=='B':
    # brush shading: two tones, the shadow leaning to plum, a brushed edge
    br=noise(H,W,9*u,8,3)*.05*(up<.8); t=np.where(nl+br>.45,1.0,np.where(nl+br>.08,.88,.66)); s=np.where(lit|(nl<=.08),1,.66); m=(t*s)[...,None]; img=col*(m+(1-m)*np.array([.22,.02,.26]))
    img*=1+.05*nd.zoom(noise(H//2,W//2,34*u,5,3),2,order=1)[:H,:W,None]
    d=np.clip((z-34)/110,0,1)[...,None]**.6*.62; img=img*(1-d)+np.array([.99,.86,.66])*d; ink=h2('#24120E'); wd=(3.0,1.7,.95); vg=1
    sky=np.clip(fy/.42,0,1)[...,None]; q=(sky*6+noise(H,W,150*u,6)[...,None]*.35).round()/6; img[bg]=(h2('#58B4C4')*(1-q)+h2('#FFE2A4')*q)[bg]
if k=='C':
    t=np.where(nl>.40,1.0,np.where(nl>.02,.80,.62)); s=np.where(lit|(nl<=.02),1,.70); m=(t*s)[...,None]; img=col*(m*np.array([1,.86,.80])+(1-m)*np.array([.36,.16,.46]))*.94
    d=np.clip((z-26)/120,0,1)[...,None]**.7*.66; img=img*(1-d)+np.array([.80,.46,.46])*d; ink=None; vg=1
    sky=np.clip(fy/.40,0,1)[...,None]; q=(sky*7+noise(H,W,190*u,6)[...,None]*.3).round()/7; img[bg]=(h2('#4B3570')*(1-q)+h2('#F39A5E')*q)[bg]
gl=col*1.0; img=np.where(e&~bg[...,None],gl*(1-.0),img)
if k in 'BC':
    def cloud(cx,cy,r,c,c2):
        m=np.zeros((H,W),bool); mm=m.copy()
        for a,b,q in((-1.5,.12,.62),(-.75,-.18,.85),(.1,-.38,1.05),(.95,-.1,.8),(1.7,.16,.55)):
            X,Y=(cx+a*r)*u,(cy+b*r)*u; m|=(np.hypot(xx-X,yy-Y)<q*r*u)&(yy<(cy+.42*r)*u); mm|=(np.hypot(xx-X+.12*r*u,yy-Y+.2*r*u)<q*r*.9*u)&(yy<(cy+.42*r)*u)
        m&=bg; img[m]=h2(c2); img[mm&m]=h2(c); return m
    cl=[cloud(*a,*(('#FFF8E6','#F3D3B4') if k=='B' else ('#C9718A','#9A5088'))) for a in((190,105,62),(1290,75,72),(1660,150,48),(960,175,38))]
    if k=='B':
        sun=(np.hypot(xx-400*u,yy-190*u)<52*u)&bg&~np.any(cl,0); img[sun]=h2('#FFF1B8')
if ink is not None:
    a,b,c=edges(P,.62,.035 if k=='B' else .02)
    if k=='A': a=a|False
    if k=='B':
        for m in cl: b|=m^nd.binary_erosion(m,iterations=1)
        v=np.clip(1+.38*noise(H,W,26*u,12),.6,1.7); fade=np.clip(1.15-(z-30)/160,.45,1); fade[bg]=.6
    else: v=1; fade=1 if room or name=='S' else np.clip(.55+fy*.8,.5,1)
    A_=np.zeros((H,W),'f')
    for m,w in zip((a,b,c),wd): A_=np.maximum(A_,np.clip(w*u*v*fade-nd.distance_transform_edt(~m)+.5,0,1))
    dd=(z*0 if room or name=='S' else np.clip((z-40)/140,0,.6) if k=='B' else np.clip((.5-fy),0,.5)*.9)[...,None]; ic=ink*(1-dd)+np.array([.55,.36,.28])*dd; A_=A_[...,None]; img=img*(1-A_)+ic*A_
# lamplight
g=np.where(bg,0,np.clip(em,0,1.6)); G1=blur(g,14*u); G2=blur(g,70*u); amb=dict(A=(.30,.35),B=(.30,.35),C=(.85,1.5))[k]; g=(np.clip(G1*amb[0]+G2*amb[1],0,1))[...,None]; img=img+(1-img)*g*np.array([1,.62,.20])*.62
if k=='C':
    for x,y,rx,ry,a in((1245,745,420,120,.42),(330,960,330,90,.32),(1650,955,380,90,.32),(1000,930,360,120,.22)): p=np.clip(1-np.hypot((xx/u-x)/rx,(yy/u-y)/ry),0,1); p=(p*4).round()/4; img=img+(1-img)*(p*a)[...,None]*np.array([1,.62,.25])*(up>.8)[...,None]
    r=np.random.default_rng(2)
    for _ in range(46):
        x,y=r.uniform(0,1920),r.uniform(0,250)
        s=(np.abs(xx-x*u)+np.abs(yy-y*u)<r.uniform(1.6,3.4)*u)&bg&~np.any(cl,0); img[s]=h2('#FFE9B0')
if name.startswith('wares'):   # things on their own: clear paper around them
    al=np.maximum(~bg,A_[...,0]); big=Image.fromarray((np.dstack([np.clip(img,0,1),al])*255).astype('u1'),'RGBA'); w5=W//5
    for i in range(5): t=big.crop((i*w5,0,(i+1)*w5,H)); t.crop(t.getbbox()).save(f'out/ware{i+1}.png')
    big.save(f'out/{name}.png'); sys.exit()
img=img*vg; save(img,f'out/{name}.png',ss)
