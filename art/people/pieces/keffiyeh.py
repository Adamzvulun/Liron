"""Traveler's keffiyeh: white with the red check, falling to the shoulders, held by the black agal."""
import model as m, _headback as hb
PLACES=dict(keffiyehCloth=dict(color='#F6EFE4'),keffiyehCheck=dict(color='#C8302A'),keffiyehAgal=dict(color='#241812'))
def draw():
    checks=m.newid()
    def check(a,b): m.limb([a,b],[.009,.009],'keffiyehCheck',0,id=checks)
    m.loft([(.54,.305,.31,0,.01),(.68,.33,.33,0,.02),(.82,.27,.27,0,.04),(.91,.1,.12,0,.05)],'keffiyehCloth')
    for s in(-1,1):
        m.limb([(s*.27,-.06,.68),(s*.35,-.07,.34),(s*.37,-.08,-.06),(s*.33,-.09,-.2)],[.09,.085,.095,.055],'keffiyehCloth',flat=.55)
        check((s*.365,-.135,.34),(s*.37,-.14,-.08))
    m.loft([(-.14,.3,.05,0,.28),(.2,.32,.07,0,.25),(.56,.29,.12,0,.18)],'keffiyehCloth')
    for x in(-.14,.14): check((x,.335,-.1),(x,.325,.5))
    check((-.29,.335,.14),(.29,.335,.14))
    for x in(-.17,0,.17): check((x,-.32,.66),(x*.9,-.245,.83)); check((x*.9,-.245,.83),(x*.45,-.06,.925))
    check((-.25,-.27,.775),(.25,-.27,.775)); check((-.18,-.185,.875),(.18,-.185,.875))
    agal=m.newid()
    for z in(.62,.70): m.loft([(z,.338,.338,0,.012),(z+.045,.336,.336,0,.014)],'keffiyehAgal',.6,id=agal)
def piece(): return hb.hat(draw)
