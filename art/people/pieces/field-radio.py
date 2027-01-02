"""The field radio on the back: a green case in a wooden frame, a lit dial, two knobs and an aerial."""
import model as m, _headback as hb
PLACES=dict(radio_green=dict(color='#5E6B3A'),radio_wood=dict(color='#6E4326'),radio_strap=dict(color='#9A6236'),radio_face=dict(color='#3B2A20'),
    radio_glow_tip=dict(color='#FFE08A'),radio_brass_tip=dict(color='#F0B13C'),radio_red_tip=dict(color='#C8453A'),radio_ink_tip=dict(color='#2A1810'))
Y,Z=.43,.9                                    # the case's middle, and its foot
def box(x,y,z,w,d,h,c,lw=.7): m.box(x,y,z,w,d,h,m.place(c),lw)
def make(w):
    k=.9+.14*w; back=Y+.18                    # the dial's side, away from the wearer
    def radio():
        box(0,Y,Z,.76*k,.34,.86,'radio_green',1)
        for z in(Z-.03,Z+.85): box(0,Y,z,.84*k,.41,.09,'radio_wood',1)
        for s in(-1,1): box(s*.29*k,Y,Z,.07,.4,.9,'radio_strap')
        box(0,back,Z+.13,.45*k,.03,.65,'radio_face')
        box(0,back+.02,Z+.47,.37*k,.02,.25,'radio_glow_tip',.5)
        m.limb([(.02,back+.036,Z+.49),(-.04,back+.036,Z+.68)],[.014,.01],'radio_red_tip',0)
        for x in(-.11,.11):
            m.limb([(x*k,back,Z+.33),(x*k,back+.07,Z+.33)],[.075,.075],'radio_brass_tip',.6,ch=.3)
            box(x*k,back+.076,Z+.33,.018,.008,.06,'radio_ink_tip',0)
        for i in range(2): box(0,back+.02,Z+.17+.05*i,.36*k,.012,.018,'radio_strap',0)
        m.limb([(-.22,Y,Z+.93),(-.2,Y,Z+1.03),(0,Y,Z+1.04),(.02,Y,Z+.93)],[.026]*4,'radio_face',.5)
        x=.36*k
        box(x,Y,Z+.93,.08,.08,.09,'radio_brass_tip',.5)
        m.limb([(x,Y,Z+1.0),(x+.06,Y,Z+1.6),(x+.22,Y,Z+2.08)],[.018,.014,.011],'radio_ink_tip',0)
        m.limb([(x+.22,Y,Z+2.05),(x+.228,Y,Z+2.15)],[.05,.05],'radio_brass_tip',.6,ch=.3)
    def straps():
        for s in(-1,1): hb.ribbon([(s*.27*w,.1,1.7),(s*.26*w,-.17,1.62),(s*.21*w,-.235,1.34),(s*.27*w,-.22,1.08)],.03,'radio_strap')
    return dict(front=dict(far=hb.view('front',radio),over=hb.view('front',straps,hb.trunk(w))),back=dict(over=hb.view('back',radio)))
def piece(): return dict(hb.builds(make),thing='back')   # on its own, the dial's side (figure.ts)
