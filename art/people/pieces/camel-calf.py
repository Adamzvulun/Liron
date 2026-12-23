"""The camel calf, standing side-on and looking outward, with its striped saddle blanket."""
import model as m
from _lean import VIEWS, built, shapes
PLACES=dict(calf_eye=dict(color='#22140E'),calf_fur=dict(color='#D9A86A'),calf_hoof=dict(color='#7A5230'),calf_blanket=dict(color='#C8302A'),calf_stripe=dict(color='#FFD36B'))
def pet():
    with m.at(x=-.04,rz=-32,k=(.67,.67,.77)):
        for x,y in((-.17,.08),(.11,.08),(-.17,-.08),(.11,-.08)):
            m.limb([(x,y,.34),(x+.01,y,.2),(x,y,.04)],[.055,.032,.03],'calf_fur',.8); m.box(x+.015,y,0,.09,.08,.055,m.place('calf_hoof'),.6)
        i=m.newid()
        m.limb([(-.27,0,.4),(-.17,0,.42),(.09,0,.42),(.19,0,.4)],[.08,.14,.135,.08],'calf_fur',id=i,flat=.9)
        m.loft([(.5,.16,.1,-.06,0),(.66,.06,.05,-.06,0)],'calf_fur',id=i)
        m.limb([(-.28,0,.44),(-.34,0,.34),(-.33,0,.24)],[.025,.022,.035],'calf_hoof',.7)
        m.box(-.06,0,.4,.2,.31,.2,m.place('calf_blanket')); m.box(-.06,0,.45,.215,.325,.045,m.place('calf_stripe'),.5)
        m.limb([(.14,0,.42),(.26,0,.45),(.3,0,.6),(.3,0,.7)],[.08,.062,.05,.055],'calf_fur',id=i)
        m.limb([(.25,0,.74),(.36,0,.75),(.47,0,.69)],[.085,.075,.048],'calf_fur')
        for y in(-.07,.07): m.wedge([(.25,y-.025,.79),(.31,y-.025,.8),(.28,y+.025,.78),(.23,y*1.7,.91)],'calf_fur',.7)
        m.box(.36,-.078,.755,.038,.02,.045,m.place('calf_eye'),0)
def piece():
    """on the ground between the feet; the figure moves it beside the person"""
    return {v:dict(top=shapes(built(v,pet)[0])) for v in VIEWS}
