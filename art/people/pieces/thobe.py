"""The embroidered thobe: black to the ankles, red cuffs and hem, a cross-stitched chest panel and skirt, a purple sash."""
from _cloth import *

PLACES=dict(**GOLD,thobe_black=dict(color='#2E272D'),wear_red=dict(color='#B4302C'),thobe_sash=dict(color='#8E2F6A'),
    stitch_red_tip=dict(color='#DC3A36'),stitch_orange_tip=dict(color='#EC9430'),stitch_green_tip=dict(color='#4E9A5A'),stitch_pearl_tip=dict(color='#F6EAD0'))
FLARE,LOW=.46,.15
RED,ORANGE,GREEN,PEARL='stitch_red_tip','stitch_orange_tip','stitch_green_tip','stitch_pearl_tip'

def stitch(x,y,z,c,rx,rz=None):
    rz=rz or rx
    m.plate(x,y,z,[(-rx,0),(0,-rz),(rx,0),(0,rz)],[],.012,m.place(c),0)
def on(z,flare,hem,side=-1,proud=.012): return side*(depth(z,flare[0],flare[1],hem)+proud)
def upper(w,hem=HEM,flare=0,lift=0):
    shell(w,'thobe_black',hem,flare); k=dict(flare=flare,hem=hem)
    band(w,up(.34),up(.92),'wear_red',half=.125*w,**k)
    for i in range(5):
        z=up(.42)+i*.097
        for x,c in((-.072,ORANGE),(0,PEARL if i>2 else GREEN if i<2 else ORANGE),(.072,ORANGE)):
            stitch(x*w,on(z,(w,flare),hem,proud=.032),z,c,.034,.043)
    hoop(w,up(.18)+lift,up(.33)+lift,'thobe_sash')
def hem_row(w,z,y,half,side=-1,n=7):
    for i in range(n): stitch(-half+2*half*(i+.5)/n,y,z,(ORANGE,PEARL)[i%2],half/n*.95,.05)
def piece():
    def one(w):
        def body():
            upper(w,LOW,FLARE); hoop(w,LOW,LOW+.15,'wear_red',.6,flare=FLARE,hem=LOW)
            for i in range(5):
                z=LOW+.24+i*.1
                for x in(-.2,0,.2): stitch(x*w*(1.25-z*.35),on(z,(w,FLARE),LOW),z,(RED,ORANGE)[i%2],.043,.055)
            for side in(-1,1): hem_row(w,LOW+.075,on(LOW+.075,(w,FLARE),LOW,side,.024),.34*w,side)
        out=together(parts(dict(body=body),neck),sleeves(w,'thobe_black','wear_red'))
        def skirt():
            for i in range(3):
                for x in(-.18,0,.18): stitch(x*w,-.2,LOW+.22+i*.1,(RED,ORANGE)[i%2],.043,.055)
            hem_row(w,LOW+.08,-.21,.34*w)
        out['sit']=dict(body=sitting_body(lambda:upper(w,lift=LIFT)),legR=lap(w,'thobe_black',LOW+.02,'wear_red')+view('front',skirt))
        return out
    return pieces(one)
