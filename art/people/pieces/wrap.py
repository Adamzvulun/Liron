"""Traveler's wrap: ochre cloth round the head, a red band, the end hanging to one shoulder."""
import model as m, _headback as hb
PLACES=dict(wrapCloth=dict(color='#DDAA5E'),wrapFold=dict(color='#C08E48'),wrapBand=dict(color='#C8553D'))
def draw():
    m.loft([(.53,.305,.3,0,.015),(.68,.34,.33,0,.02),(.82,.29,.28,0,.05),(.93,.15,.17,0,.09),(.97,.04,.05,0,.1)],'wrapCloth')
    m.loft([(.545,.318,.312,0,.015),(.615,.335,.328,0,.018)],'wrapBand',.8)
    m.limb([(-.31,-.14,.68),(-.1,-.31,.74),(.18,-.28,.8),(.29,-.08,.86)],[.03,.045,.04,.02],'wrapFold',.6,flat=.6)
    m.limb([(.27,.08,.6),(.37,.07,.32),(.36,.02,.02),(.35,-.02,-.14)],[.075,.09,.075,.055],'wrapCloth',flat=.5)
    m.limb([(.36,.035,.1),(.355,0,-.02)],[.092,.082],'wrapBand',.5,flat=.55)
def piece(): return hb.hat(draw)
