"""Leather satchel: a strap across the body and a bag with its flap at the hip."""
import model as m, _headback as hb
PLACES=dict(satchelLeather=dict(color='#9A6236'),satchelFlap=dict(color='#B47C48'),satchelStrap=dict(color='#6E4224'),satchelClasp=dict(color='#F0B13C'))
def make(w):
    x=.37*w
    def draw():
        hb.around(w,(-.24,1.66),(.3,1.04),'satchelStrap',.032)
        m.loft([(.66,.12,.1,x,-.1),(.71,.14,.12,x,-.1),(.98,.125,.11,x,-.1),(1.04,.09,.08,x,-.1)],'satchelLeather',ch=.2)
        for s in(-1,1):
            m.loft([(.87,.145,.012,x,-.1+s*.122),(1.02,.135,.012,x,-.1+s*.115)],'satchelFlap',.7)
            m.box(x,-.1+s*.14,.86,.045,.012,.055,m.place('satchelClasp'),.5)
    return {v:dict(over=hb.view(v,draw,hb.trunk(w))) for v in('front','back')}
def piece(): return hb.builds(make)
