"""Guild banner: a pole on the back with the gold swallow-tailed pennant and its teal boss."""
import model as m, _headback as hb
PLACES=dict(bannerWood=dict(color='#B07A2A'),bannerGold=dict(color='#F0B844'),bannerTeal=dict(color='#2E8FA3'),bannerLight=dict(color='#FFD36B'))
def make(w):
    a,b=m.Vector((.02,.34,.8)),m.Vector((.4*w,.34,2.84))
    x=lambda z: a.x+(b.x-a.x)*(z-a.z)/(b.z-a.z)
    def draw():
        m.limb([tuple(a),tuple(b)],[.036,.032],'bannerWood',.8)
        m.plate(0,.34,0,[(x(2.78),2.78),(x(2.78)+.46,2.7),(x(2.53)+.32,2.52),(x(2.27)+.46,2.33),(x(2.29),2.29)],[],.05,m.place('bannerGold'),1)
        cx=x(2.53)+.2
        for side in(-1,1):
            for r,t,c in((.095,.012,'bannerTeal'),(.038,.022,'bannerLight')): m.limb([(cx,.34+side*.025,2.53),(cx,.34+side*(.025+t),2.53)],[r,r],c,.6,ch=.3)
        m.loft([(2.82,.03,.03,b.x,.34),(2.88,.065,.065,b.x,.34),(2.94,.02,.02,b.x,.34)],'bannerLight',.8)
    def strap(): hb.ribbon([(.26*w,.0,1.7),(.2*w,-.19,1.62),(-.06*w,-.24,1.36),(-.29*w,-.2,1.06)],.028,'bannerWood')
    return dict(front=dict(far=hb.view('front',draw),over=hb.view('front',strap,hb.trunk(w))),back=dict(over=hb.view('back',draw)))
def piece(): return hb.builds(make)
