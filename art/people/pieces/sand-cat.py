"""The sand cat, sitting up: a broad head, low ears and a ringed tail curled round the front."""
import model as m
from _lean import VIEWS, built, shapes
PLACES=dict(cat_eye=dict(color='#22140E'),cat_fur=dict(color='#E3BE80'),cat_pale=dict(color='#F6E3BC'),cat_dark=dict(color='#6A4426'),cat_pink=dict(color='#D9786A'))
def pet():
    with m.at(x=-.04): sitting()
def sitting():
    m.loft([(0,.17,.17,0,.04),(.13,.18,.17,0,.03),(.33,.11,.11,0,-.01)],'cat_fur')
    for s in(-1,1): m.limb([(s*.065,-.12,.22),(s*.07,-.15,.03)],[.042,.05],'cat_pale',.6)
    m.loft([(.31,.11,.1,0,-.04),(.4,.21,.14,0,-.05),(.49,.19,.13,0,-.04),(.57,.11,.09,0,-.02)],'cat_fur')
    for s in(-1,1):
        m.wedge([(s*.08,-.04,.55),(s*.21,-.03,.49),(s*.14,.05,.52),(s*.25,-.04,.66)],'cat_fur',.8)
        m.wedge([(s*.12,-.075,.55),(s*.19,-.065,.52),(s*.15,-.03,.55),(s*.22,-.07,.625)],'cat_pink',0)
        m.box(s*.075,-.19,.425,.045,.02,.055,m.place('cat_eye'),0)
    m.wedge([(-.04,-.2,.4),(.04,-.2,.4),(0,-.215,.36),(0,-.15,.39)],'cat_pink',0)
    P=[(.12,.14,.06),(.26,0,.055),(.21,-.17,.06),(.07,-.23,.06),(-.05,-.23,.06)]
    for k,c in enumerate(('cat_fur','cat_dark','cat_fur','cat_dark')): m.limb(P[k:k+2],[.055,.05],c,.7)
def piece():
    """on the ground between the feet; the figure moves it beside the person"""
    return {v:dict(top=shapes(built(v,pet)[0])) for v in VIEWS}
