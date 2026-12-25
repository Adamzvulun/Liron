"""Water skin: a goatskin bag with a brass stopper, on a cord at the hip."""
import model as m, _headback as hb
PLACES=dict(waterskinHide=dict(color='#9A6234'),waterskinNeck=dict(color='#5A3418'),waterskinCord=dict(color='#D9B06A'),waterskinStopper=dict(color='#E8A93A'))
def make(w):
    x=-.43*w
    def draw():
        hb.around(w,(.24,1.66),(-.34,1.06),'waterskinCord',.022)
        m.loft([(.55,.07,.05,x,-.08),(.64,.17,.11,x,-.09),(.8,.165,.11,x+.02,-.09),(.94,.085,.075,x+.045,-.09),(1.02,.05,.045,x+.06,-.09)],'waterskinHide')
        m.limb([(x+.06,-.09,1.0),(x+.08,-.09,1.09)],[.05,.04],'waterskinNeck',.8)
        m.loft([(1.08,.045,.045,x+.085,-.09),(1.14,.035,.035,x+.09,-.09)],'waterskinStopper',.8)
        stitches=m.newid()
        for s in(-1,1): m.limb([(x-.12,-.09+s*.108,.74),(x+.01,-.09+s*.12,.69),(x+.15,-.09+s*.108,.74)],[.008,.012,.008],'waterskinNeck',0,id=stitches)
    return {v:dict(over=hb.view(v,draw,hb.trunk(w))) for v in('front','back')}
def piece(): return hb.builds(make)
