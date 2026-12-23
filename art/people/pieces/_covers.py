"""Which of the bare figure's shapes a piece covers whole, so the app need not draw them (#1039).
A shape counts only if nothing of it, ink line included, shows past the piece's own in the same part."""
import json, re
import numpy as np
from PIL import Image, ImageChops, ImageDraw
from parts import OUT

PX=8                                          # raster pixels to a data pixel
def rings(d): return [[(float(x),float(y)) for x,y in re.findall(r'[ML](-?[\d.]+) (-?[\d.]+)',r)] for r in d.split('M')[1:] for r in['M'+r]]
def reach(s):
    pts=[p for r in rings(s['d']) for p in r]; m=s['line']/2+1
    return min(x for x,_ in pts)-m,min(y for _,y in pts)-m,max(x for x,_ in pts)+m,max(y for _,y in pts)+m
def apart(a,b): return a[2]<b[0] or b[2]<a[0] or a[3]<b[1] or b[3]<a[1]
def draw(mask,s,at,move):
    pen=ImageDraw.Draw(mask)
    paths=[[((x+move[0]-at[0])*PX,(y+move[1]-at[1])*PX) for x,y in r] for r in rings(s['d'])]
    if not s.get('open'):
        # as SVG fills: a ring wound the other way inside another is a hole
        wound=np.zeros(mask.size[::-1],np.int16)
        for pts in paths:
            if len(pts)<3: continue
            one=Image.new('L',mask.size); ImageDraw.Draw(one).polygon(pts,fill=1)
            turn=sum(x*v-u*y for (x,y),(u,v) in zip(pts,pts[1:]+pts[:1]))
            wound+=np.array(one,np.int16)*(1 if turn>0 else -1)
        mask.paste(255,mask=Image.fromarray((wound!=0).astype(np.uint8)*255))
    for pts in paths:
        if s['line']:
            if not s.get('open'): pts=pts+pts[:2]
            pen.line(pts,fill=255,width=max(1,round(s['line']*PX)),joint='curve')
def hidden(base,over):
    """the indices of `base` under `over`, a list of (shape, move)"""
    out=[]
    for i,b in enumerate(base):
        box=reach(b); size=(int((box[2]-box[0])*PX)+2,int((box[3]-box[1])*PX)+2)
        near=[(s,mv) for s,mv in over if not apart(box,[v+mv[j%2] for j,v in enumerate(reach(s))])]
        if not near: continue
        mine=Image.new('L',size); theirs=Image.new('L',size); draw(mine,b,box,(0,0))
        for s,mv in near: draw(theirs,s,box,mv)
        if not ImageChops.subtract(mine,theirs).getbbox(): out.append(i)
    return out

def covers(piece):
    load=lambda n: json.loads((OUT/f'{n}.json').read_text())
    head,out=load('head'),{}
    for build in('slim','average','broad'):
        body=load(build); views=piece if 'front' in piece else piece[build]
        dx,dy=body['sit']['move']
        for view in('front','back','sit'):
            side='back' if view=='back' else 'front'; sit=view=='sit'
            found={}
            def part(name,lists,layers):
                leg=name in('legL','legR'); over=[]
                for layer in layers:
                    own=views.get('sit',{}).get(layer) if sit else None
                    if own is not None: over+=[(s,(0,0) if leg else(-dx,-dy)) for s in own]   # drawn where it sits
                    elif not(sit and leg): over+=[(s,(0,0)) for s in views[side].get(layer,[])]
                for key,base in lists:
                    got=hidden(base,over)
                    if got: found[key]=got
            part('body',[('body',body['body'][side])],('body','over'))             # not `under`: it is painted before the body
            for limb in('legL','legR','armL','armR'):
                part(limb,[(limb,body['sit'][limb] if sit and limb[0]=='l' else body[limb][side]['shapes'])],(limb,))
            part('head',[('skull',head['skull'][side]),('scarf',head['scarf'][side]),
                *((f'{kind}.{n}',v[side]) for kind in('faces','hairs','beards') for n,v in head[kind].items())],('head','top'))
            if found: out.setdefault(build,{})[view]=found
    return out
