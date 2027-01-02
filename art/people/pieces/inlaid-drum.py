"""The inlaid goblet drum, held in both arms: dark wood, teal and white diamonds, a cream skin in a gold rim.
`pose` names the arms this draws itself, in the sleeve of whatever is worn (figure.ts)."""
import math, model as m, _headback as hb
PLACES=dict(shirt=dict(color='#F6E6C4'),cuff=dict(color='#D4C6A9'),skin=dict(of='skin'),drum_wood=dict(color='#6E4326'),
    drum_gold=dict(color='#F0B13C'),drum_skin=dict(color='#FBF0D6'),drum_teal_tip=dict(color='#2A8C96'),drum_pearl_tip=dict(color='#F6EAD0'))
def arm(s,w):
    a=m.Vector((s*.25*w,0,m.SHOULDER)); e,h=m.Vector((s*.5*w,-.07,m.SHOULDER-.36)),m.Vector((s*.27*(.6+.4*w),-.44,m.SHOULDER-.44)); d=(h-e).normalized()
    m.limb([a,a.lerp(e,.3)+m.Vector((s*.035,0,.03)),e,h-d*.04],[.085,.12,.11,.095],'shirt')
    m.limb([h-d*.1,h-d*.015],[.115,.12],'cuff',.6); m.limb([h-d*.02,h+d*.08,h+d*.15],[.065,.085,.05],'skin',.8,flat=.8)
def drum(w):
    k=.78*(.85+.15*w)
    def turned(prof,c,z=0): m.toon.lathe(0,0,z,prof,m.place(c),14,smooth=False)
    with m.at(y=-.47,z=.58,k=k):
        turned([(.26,0),(.24,.08),(.15,.3),(.15,.45),(.3,.72),(.34,.95)],'drum_wood')
        turned([(.36,0),(.36,.1),(.33,.13)],'drum_gold',.93); turned([(.3,0),(.3,.02)],'drum_skin',1.05); turned([(.17,0),(.17,.05)],'drum_gold',.36)
        for z,r,n in((.8,.325,10),(.58,.245,8),(.14,.235,8)):
            for i in range(n):
                with m.at(rz=360*i/n):
                    m.plate(0,-r-.012,z,[(-.06,0),(0,-.09),(.06,0),(0,.09)],[],.015,m.place(('drum_teal_tip','drum_pearl_tip')[i%2]),.3)
def make(w):
    v=hb.view
    arms=lambda side:dict(armL=v(side,lambda:arm(-1,w)),armR=v(side,lambda:arm(1,w)))
    lap=dict(y=m.BACK,z=m.SEAT-m.LEG)
    return dict(front=dict(over=v('front',lambda:drum(w)),**arms('front')),back=dict(far=v('back',lambda:drum(w)),**arms('back')),
        sit=dict(over=[],legR=v('front',lambda:drum(w),**lap)))      # sitting, the legs are painted after `over`: the drum goes on them
def piece(): return dict(hb.builds(make),pose=['armL','armR'])
