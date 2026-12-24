"""The scholar's robe: deep blue to the ankles, a gold front and hem, a wide gold sash."""
from _cloth import *

PLACES=dict(**GOLD,robe_cloth=dict(color='#34429A'),robe_fold=dict(color='#232C68'),robe_sash=dict(color='#D99A2E'))
FLARE,LOW=.46,.15

def upper(w,hem=HEM,flare=0,lift=0):
    shell(w,'robe_cloth',hem,flare)
    band(w,up(.33),TOP,'wear_gold',half=.028,flare=flare,hem=hem); hoop(w,up(.16)+lift,up(.33)+lift,'robe_sash')
def piece():
    def one(w):
        def body():
            upper(w,LOW,FLARE); k=dict(flare=FLARE,hem=LOW,lw=0); i=newid()
            band(w,LOW+.06,up(.16),'wear_gold',half=.028,id=i,**k)
            for side in(-1,1):
                for s in(-1,1): band(w,LOW+.05,HEM-.02,'robe_fold',s*.23*w,s*.12*w,half=.04,half1=.003,side=side,**k)
            hoop(w,LOW,LOW+.075,'wear_gold',.6,flare=FLARE,hem=LOW)
        out=together(parts(dict(body=body),neck),sleeves(w,'robe_cloth','wear_gold'))
        out['sit']=dict(body=sitting_body(lambda:upper(w,lift=LIFT)),legR=lap(w,'robe_cloth',LOW+.02,'wear_gold'))
        return out
    return pieces(one)
