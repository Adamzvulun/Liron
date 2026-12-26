"""The dice table, three ways: from above, across from Abu Sami, and the carved board."""
from kit import *
W,H=toon.W,toon.H

def notice(c,S,name,x,y,z,w,d,c1=DEEP):
    slab_(x,y,z,w,d,.02,'#94602F',.14); slab_(x,y,z+.02,w-.09,d-.09,.012,c1,.11,.7); S[name]=where(c,x,y,z+.03,w,d)
def where(c,x,y,z,w,d):
    a=c.px((x-w/2,y+d/2,z)); b=c.px((x+w/2,y-d/2,z)); return [a[0]/W,a[1]/H,(b[0]-a[0])/W,(b[1]-a[1])/H]

# ---- A: the table from above. Everything is a place on its wood
def above(state='open'):
    c=Cam(p=60,ortho=4.6 if P else 11.2); z=.72; S={}; u=toon.W/c.o; ky=math.sin(R(60))
    g=lambda px,py:c.G(px,py,z)
    x0,y0=g(W/2,H*.5); k=(0,0)
    # the top: planks along it, a carved rim, on the floor of the common room
    left,right,top,low=((14,766,22,1290) if P else (96,1824,44,1010)); (ax,ay),(bx,by)=g(left,top),g(right,low); w,d=bx-ax,ay-by; cx,cy=(ax+bx)/2,(ay+by)/2
    box(cx,cy,z-.2,w,d,.2,'#8A5530'); n=4 if P else 7
    for i in range(n): dd=(d-.26)/n; quad(ax+.13,bx-.13,by+.13+i*dd,by+.13+(i+1)*dd,z+.002,tint('#A56B3C',(1,.96,1.04,.98)[i%4]),.6)
    for a,b_,e,f in((cx,ay-.065,w,.13),(cx,by+.065,w,.13),(ax+.065,cy,.13,d),(bx-.065,cy,.13,d)): box(a,b_,z,e,f,.05,'#7A4A28',.9)
    for sx in(-1,1):
        for sy in(-1,1): lathe(cx+sx*(w/2-.065),cy+sy*(d/2-.065),z+.05,[(.09,0),(.09,.02),(.03,.05)],GOLD,12,lw=.6)
    Z=z+.004
    if P: tx,ty,r=195*2,292,.98
    else: tx,ty,r=960,270,1.12
    X,Y=g(tx,ty); tray(X,Y,Z,r); S['tray']=[tx/W,ty/H]
    if state=='called': dice_cup(X,Y,Z+.13,1.0)
    else: die(X-.36,Y-.2,Z+.12,.4,5,3,18); die(X+.24,Y+.12,Z+.12,.4,3,6,-24); dice_cup(X+(.62 if not P else .5),Y+(.55 if not P else .5),Z+.12,.62,True)
    # the three places
    ww,hh=(216,320) if P else (500,300); xs=(390-234,390,390+234) if P else (960-548,960,960+548); yy=970 if P else 800
    for name,x in zip(('under','seven','over'),xs): a,b_=g(x,yy); notice(c,S,name,a,b_,Z,ww/u,hh/u/ky,BOARD)
    # the stakes, in three hollows
    if P: st=[(156,1192,1),(390,1192,2),(624,1192,4)]; sw,sh=216,108
    else: st=[(292,190,1),(292,310,2),(292,430,4)]; sw,sh=300,104
    for i,(x,y,m) in enumerate(st):
        a,b_=g(x,y); notice(c,S,f'stake{i}',a,b_,Z,sw/u,sh/u/ky); q_=g(x-(62 if P else 84),y+6); coins(*q_,Z+.03,m,.15 if P else .17,i)
    a,b_=g(390 if P else 960,730 if P else 556); notice(c,S,'gold',a,b_,Z,(716 if P else 1040)/u,(104 if P else 92)/u/ky)
    # the bet on its place
    a,b_=g(xs[2]+(70 if P else 170),yy+(-104 if P else -78)); coins(a,b_,Z+.03,2,.15 if P else .19,7)
    if not P:
        a,b_=g(1480,206); 
        with at(a,b_,Z): dallah(0,0,0,1.0)
        for x,y in((1650,190),(1700,300)): a,b_=g(x,y); tea(a,b_,Z,1.25)
        S['call']=[1330/W,330/H,440/W,170/H]
    else:
        for x,y in((680,130),): a,b_=g(x,y); tea(a,b_,Z,1.25)
        a,b_=g(96,250)
        with at(a,b_,Z,0,.8): dallah(0,0,0,1)
    for x,y,cc in(((60,1440,RED),(720,1440,TEAL)) if P else ((60,1120,RED),(1010,1130,GOLD),(1890,1090,TEAL),(30,300,TEAL))): 
        a,b_=c.G(x,y); cushion(a,b_,.75,cc)
    boards('#8E5C36'); return c,SUN,S

# ---- B: across from Abu Sami, who throws the dice under his cup and calls them
def sami(state):
    arms={'cup':('table','cup'),'win':('open','table'),'loss':('open','table'),'closed':('cup','lap')}[state]
    person(coat='#7C3B2A',skin='tan',hair='#D9D3C8',do='crop',beard='full',hat=('cap','#5F7A3C'),arms=arms,w=1.12,trim='#EADBB8',scarf='#EADBB8',face='cheerful' if state!='loss' else 'calm',turn=6 if P else 12,holds=1 if state=='closed' else None)
def regular(state='cup'):
    """state: cup, win, loss, closed (he has his coffee), today (he has gone home)"""
    S={}
    if P: c=Cam(p=30,ortho=4.3); base=372; B,L,h=5.4,6,6; cx,cy=390,560; tw,td=3.3,1.75
    else: c=Cam(p=30,ortho=9.3); base=560; B,L,h=7.6,8,6; cx,cy=640,800; tw,td=4.1,1.9
    late=state=='today'; wall='#D9AA6C'
    W_=bay(c,base,B,L); th=.72; T=th+.12
    with W_[0][1]:
        plaster(B,h,wall); joint(B,h)
        wx=(-1.35,1.35) if P else (-2.35,2.5)
        for i,x in enumerate(wx):
            plate(x,-.04,1.5,arch(0,-.12,1.3,2.2,.3),[],.14,DARK); plate(x,-.1,1.5,arch(0,0,1.04,1.92,.3),[],.1,'#FFC24D' if not late else '#5B3A33',em=.5 if not late else 0,lw=.7)
            for k in range(-1,3):
                for t in(-1,1): beam((x-.5,-.18,2.1+k*.45-.35*t),(x+.5,-.18,2.1+k*.45+.35*t),.05,DARK,.03,lw=0) if -1<k<2 or k==0 else None
            box(x,-.2,1.32,1.5,.4,.12,DARK,.8)
        # the coffee corner's shelf, with its cups
        sx=0 if P else .15; box(sx,-.2,1.75 if P else 1.95,1.0 if P else 1.9,.4,.09,DARK)
        for i in range(2 if P else 4): x=sx+(-.25+.5*i if P else -.66+.44*i); (jug(x,-.2,1.84 if P else 2.04,(TEAL,'#C2703F',GOLD,RED)[i],.9))
        for x in ((0,) if P else (-1.05,1.35)): lamp_on_rope(x,2.75 if P else 2.9,.85)
    for i in(1,2):
        with W_[i][1], at(0,0,.004): plaster(L,h,wall)
    X,Y=c.G(cx,cy)
    with at(X,Y):
        table(tw,td,th,leg=.2)
        for s in(-1,1):   # a carved edge
            for i in range(9 if P else 11): 
                n=9 if P else 11; plate((i-(n-1)/2)*(tw-.3)/n,-td/2-.012,T-.06,[(-.07,0),(0,-.045),(.07,0),(0,.045)],[],.012,GOLD,0) if s>0 else None
        pw,ph=(3.0,.62) if P else (3.1,.56); y0=-td/2-.1; plate(0,y0,T-.24-ph,rect(0,0,pw,ph),[],.08,'#94602F'); plate(0,y0-.05,T-.24-ph+.045,rect(0,0,pw-.09,ph-.09),[],.03,DEEP,.7)
        p0,p1=c.px((X-pw/2,Y+y0-.06,T-.24)),c.px((X+pw/2,Y+y0-.06,T-.24-ph)); S['gold']=[p0[0]/W,p0[1]/H,(p1[0]-p0[0])/W,(p1[1]-p0[1])/H]
        tx,ty=0,-.12; tray(tx,ty,T,.74); S['tray']=[c.px((X+tx,Y+ty,T))[0]/toon.W,c.px((X+tx,Y+ty,T))[1]/toon.H]
        if state=='cup': dice_cup(tx+.1,ty+.16,T+.12,.95)
        if state in('win','loss'):
            a,b_=((5,3) if state=='win' else (2,4)); die(tx-.3,ty-.12,T+.12,.38,a,6 if a==5 else 3,20); die(tx+.22,ty-.02,T+.12,.38,b_,2 if b_==3 else 1,-22); dice_cup(tx+1.05,ty+.05,T,.85,True)
        if state=='closed': dice_cup(tx,ty+.05,T+.12,.8); die(tx-.13,ty+.05,T+.12+.53,.2,6,2,10); die(tx+.1,ty+.05,T+.12+.53,.2,1,3,-14)
        if late: dice_cup(tx+.05,ty+.05,T+.12,.8,True); die(tx-.45,ty-.1,T+.12,.2,1,2,15)
        far=td/2+.16
        with at(0,far+.3): bench(1.5)
        if not late:
            with at(0,far): sami(state)
        s=1.2 if P else 1.62
        with at(-s,.35,T): dallah(0,0,0,.95)
        tea(s-.05,.2,T,1.3)
        tea(-s+.35,-.52,T,1.3)
        if late: candle(s-.4,-.4,T,.2)
        else: coins(s-.1,-.5,T,3,.13,3); coins(s-.42,-.6,T,1,.13,4)
        if not P:
            with at(-2.1,-td/2-1.25,0,0,1): cushion(0,0,.62,TEAL)
            with at(1.7,-td/2-1.35,0,0,1): cushion(0,0,.62,RED)
    if not P: x,y=c.G(640,990); round_rug(x,y,2.9,'#A8382E','#C8453A',GOLD)
    boards('#A56B3E'); return c,SUN,S

# ---- C: the board, two leaves like a backgammon case. 36 inlaid tiles show every way the dice can fall
WAYS=[1,2,3,4,5,6,5,4,3,2,1]
def marquetry(x0,y0,x1,y1,z,w=.2):
    """a band of inlaid diamonds"""
    a,b=Vector((x0,y0)),Vector((x1,y1)); L=(b-a).length; n=max(1,round(L/w/1.25)); rz=math.degrees(math.atan2(y1-y0,x1-x0))
    for i in range(n):
        p=a.lerp(b,(i+.5)/n); s=L/n
        with at(p[0],p[1],z,rz): flat([(-s*.44,0),(0,-w*.34),(s*.44,0),(0,w*.34)],0,PEARL if i%2 else '#D9A24A',.25,.006); flat([(-s*.16,0),(0,-w*.13),(s*.16,0),(0,w*.13)],.006,'#3B2418',0,.004)
def leaf(c,cx,cy,w,d,z,floor):
    rim=.26; box(cx,cy,z-.3,w,d,.3,'#6E4326'); 
    for a,b_,e,f in((cx,cy+d/2-rim/2,w,rim),(cx,cy-d/2+rim/2,w,rim),(cx-w/2+rim/2,cy,rim,d-2*rim),(cx+w/2-rim/2,cy,rim,d-2*rim)): box(a,b_,z,e,f,.14,'#4A2C1C',.9)
    quad(cx-w/2+rim,cx+w/2-rim,cy-d/2+rim,cy+d/2-rim,z+.01,floor,.6); q_=rim/2
    for s in(-1,1): marquetry(cx-w/2+rim,cy+s*(d/2-q_),cx+w/2-rim,cy+s*(d/2-q_),z+.142); marquetry(cx+s*(w/2-q_),cy-d/2+rim,cx+s*(w/2-q_),cy+d/2-rim,z+.142)
    for sx in(-1,1):
        for sy in(-1,1): 
            with at(cx+sx*(w/2-q_),cy+sy*(d/2-q_),z+.142,45): box(0,0,0,.13,.13,.012,PEARL,.4)
def case(state='open'):
    c=Cam(p=60,ortho=4.6 if P else 11.6); S={}; z=.5; u=toon.W/c.o; ky=math.sin(R(60)); g=lambda px,py:c.G(px,py,z)
    if P: l1,l2=(390,268,752,470),(390,884,752,752)   # center and size, in the picture's pixels
    else: l1,l2=(486,570,790,850),(1392,570,970,850)
    for i,(x,y,w,h) in enumerate((l1,l2)): a,b_=g(x,y); leaf(c,a,b_,w/u,h/u/ky,z,'#8A5530' if i else '#8E2F26')
    # brass hinges between the leaves
    for t in(-1,1):
        a,b_=g(390+t*230,505) if P else g(888,570+t*230); box(a,b_,z,.42 if P else .16,.16 if P else .42,.17,GOLD,.8)
    x,y,w,h=l1; X,Y=g(x,y-(20 if P else 60)); S['tray']=[x/W,y/H]; Z=z+.012
    X,Y=g(236,268) if P else g(486,392)
    e=1.02 if P else 1.62; flat([(-e*1.15,0),(0,-e*.8),(e*1.15,0),(0,e*.8)],Z,'#A8382E',.6,.004,X,Y); flat([(-e*.95,0),(0,-e*.66),(e*.95,0),(0,e*.66)],Z+.004,'#8E2F26',.5,.004,X,Y) # a plain woven diamond
    if state=='called': dice_cup(X,Y,Z,1.1)
    else: s=.42 if P else .52; die(X-s*.95,Y-.16,Z,s,5,3,17); die(X+s*.7,Y+.12,Z,s,3,6,-24); dice_cup(X+(.95 if P else 1.25),Y+(.35 if P else .75),Z,.72 if P else .85,True)
    # the 36 tiles, one for each way
    x,y,w,h=l2; col=(60 if P else 78); th=(36 if P else 62); y0=(812 if P else 590); x0=x-5*col
    S['col']=[x0/W,col/W,(y0+10)/H]
    for i,n in enumerate(WAYS):
        cc=TEAL if i<5 else PEARL if i==5 else '#C8453A'
        for j in range(n):
            a,b_=g(x0+i*col,y0-th*(j+.5)); s=(col-8)/u; t=(th-7)/u/ky; box(a,b_,Z,s,t,.03,tint(cc,1.05 if (i+j)%2 else .95),.6); 
            with at(a,b_,Z+.03): flat([(-s*.16,0),(0,-t*.18),(s*.16,0),(0,t*.18)],0,tint(cc,.72),0,.004)
    if state!='called': 
        a,b_=g(x0+6*col,y0-th*5.62); lathe(a,b_,Z,[(.15,0),(.15,.05),(.07,.09),(.06,.24),(.12,.33),(.08,.46),(.01,.5)],GOLD,14,lw=.8); S['peg']=[(x0+6*col)/W,(y0-th*5.6)/H]
    a,b_=g(x,y0+(32 if P else 36)); notice(c,S,'numbers',a,b_,Z,(col*11+16)/u,(48 if P else 52)/u/ky)
    if P: nx=[(134,216),(390,264),(646,216)]; ny,nh=988,216; nx=[(163,206),(390,216),(617,206)]
    else: nx=[(1108,290),(1392,250),(1676,290)]; ny,nh=794,250
    for (a_,w_),name in zip(nx,('under','seven','over')): a,b_=g(a_,ny+(14 if P else 0)); notice(c,S,name,a,b_,Z,w_/u,nh/u/ky,BOARD)
    a,b_=g(nx[2][0]+(64 if P else 96),ny-(76 if P else 92)); coins(a,b_,Z+.03,2,.15 if P else .19,7)
    if P: st=[(140,1340),(390,1340),(640,1340)]; sw,sh=220,110
    else: st=[(250,902),(486,902),(722,902)]; sw,sh=206,96
    a,b_=g(390,1294) if P else (0,0)
    if P: box(a,b_-.05,z-.3,752/u,220/u/ky,.3,'#7A4A28')     # the drawer pulled out in front, for the coins
    for i,((a_,yy),m) in enumerate(zip(st,(1,2,4))): 
        zz=Z; a,b_=c.G(a_,yy,z); notice(c,S,f'stake{i}',a,b_,zz,sw/u,sh/u/ky); q_=c.G(a_-58,yy+6,z); coins(*q_,zz+.03,m,.15 if P else .17,i)
    a,b_=g(390,1164) if P else g(486,790); notice(c,S,'gold',a,b_,Z,(660 if P else 678)/u,(84 if P else 92)/u/ky)
    # the table it lies on
    quad(-30,30,-30,30,0,'#B07A48',0); 
    for i in range(-14,15): box(0,i*1.25,0,60,.02,.004,'#8A5A34',0)
    return c,SUN,S
SCENES=dict(above=above,regular=regular,case=case)
