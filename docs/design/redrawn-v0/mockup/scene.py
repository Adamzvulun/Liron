import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from places import *
import json
warm=dict(plaster='#F6E3B8',stone='#CDB48C',beam='#6E4326',roof='#C8453A',roof2='#C2503A',shutter='#2A8C96',door='#8A5530',glass='#FFC24D',tstone='#BDB0A0',troof='#2A8C96',sand='#EBC98C',dome='#C8453A',tile='#1F7C86',soil='#A87848',arena='#E3C594')
q=random.Random(9)
def A():
    """from the corner, like the reworked house"""
    c=Cam(p=30,ortho=29.5); o=dict(warm,side=1,house=(4.3,4.3,2.3,2.2,2.3,.45),tower=(1.55,1.25,7.2,1.05),tprof=[(1.62,0),(.95,.95),(.1,2.7)],khan=(9.4,5.2,4.5,3.9,5.3,2.2,3.7),domes=(1.45,.8),rows=6)
    with c.at(425,850,45,.98): house(o)
    with c.at(712,665,0,.88): tower(o)
    with c.at(1150,700,-45,.92): khan(o)
    with c.at(850,775,45,1.0): board(o)
    with c.at(1610,935,-45,.98): stall(o,'#D24A38')
    with c.at(1800,755,-45,.98): stall(o,'#2A8C96',1,3.2)
    with c.at(600,1010,45,.8): plot(o)
    with c.at(1330,1030,45,.8): plot(o)
    x,y=c.G(1010,945); compass(x,y,2.3,0)
    with c.at(1010,955,0,1.0): person(0,0,.13,18,1,hs=1.0)
    with c.at(1140,918,0,.97): person(0,0,.13,-22,1,'nour')
    for px,py in((165,940),(1455,985),(1400,1000)): x,y=c.G(px,py); barrel(x,y,.95)
    with c.at(1610,650,0,.8): palm(4.8)
    with c.at(300,470,0,.62): arena(o,8.0,3)
    # streets of small houses, on the same corner grid
    for a in range(-20,21):
        for b in range(-20,24):
            X=(a-b)*3.1; Y=(a+b)*3.1+3; px,py=c.px((X,Y,0)); 
            if not(-150<px<2070 and -160<py<1200): continue
            bad=(470<py and 60<px<1900) or (px<640 and 150<py<600) or (560<px<860 and py>330) or (820<px<1500 and py>400) or (px<640 and 560<py) or (px>=1500 and py>560) or py>640
            if bad or q.random()<.08: 
                if not bad:
                    with at(X,Y+1): cypress(q.uniform(2.6,3.4))
                continue
            with at(X,Y,0,q.choice((45,-45)),q.uniform(.86,1)): cottage(o,q.choice(['#C8453A','#D0703A','#2A8C96','#7A5A9C','#C8453A','#D0703A']),q.uniform(2.7,3.2),q.uniform(2.8,3.3),q.uniform(1.9,3.2),q.uniform(1.4,1.8),q.random()<.25)
    for i in range(170):
        px,py=q.uniform(0,1920),q.uniform(560,1070)
        if math.hypot((px-1010)/310,(py-945)/160)<1: continue
        X,Y=c.G(px,py)
        for k in range(q.choice((2,3,4))): slab(X+.84*k,Y+.5*(k%2),.4,.33,'#D9B27A',i*9+k)
    for px,py,r in((0,1060,1.5),(1915,1050,1.6)): x,y=c.G(px,py); bush(x,y,0,r,seed=3)
    add([(-60,-30,0),(60,-30,0),(60,90,0),(-60,90,0)],[(0,1,2,3)],'#E2BF88',-1)
    return c,(-.62,-.42,.66)
def B():
    """storybook: crooked, chunky, brush-inked"""
    c=Cam(6.6,6.5,32); o=dict(warm,house=(4.1,4.2,2.2,2.5,3.7,.55),tower=(1.75,1.12,6.4,1.18),tprof=[(1.95,0),(1.15,.7),(.6,1.9),(.1,3.6)],khan=(9.0,5,4.3,4.2,5.4,2.75,4.3),domes=(1.75,.85),rows=6,tw=.8,sag=.22,onion=.32,domeh=1.35,pt=.45,doorh=2.05,plaster='#FBE7B6',roof='#D2452F',troof='#1F93A0',sand='#F2CD86',tstone='#CBB9A2',stone='#D8B98A',dome='#D2452F',tmarks=20)
    with c.at(300,925,-12,.80,wonk(.20,.55,8)): house(o)
    with c.at(722,668,0,1.0,wonk(.0,-.55,11)): tower(o)
    with c.at(1245,712,6,.95,wonk(.07,-.12,6)): khan(o)
    with c.at(884,802,-8,1.0,wonk(.16,.12,3)): board(o)
    with c.at(1650,932,-10,1.0,wonk(.12,-.2,3)): stall(o,'#D2452F')
    with c.at(1850,815,-20,1.0,wonk(.12,.2,3)): stall(o,'#1F93A0',1,3.2)
    with c.at(640,1012,5,.9,wonk(.1,.1,2)): plot(o)
    with c.at(1300,1006,-6,.9,wonk(.1,-.1,2)): plot(o)
    x,y=c.G(1010,935); compass(x,y,1.95,8)
    with c.at(1000,950,0,.80): person(0,0,.13,8,1,hs=1.22)
    with c.at(1160,958,0,.76): person(0,0,.13,-14,1,'nour',1.18)
    for px,py in((128,925),(1425,945)): x,y=c.G(px,py); barrel(x,y,1.1)
    with c.at(1500,712): palm(5.2)
    with c.at(250,455,0,1.5): 
        with at(0,8): arena(o,8.2,3,2.6)
    for py,k,xs in((590,1.0,[60,1840]),(520,1.1,[470,900,1620,1950]),(470,1.2,[560,820,960,1480,1740]),(435,1.3,[640,1030,1160,1330,1580,1860])):
        for px in xs:
            with c.at(px,py,q.uniform(-25,25),k*q.uniform(.9,1.1),wonk(q.uniform(.12,.25),q.uniform(-.5,.5),5)): cottage(o,q.choice(['#D2452F','#E07A3A','#1F93A0','#8460A8']),q.uniform(2.6,3.2),2.8,q.uniform(2.3,3.2),q.uniform(2.3,3.1),q.random()<.2)
    for px,py,h in((1000,560,3.4),(520,560,3),(1560,540,3.5)):
        with c.at(px,py,0,1.1): cypress(h)
    cob(c,'#DDB57C',420,(720,1075),(1010,935,300,120))
    for px,py,r in((-10,1050,1.15),(1925,1070,1.3)): x,y=c.G(px,py); bush(x,y,.0,r,'#5F9440',3)
    ground('#E8C48A'); hills('#A9A0C6','#C6B98E',.75); return c,(-.62,-.62,.55)
def C():
    """evening: soft round shapes, no outlines, lamplight"""
    c=Cam(9,12,32); o=dict(warm,house=(4.5,4.3,2.1,2.2,2.6,.6),tower=(1.75,1.5,6.0,1.3),tprof=[(2.0,0),(1.5,.95),(.85,1.75),(.1,2.35)],khan=(9.6,5,4.0,4.3,4.8,2.7,3.9),domes=(1.9,1.0),rows=4,tw=1.1,onion=.0,domeh=1.0,pt=.0,round=1,tmarks=14,plaster='#F7DDB0',tstone='#C2A6A0',stone='#CFA98A',beam='#7A4433',roof='#C9443C',roof2='#C9443C',troof='#20808A',sand='#EDBE84',dome='#C9443C',lattice='#FFC765',arena='#C99A8A')
    with c.at(318,925,-10,.90): house(o)
    with c.at(706,650,0,.90): tower(o)
    with c.at(1245,712,5,.86): khan(o)
    with c.at(884,803,-7,.95): board(o)
    with c.at(1650,930,-9,.98): stall(o,'#C9443C')
    with c.at(1842,815,-20,.98): stall(o,'#20808A',1,3.2)
    with c.at(640,1012,4,.9): plot(o)
    with c.at(1300,1006,-6,.9): plot(o)
    x,y=c.G(1010,930); compass(x,y,2.05)
    with c.at(1000,945,0,.78): person(0,0,.13,8,1,hs=1.32)
    with c.at(1155,955,0,.74): person(0,0,.13,-14,1,'nour',1.28)
    for px,py in((128,925),(1425,945)): x,y=c.G(px,py); barrel(x,y,1.1)
    with c.at(1505,712,0,.95): palm(5)
    with c.at(330,455,0,1.12): 
        with at(0,8): arena(o)
    for py,k,xs in((600,.9,[50,1810,1950]),(520,.98,[80,870,1670,1830]),(455,1.02,[580,905,1010,1560,1720,1880]),(405,1.1,[540,660,790,920,1040,1160,1430,1560,1690,1820])):
        for px in xs:
            with c.at(px,py+q.uniform(-6,6),q.uniform(-24,24),k*q.uniform(.92,1.12)): cottage(o,q.choice(['#C9443C','#D4733F','#20808A','#7C559A']),q.uniform(2.7,3.4),3,q.uniform(2.2,3.3),q.uniform(1.5,1.9),q.random()<.3)
    for px,py,h in((985,600,3.4),(1565,560,3.2),(480,560,3),(1040,520,3.3),(820,470,3.3)):
        with c.at(px,py): cypress(h,'#3F6E54')
    cob(c,'#D8A67C',360,(700,1075),(1010,930,320,150))
    for px,py,r in((-10,1050,1.3),(1925,1070,1.4)): x,y=c.G(px,py); bush(x,y,.0,r,'#3F7A52',3)
    ground('#E0B084'); hills('#7A5C92','#9A7088',.48); return c,(-.7,-.5,.5)
def cob(c,col,n,ys,hole):
    for i in range(n):
        px=q.uniform(0,1920); py=ys[0]+(ys[1]-ys[0])*q.random()**.8
        if math.hypot((px-hole[0])/hole[2],(py-hole[1])/hole[3])<1: continue
        X,Y=c.G(px,py)
        for k in range(q.choice((1,2,3,4))): slab(X+.8*k,Y+.33*(k%2),.38,.27,tint(col,q.choice((1,.96,1.05))),i*9+k)
def ground(c): add([(-200,-5,0),(200,-5,0),(200,190,0),(-200,190,0)],[(0,1,2,3)],c,-1)
def hills(a,b,k=1):
    for i in range(9): ball(-150+38*i,185+8*(i%3),-6,24+7*(i%3),a if i%2 else mixc(a,b,.25),(1.5,.5,k),lw=.6)
if __name__=='__main__':
    import os; os.makedirs('out',exist_ok=True)
    k,ss=sys.argv[1],int(sys.argv[2]); c,sv=globals()[k](); print(k,len(F),'faces')
    lamps=[c.px(p) for p,e in LAMPS] if 'LAMPS' in globals() else []
    c.shoot(f'out/{k}.exr',sv,ss)
