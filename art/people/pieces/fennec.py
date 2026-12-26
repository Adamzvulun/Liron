"""The fennec fox, sitting up: cream fur, huge ears and a black-tipped brush of a tail."""
import model as m
from _lean import VIEWS, built, shapes
PLACES=dict(fox_eye=dict(color='#22140E'),fox_fur=dict(color='#F2D9A6'),fox_pale=dict(color='#FFF6E4'),fox_pink=dict(color='#F0AC9C'),fox_tip=dict(color='#2A1810'))
def pet():
    with m.at(x=-.05,k=.91): sitting()
def sitting():
    m.loft([(0,.14,.14,0,.04),(.12,.15,.14,0,.03),(.32,.09,.09,0,0)],'fox_fur')
    m.wedge([(-.08,-.11,.31),(.08,-.11,.31),(0,-.13,.08),(0,-.02,.22)],'fox_pale',.4)
    for s in(-1,1): m.limb([(s*.055,-.1,.2),(s*.06,-.13,.02)],[.035,.042],'fox_fur',.6)
    m.loft([(.29,.05,.07,0,-.07),(.37,.145,.12,0,-.04),(.45,.13,.11,0,-.03),(.51,.07,.07,0,-.02)],'fox_fur')
    for s in(-1,1):
        m.wedge([(s*.03,-.04,.49),(s*.15,-.02,.4),(s*.09,.05,.45),(s*.27,-.02,.76)],'fox_fur')
        m.wedge([(s*.07,-.08,.49),(s*.14,-.06,.45),(s*.11,-.02,.48),(s*.23,-.05,.69)],'fox_pink',0)
        m.box(s*.06,-.16,.395,.04,.02,.05,m.place('fox_eye'),0)
    m.wedge([(-.035,-.17,.35),(.035,-.17,.35),(0,-.2,.32),(0,-.12,.33)],'fox_tip',0)
    m.limb([(.09,.1,.07),(.24,.05,.09),(.28,-.02,.24)],[.05,.09,.075],'fox_fur')
    m.limb([(.28,-.02,.24),(.28,-.03,.32),(.25,-.05,.4)],[.075,.055,.006],'fox_tip',.7)
def piece():
    """on the ground between the feet; the figure moves it beside the person"""
    return {v:dict(top=shapes(built(v,pet)[0])) for v in VIEWS}
