"""The round floor cushion (art/rooms.py), red with gold stitches and a gold button."""
import math
from toon import lathe,tube,R
from _models import RED,GOLD

def piece(state=None):
    r=.52
    lathe(0,0,0,[(r*.78,0),(r*.93,.05),(r,.13),(r*.96,.22),(r*.8,.3),(r*.5,.36),(.01,.37)],RED,40)
    for a in range(0,360,30): tube([(r*.48*math.cos(R(a+t)),r*.48*math.sin(R(a+t)),.361) for t in(0,8,16)],.017,GOLD,lw=0)
    lathe(0,0,.36,[(.075,0),(.075,.03),(.01,.06)],GOLD,12,lw=.6)
