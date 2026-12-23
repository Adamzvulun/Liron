"""The Caravanserai's two rooms: inn_rooms.py <court|court_open|common> <w|p> [supersample].
court_open is the courtyard with its gate open and the first milestone passed: draw.py cuts those out."""
import sys,os
if __name__=='__main__': os.environ['SIZE']='1920x1080' if sys.argv[2]=='w' else '780x1688'
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from rooms import *

def seen(c,boxes,name,g):
    """draws, and boxes what that covers in the picture"""
    n=len(V); g(); x,y=zip(*(c.px(v) for v in V[n:])); boxes[name]=[min(x),min(y),max(x),max(y)]
def framed(c,boxes,name,px,py,rz,k,g):
    """a station's thing on the floor, and its box"""
    def placed():
        with c.at(px,py,rz,k): g()
    seen(c,boxes,name,placed)
def doors(gw,gh):
    """the gate shut: two leaves filling the arch"""
    plate(0,-.35,0,arch(0,.02,gw,gh,.3),[],.1,'#8A5530')
    for i in range(-3,4): box(i*gw/8,-.42,.04,.04,.02,gh*(.72 if i else .93),DARK,0)
    for z in(.22,.55): box(0,-.43,gh*z,gw*.94,.04,.13,'#4A3326',.6)
    for s in(-1,1): ball(s*.17,-.48,gh*.4,.08,GOLD,lw=.7)
def court(opened=False):
    """the Caravanserai's courtyard"""
    if P:
        c=Cam(p=30,ortho=9.2); base=652; o=warm; y=c.G(0,base)[1]; W=bay(c,base,5.6,12); h1,h2=3.0,2.6
        with W[0][1]: arcade(5.6,h1,h2,o,3,1,(0,)); gate(1.9,3.35,o,2.7,4.9); opened or doors(1.9,3.35)
        for i in(1,2):
            with W[i][1]: arcade(12,h1,h2,o,6,None,(0,3) if i==1 else (4,1))
        path(c,[(390,662),(388,740),(368,860),(415,1010),(452,1130),(395,1310),(440,1500),(410,1760)],.62)
        stations=dict(slate=(146,766,22,1.05,slate),fountain=(658,722,0,.93,fountain),scribe=(150,1090,-18,.9,scribe),well=(655,1090,-20,1,well)); low=dict(well=22,fountain=5)
        M=[(494,1042),(362,1041),(472,996),(340,994),(452,950),(330,718),(450,673),(336,672)]; pots=[(28,705),(752,700),(100,1456),(655,1464)]; k=.52; gy=444; gk=(1.9,3.35)
    else:
        c=Cam(p=30,ortho=20); base=470; o=warm; y=c.G(0,base)[1]; W=bay(c,base,8.4,17); h1,h2=2.7,2.3
        with W[0][1]: arcade(8.4,h1,h2,o,3,1,(0,2)); gate(2.3,3.9,o,3.2,5.0); opened or doors(2.3,3.9)
        for i in(1,2):
            with W[i][1]: arcade(17,h1,h2,o,7,None,(1,4) if i==1 else (5,2))
        path(c,[(960,480),(985,590),(900,720),(1010,880),(960,1010),(900,1200)],.8)
        stations=dict(slate=(640,540,22,1.12,slate),fountain=(1265,608,0,1.12,fountain),scribe=(308,769,26,1.05,scribe),well=(1590,769,-20,1.12,well)); low={}
        M=[(1112,905),(880,872),(1045,810),(812,776),(1035,695),(856,640),(1058,592),(862,540)]; pots=[(560,500),(1370,500),(60,770),(1870,790),(1290,960),(660,960)]; k=.95; gy=310; gk=(2.3,3.9)
    S={}; boxes={}
    for n,(px,py,rz,sk,g) in stations.items(): S[n]=(px,py); framed(c,boxes,n,px,py+low.get(n,0),rz,sk,g)
    for i,(px,py) in enumerate(M,1):
        framed(c,boxes,f'milestone{i}',px,py,0,k,lambda:milestone(opened and i==1))   # only the first: `open` would carry any other lamp beside the gate
        S[f'milestone{i}']=c.px((*c.G(px,py),.56*k))   # its lamp: where the cut-out is centered
    S['gate']=(960 if not P else 390,gy)               # where a trial's sign hangs
    S['doorway']=c.px((0,y-.35,gk[1]/2))               # the middle of the two leaves
    for i,p in enumerate(pots):
        pot={}; framed(c,pot,0,*p,0,1,lambda:planter(0,0,.5,s=i+2)); x0,y0,x1,y1=pot[0]
        for n,b in boxes.items(): assert x1<b[0] or x0>b[2] or y1<b[1] or y0>b[3] or y1<b[3],f'the planter at {p} stands in front of {n}'
    z=h1+h2-.25; cs=(RED,TEAL,GOLD,'#7A5A9C'); w=2.8 if P else 4.2; corners(c,base,2*w,h1+h2+.55,o['sand'])
    for s in(-1,1):
        L=3.0 if P else 7.6; a=(s*(1.3 if P else 1.55),y-.75,z); b=(s*(w+L*.707-.25),y-L*.707-.25,z); bunting(a,b,cs[::s],4 if P else 7,.7 if P else 1.0)
        for q_ in(a,b): ball(*q_,.09,DARK,lw=.7)
    tiles('#E6C48E','#E2BF88',5.6 if P else 8.4,y); roofs(c,5.6 if P else 8.4,y); S['_boxes']=boxes; return c,SUN,S
def court_open(): return court(opened=True)
def common():
    """the Caravanserai's common room, with the courtyard through its arches"""
    B,L,base=(4.6,12,640) if P else (7.6,17,470); c=Cam(p=30,ortho=9.2 if P else 20); W=bay(c,base,B,L); y=c.G(0,base)[1]; h=5.6 if P else 5.0; wall='#EFCB90'; S={}
    a=arch(0,-.2,3.0,4.7,.3) if P else arch(0,-.2,4.6,4.6,.15)
    with W[0][1]:
        plaster(B,h,wall,[a])
        out=arch(0,-.2,(3.0 if P else 4.6)+.5,(4.7 if P else 4.6)+.25,.3 if P else .15)[::-1]; inn=a[::-1]
        for i in range(1,len(out)-2,2):
            m,n,o_,d=out[i],out[min(i+2,len(out)-1)],inn[min(i+2,len(inn)-1)],inn[i]; add([(p[0],-.06,p[1]) for p in(m,d,o_,n)],[(0,1,2,3)],RED if (i//2)%2 else '#F7E2B4',.6)
        aw,sp=(3.0,2.45) if P else (4.6,1.65)
        for t in(-1,1): [box(t*(aw/2+.125),-.05,sp*k/5,.25,.06,sp/5,RED if k%2 else '#F7E2B4',.6) for k in range(5)]
        with at(-.75 if P else -1.3,1.5,.02,0,.42 if P else .52): fountain()
        with at(0,3.1,.02,0,.62 if P else .7): arcade(14,2.7,2.3,warm,7,3,(1,5)); gate(2.0,3.0,warm,2.8,3.9)
    for i in(1,2):
        n=3 if P else 4; 
        with W[i][1]:
            plaster(L,h,wall); X=[-L/2+L*(j+.5)/(n+1)+.3 for j in range(n+1)]
            for x in X:
                plate(x,-.04,1.5,arch(0,-.12,1.5,2.5,.3),[],.14,DARK); plate(x,-.1,1.5,arch(0,0,1.22,2.2,.3),[],.1,'#FFC24D',em=.55,lw=.7)
                for k in range(-1,3):
                    for t in(-1,1): beam((x-.6,-.18,2.2+k*.5-.4*t),(x+.6,-.18,2.2+k*.5+.4*t),.055,DARK,.03,lw=0) if -1<k<2 or k==0 else None
                box(x,-.2,1.3,1.7,.4,.12,DARK,.8)
            if L>12 or 1:
                for x in [(p+r)/2 for p,r in zip(X,X[1:])]: plate(x,-.07,2.0,rect(0,0,.8,1.5),[],.08,RED if i==1 else TEAL,.9); plate(x,-.12,2.12,rect(0,0,.56,1.26),[],.03,GOLD,.5); plate(x,-.14,2.22,rect(0,0,.42,1.06),[],.03,RED if i==1 else TEAL,.5); box(x,-.08,3.5,1.0,.08,.08,DARK,.7)
    with at(0,y): quad(-9,9,.2,9,.012,'#E6C48E',.8)
    if P:
        stations=dict(innkeeper=(200,781,20,.95,innkeeper),singer=(590,800,0,.95,oud),coffee=(195,1089,0,.95,coffee),storyteller=(590,1085,12,.85,storyteller)); rr=(395,1000,3.4); hang=((250,430),(530,430)); trial=(200,490)
    else:
        stations=dict(innkeeper=(695,675,20,1.12,innkeeper),singer=(1280,546,0,1.2,oud),coffee=(348,768,0,1.25,coffee),storyteller=(1560,768,14,1.12,storyteller)); rr=(960,790,3.5); hang=((560,250),(1360,250),(300,400),(1620,400)); trial=(660,387)
    boxes={}
    for n,(px,py,rz,k,g) in stations.items(): S[n]=(px,py); framed(c,boxes,n,px,py,rz,k,g)
    S['trial']=trial; S['_boxes']=boxes   # a regular's trial: its own sign, over the innkeeper's table
    x,yy=c.G(rr[0],rr[1]); round_rug(x,yy,rr[2],'#A8382E','#C8453A',GOLD)
    for px,py in hang: x,yy=c.G(px,py+230); hanging(x,yy,2.6 if P else 2.7,1.5)
    boards('#B97B48')
    return c,SUN,S
if __name__=='__main__':
    os.makedirs('out',exist_ok=True); k,s=sys.argv[1:3]; ss=float(sys.argv[3]) if len(sys.argv)>3 else 2; c,sv,S=globals()[k](); print(k,s,len(F),'faces'); json.dump(S,open(f'out/{k}-{s}.json','w')); c.shoot(f'out/{k}-{s}.exr',sv,ss)
