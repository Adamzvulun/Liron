"""The traveler's tunic: teal or the player's dye, a dark open collar, a belt with a brass buckle."""
from _cloth import *

PLACES=dict(**GOLD,tunic_cloth=dict(of='dye',color='#2E8FA3'),tunic_dark=dict(of='dye',color='#2E8FA3',tint=.62),
    tunic_hem=dict(of='dye',color='#2E8FA3',tint=.8),tunic_belt=dict(color='#7A4A28'))
FLARE,LOW=.35,.6

def upper(w,hem=HEM,flare=0,lift=0):
    shell(w,'tunic_cloth',hem,flare)
    band(w,up(.66),TOP,'shirt',half=.004,half1=.07)
    for s in(-1,1): band(w,up(.62),TOP,'tunic_dark',0,s*.08,half=.014,half1=.022,lw=0)
    z=up(.22)+lift; hoop(w,z,z+.1,'tunic_belt'); stud(w,0,z+.05,.06,'wear_gold')
def piece():
    def one(w):
        def body():
            upper(w,LOW,FLARE); hoop(w,LOW,LOW+.06,'tunic_hem',.6,flare=FLARE,hem=LOW)
        out=together(parts(dict(body=body),neck),sleeves(w,'tunic_cloth','tunic_dark'))
        out['sit']=dict(body=sitting_body(lambda:upper(w,lift=LIFT)),legR=lap(w,'tunic_cloth'))
        return out
    return pieces(one)
