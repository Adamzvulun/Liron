"""The star coat: violet to the ankles, a cowl, a gold belt, cuffs and hem, and two constellations in gold thread."""
import math
from _cloth import *

PLACES=dict(**GOLD,star_cloth=dict(color='#523377'),star_cowl=dict(color='#72529A'),star_dark=dict(color='#2F1E45'),star_tip=dict(color='#F8D36E'))
FLARE,LOW=.47,.18

def star(x,y,z,r):
    pts=[((r if i%2==0 else r*.34)*math.sin(math.pi*i/4),(r if i%2==0 else r*.34)*math.cos(math.pi*i/4)) for i in range(8)][::-1]
    m.plate(x,y,z,pts,[],.012,m.place('star_tip'),0)
SKIES=(((-.2,.86),(-.3,.62),(-.24,.4)),((.22,.82),(.31,.38)))        # x as the build is wide, z
def sky(w,y):
    for line in SKIES:
        pts=[(x*w,z) for x,z in line]
        for(x0,z0),(x1,z1) in zip(pts,pts[1:]):
            m.limb([(x0,y(z0),z0),(x1,y(z1),z1)],[.011,.011],'star_tip',0)
        for x,z in pts: star(x,y(z)-.008,z,.075)
def seated_sky(w):
    """on the shorter skirt of a sitting wearer"""
    for x,z in((-.24,.4),(-.13,.24),(.2,.36),(.27,.22)): star(x*w,-.2,z,.07)
def upper(w,hem=HEM,flare=0,lift=0):
    shell(w,'star_cloth',hem,flare); k=dict(flare=flare,hem=hem)
    for x,z in((-.16,up(.62)),(.17,up(.45))): star(x*w,-(depth(z,w,flare,hem)+.014),z,.065)
    hoop(w,up(.18)+lift,up(.31)+lift,'wear_gold')
def cowl(w):
    m.loft([(TOP-.13,.27*w,.21,0,.01),(TOP,.25*w,.22,0,.02),(TOP+.1,.19,.19,0,.03)],'star_cowl')
def piece():
    def one(w):
        def body():
            upper(w,LOW,FLARE); cowl(w); k=dict(flare=FLARE,hem=LOW)
            band(w,LOW+.06,up(.18),'star_dark',half=.12*w,half1=.045,**k)
            hoop(w,LOW,LOW+.08,'wear_gold',.6,flare=FLARE,hem=LOW)
            sky(w,lambda z:-(depth(z,w,FLARE,LOW)+.012))
            for x,z in((-.2,.5),(.16,.78),(.06,up(.66))): star(x*w,depth(z,w,FLARE,LOW)+.014,z,.07)
        out=together(parts(dict(body=body),neck),sleeves(w,'star_cloth','wear_gold'))
        def seated(): upper(w,lift=LIFT); cowl(w)
        out['sit']=dict(body=sitting_body(seated),legR=lap(w,'star_cloth',LOW,'wear_gold')+view('front',lambda:seated_sky(w)))
        return out
    return pieces(one)
