"""Straw sun hat: a wide brim, a high crown, a red band."""
import model as m, _headback as hb
PLACES=dict(sunhatStraw=dict(color='#EBC86E'),sunhatBand=dict(color='#C8553D'))
def draw():
    m.loft([(.645,.52,.5,0,.03),(.69,.5,.48,0,.03)],'sunhatStraw',ch=.3)
    m.loft([(.66,.335,.335,0,.025),(.84,.3,.3,0,.035),(.96,.22,.23,0,.05),(.99,.1,.11,0,.05)],'sunhatStraw')
    m.loft([(.69,.345,.345,0,.026),(.77,.33,.33,0,.03)],'sunhatBand',.8)
def piece(): return hb.hat(draw)
