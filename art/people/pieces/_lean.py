"""flat.py's views of a held thing or a pet, with fewer shapes, so that a dressed figure stays light
(the 160 in art/README.md limits only the undressed body; a count of a dressed one comes with #1039).
No creases or small patches of shade, and shapes of one style become one path where nothing drawn
between them lies over them."""
import re
from flat import VIEWS, built, shapes as every

def size_box(d):
    area=0; xs=[]; ys=[]
    for sub in re.findall(r'M([^Mz]+)',d):
        q=[tuple(map(float,p.split())) for p in sub.split('L')]; x,y=zip(*q); xs+=x; ys+=y
        area+=sum(a*e-c*b for(a,b),(c,e) in zip(q,q[1:]+q[:1]))/2
    return abs(area),(min(xs),min(ys),max(xs),max(ys))
def apart(a,b): return a[2]<b[0] or b[2]<a[0] or a[3]<b[1] or b[3]<a[1]
def shapes(model):
    out=[]                                     # (shape, the boxes of what it holds)
    # eyes, noses, ears' insides and tail tips are small on purpose
    keep=('_eye','_tip','_pink','_dark','_ink')
    for s in every(model):
        if s.get('open'): continue
        size,box=size_box(s['d']); s['light']=max(1,s['light'])     # the two brightest lights are one
        if not s['line'] and size<250 and not s['place'].endswith(keep): continue
        for k,(t,boxes) in enumerate(out):
            if all(t[a]==s[a] for a in('place','light','line')) and all(apart(box,b) for _,later in out[k+1:] for b in later): t['d']+=s['d']; boxes.append(box); break
        else: out.append((s,[box]))
    return [s for s,_ in out]
