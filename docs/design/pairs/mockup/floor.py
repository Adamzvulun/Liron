"""The cards on the tower's rug: writes floor.svg. The room is seen from 30 degrees above, so a flat
card is turned on the floor, then half as deep (sin 30)."""
import math
W,H=200,90
def card(cx,cy,deg,w=50,h=68):
    a=math.radians(deg)
    def p(u,v,dz=0):
        x=u*math.cos(a)-v*math.sin(a); y=u*math.sin(a)+v*math.cos(a)
        return f'{cx+x:.1f} {cy+y*.5+dz:.1f}'
    def poly(k,dz=0,c=7):
        x,y=w/2-k,h/2-k
        return 'M'+'L'.join(p(u,v,dz) for u,v in((-x+c,-y),(x-c,-y),(x,-y+c),(x,y-c),(x-c,y),(-x+c,y),(-x,y-c),(-x,-y+c)))+'Z'
    dia='M'+'L'.join(p(u,v) for u,v in((0,-22),(15,0),(0,22),(-15,0)))+'Z'
    line='stroke="#24160E" stroke-width="2.2" stroke-linejoin="round"'
    return (f'<path d="{poly(0,7)}" transform="translate(6 1)" fill="#24160E" opacity=".28"/>'
            f'<path d="{poly(0,4)}" fill="#24160E" {line}/>'
            f'<path d="{poly(0)}" fill="#6B3F20" {line}/>'
            f'<path d="{poly(6,0,4)}" fill="none" stroke="#94602F" stroke-width="1.8"/>'
            f'<path d="{dia}" fill="#F0B13C" {line}/>')
body=card(66,22,-16)+card(138,24,12)+card(40,62,10)+card(112,66,-8)
open('floor.svg','w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">{body}</svg>\n')
