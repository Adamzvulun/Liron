"""The little railway (#1957): a loop on a board, a hill the train goes through and a station. The
train is also a picture of its own, a frame for each step of its round, for the app to move (#1959):
each frame is cut out of the whole board, so the hill and the station hide what they should."""
import math
import toon
from toon import at,box,lathe,tube,cyl,ball,plate,roof,arch,R
from _models import DARK,TEAL,RED,GOLD,loft

FRAMES=24
PARTS={'bare':None,'train':FRAMES}
SHEETS=('train',)
QUALITY={'room':50,'bare':50,'train':26}   # to stay within the weights (art/README.md)
A,B=1.55*.9,.98*.9   # the track's half widths
AT_STATION=-1.15     # where the engine waits, on the loop
INK_,PEARL='#3B2A20','#F3E6CE'

def board():
    box(0,0,0,3.5,2.35,.22,DARK); box(0,0,.22,3.42,2.27,.04,'#7F9A4E')
    for i in range(44):
        t=2*math.pi*i/44; box(A*math.cos(t),B*math.sin(t),.26,.05,.26,.02,'#5A3A22',.3,rz=math.degrees(math.atan2(B*math.cos(t),-A*math.sin(t))))
    for k in(-.08,.08): tube([((A+k)*math.cos(R(q)),(B+k)*math.sin(R(q)),.3) for q in range(0,361,10)],.016,'#8E8274',lw=.35,n=6)
    # the hill over the loop's far end, its mouth toward the room
    loft([(.26,.45,.55,-1.3,.33),(.62,.36,.44,-1.29,.34),(.98,.19,.24,-1.27,.38),(1.1,.05,.07,-1.27,.38)],'#6B8A42')
    with at(-1.34,-.23,.26): plate(0,0,0,arch(0,0,.56,.56,.1),[arch(0,-.01,.36,.45,.1)],.07,'#BDB0A0',.7); plate(0,.02,0,arch(0,0,.36,.45,.1),[],.02,'#22140E',0)
    with at(.35,.12,.26):
        box(0,0,0,.62,.4,.32,'#F3E3BE'); roof((-.38,-.28,.3),(.38,-.28,.3),(.38,0,.56),(-.38,0,.56),RED,3,.2,thick=.04); roof((.38,.28,.3),(-.38,.28,.3),(-.38,0,.56),(.38,0,.56),RED,3,.2,thick=.04)
        box(-.15,-.21,0,.12,.02,.22,'#8A5530',.4); [box(.05+.18*i,-.21,.1,.1,.02,.12,'#FFC24D',.4,em=.2) for i in(0,1)]
    for x,y,h in((-.55,-.25,.3),(-.25,-.35,.24),(1.0,.25,.3),(-.7,.3,.26)): lathe(x,y,.26,[(.02,0),(.03,.08),(.13,.1),(.09,h*.8),(.01,h+.18)],'#4F8038',9,smooth=False,lw=.6)

def train(t0,smoke):
    for j,(c,l) in enumerate((('#A8382E',.42),(TEAL,.36),(GOLD,.36))):
        t=t0-(.36 if j else 0)-.31*max(0,j-1); ang=math.degrees(math.atan2(B*math.cos(t),-A*math.sin(t)))
        with at(A*math.cos(t),B*math.sin(t),.3,ang):
            for u in(-.12,.12): [cyl(u,s*.1,.05,.05,.03,INK_,rot=(90,0,0),n=10,lw=.3) for s in(-1,1)]
            if j: box(0,0,.06,l*.85,.2,.2,c,.7); box(0,0,.26,l*.95,.24,.04,DARK,.6); [box(-.09+.09*i,-.105,.13,.055,.01,.08,'#FFE08A',.3,em=.1) for i in range(3)]
            else:
                box(-.12,0,.06,.16,.22,.28,c,.7); box(-.12,0,.34,.22,.28,.03,DARK,.6); cyl(-.04,0,.16,.085,.28,c,rot=(0,90,0),n=12,lw=.7); lathe(.15,0,.22,[(.03,0),(.03,.1),(.05,.14)],INK_,10,lw=.5); cyl(.23,0,.16,.05,.02,'#FFE08A',rot=(0,90,0),n=10,lw=.3,em=.1)
                if smoke: [ball(.12-.13*i,.02*i,.5+.13*i,.06+.025*i,PEARL,lw=.5,n=10) for i in range(3)]

def piece(state=None):
    board(); train(AT_STATION,False)

def part(key,i):
    board()
    if key=='bare': return {}
    mark=len(toon.FI); train(AT_STATION+2*math.pi*i/FRAMES,i>0); return dict(only=set(toon.FI[mark:]))
