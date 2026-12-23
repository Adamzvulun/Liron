"""Merchant's turban: high white cloth wound crosswise, a green stone and a plume."""
import model as m, _headback as hb
PLACES=dict(turbanCloth=dict(color='#F4EAD2'),turbanFold=dict(color='#DCCBA4'),turbanGem=dict(color='#3EB87A'),turbanPlume=dict(color='#3E7A4A'))
def draw():
    m.loft([(.53,.31,.31,0,.015),(.66,.385,.36,0,.02),(.84,.35,.33,0,.04),(.97,.2,.2,0,.06),(1.02,.05,.06,0,.07)],'turbanCloth')
    for z,lean,hw,c in((.66,13,.392,'turbanCloth'),(.79,-14,.372,'turbanFold')):   # two turns of cloth, crossing
        with m.at(0,.025,z,ry=lean): m.loft([(-.055,hw-.02,hw-.045),(0,hw,hw-.025),(.055,hw-.03,hw-.055)],c,.8)
    m.limb([(0,-.385,.72),(.01,-.375,.9),(.05,-.32,1.04)],[.014,.022,.006],'turbanPlume',.6,flat=.5)
    m.loft([(.62,.02,.02,0,-.385),(.69,.06,.035,0,-.39),(.76,.02,.02,0,-.385)],'turbanGem',.8)
def piece(): return hb.hat(draw)
