"""The desert hedgehog: a spiny dome, a pale face with big ears, side-on and looking outward."""
import model as m
from _lean import VIEWS, built, shapes
PLACES=dict(hog_eye=dict(color='#22140E'),hog_ink=dict(color='#2A1810'),hog_coat=dict(color='#8A6A4A'),hog_spine=dict(color='#4A3422'),hog_face=dict(color='#F2DDB8'),hog_ear=dict(color='#D9A98A'))
def pet():
    with m.at(rz=-28,k=.72):
        m.loft([(.03,.2,.15,-.04,0),(.14,.23,.18,-.05,0),(.27,.17,.14,-.06,0),(.33,.07,.07,-.06,0)],'hog_coat')
        i=m.newid()
        for x,z,dx,dz in((-.24,.13,-.12,.03),(-.22,.24,-.1,.09),(-.13,.3,-.05,.12),(-.03,.32,.02,.12),(.07,.28,.07,.1)):
            for y in(-.1,.09): m.wedge([(x-.05,y-.04,z-.03),(x+.05,y-.04,z-.01),(x,y+.06,z-.03),(x+dx,y,z+dz)],'hog_spine',.6,id=i)
        m.limb([(.11,-.03,.15),(.25,-.04,.11),(.36,-.05,.08)],[.11,.072,.026],'hog_face')
        m.loft([(.06,.028,.028,.38,-.05),(.11,.032,.032,.38,-.05)],'hog_ink',0)
        for y in(-.14,.05): m.loft([(.2,.03,.02,.14,y),(.27,.055,.03,.13,y),(.32,.025,.015,.12,y)],'hog_ear',.7)
        m.box(.24,-.12,.15,.038,.02,.045,m.place('hog_eye'),0)
        for x,y in((-.13,-.09),(.11,-.1),(-.13,.09),(.11,.08)): m.box(x,y,0,.07,.09,.05,m.place('hog_face'),.7)
def piece():
    """on the ground between the feet; the figure moves it beside the person"""
    return {v:dict(top=shapes(built(v,pet)[0])) for v in VIEWS}
