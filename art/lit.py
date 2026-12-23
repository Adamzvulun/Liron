"""what lights up, cut out: a layer to fade in over the picture, which is already drawn lit"""
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from ink import load, blur, h2

def lit(exr,faces,u):
    """faces: each place's face ids. u: the render's pixels to one stage pixel.
    Returns {place: (RGBA image at the stage's size, its box in stage pixels)}"""
    d=load(exr)['d']; ids=np.round(d[...,0]*1000).astype(int); out={}
    for name,mine in faces.items():
        glows=(d[...,2]>0)&np.isin(ids,mine)
        if not glows.any(): continue
        near=nd.binary_dilation(glows,iterations=2).astype('f'); halo=np.clip(blur(near,10*u)*2.2,0,1)
        color=np.where(glows[...,None],h2('#FFF2BE'),h2('#FFB43C'))
        alpha=np.where(glows,.65,halo*.6)
        img=Image.fromarray((np.clip(np.dstack([color,alpha]),0,1)*255+.5).astype('uint8'),'RGBA')
        img=img.resize((round(img.width/u),round(img.height/u)),Image.LANCZOS)
        x0,y0,x1,y1=img.getchannel('A').point(lambda a:255 if a>2 else 0).getbbox()
        out[name]=(img.crop((x0,y0,x1,y1)),dict(x=x0,y=y0,width=x1-x0,height=y1-y0))
    return out

def changes(shut,opened,by=24):
    """where the second render of a room differs from the first by more than `by` levels, and the
    picture's pixels to one of the scene's"""
    a,b=(np.asarray(i.convert('RGB'),'f') for i in(shut,opened))
    return np.abs(a-b).max(-1)>by,shut.width/1920 if shut.width>shut.height else shut.width/780

def cut_out(opened,changed,at,half_w,half_h,alpha_of):
    """one cut-out, centered on a named point. Returns (RGBA image, that point)"""
    x,y=at; box=(x-half_w,y-half_h,x+half_w,y+half_h); mine=np.asarray(Image.fromarray(changed).crop(box))
    rgb=np.asarray(opened.convert('RGB').crop(box),'f')/255; alpha,rgb=alpha_of(mine,rgb)
    return Image.fromarray((np.clip(np.dstack([rgb,alpha]),0,1)*255+.5).astype('uint8'),'RGBA'),(x,y)

def solid(u):
    """a thing that changes all over, like a gate: what differs, with its holes filled"""
    def alpha_of(mine,rgb):
        full=nd.binary_fill_holes(nd.binary_closing(np.pad(mine,9),iterations=4))[9:-9,9:-9]
        return np.clip(nd.gaussian_filter(nd.binary_dilation(full,iterations=3).astype('f'),2*u),0,1),rgb
    return alpha_of

def redrawn(u):
    """all that differs, down to the thin lines, but no lone speck of the render"""
    def alpha_of(mine,rgb):
        parts=nd.label(mine,np.ones((3,3)))[0]; mine=mine&(np.bincount(parts.ravel())[parts]>=3)
        return np.clip(nd.gaussian_filter(nd.binary_dilation(mine,iterations=3).astype('f'),u),0,1),rgb
    return alpha_of

def laid_is_open(shut,opened,cut_at,out):
    """laid on the shut picture, an `open` cut-out is the second render, and `out` px around it too"""
    cut,(x,y)=cut_at; laid=shut.convert('RGBA'); laid.alpha_composite(cut,(x-cut.width//2,y-cut.height//2))
    around=(x-cut.width//2-out,y-cut.height//2-out,x+cut.width//2+out,y+cut.height//2+out)
    off=np.abs(np.asarray(laid.convert('RGB').crop(around),'f')-np.asarray(opened.convert('RGB').crop(around),'f')).max(-1)
    print(f'open, {shut.width} wide: off by {off.max():.0f} at most, {(off>6).sum()} px by over 6')
    assert (off>6).sum()<=8 and off.max()<=16,'the open cut-out laid on the shut picture is not the open render'

def gate_and_milestone(shut,opened,at,boxes):
    """the courtyard's two cut-outs, from the same picture drawn shut and drawn open with only
    the first milestone passed. at: the picture's named points. Returns {name: (RGBA image, its center)}"""
    changed,u=changes(shut,opened)
    def cut(name,*half_and_alpha): return cut_out(opened,changed,at[name],*half_and_alpha)
    def lamp(mine,rgb):
        # the lamp's own pixels and a warm light around it: no floor comes along, so it fits every milestone
        halo=np.clip(nd.gaussian_filter(mine.astype('f'),11*u)*1.8,0,1)*.6
        return np.where(mine,1,halo),np.where(mine[...,None],rgb,h2('#FFB43C'))
    r=round(36*u)
    # `open` keeps all that differs around the gate, so a lamp lit for a later milestone would light it on screen.
    # Only the lamp's middle is read: the gate's leaves reach down to the stones nearest it
    d=round(4*u)
    for name,(x,y) in at.items():
        if name.startswith('milestone') and name!='milestone1':
            assert not changed[y-d:y+d,x-d:x+d].any(),f'{name} differs when the gate opens: light only milestone1'
    gw,gh=(150,190) if shut.width>shut.height else (105,145)
    return dict(milestone=cut('milestone1',r,r,lamp),open=cut('doorway',gw,gh,solid(u)))

def gate_and_lamps(shut,opened,at,boxes):
    """the Tower's ground floor's cut-outs: a lit lamp (lamp5 is the one lit), the dark lamp of a
    nine-letter chapter (lamp1, hung), and the open gate. Returns {name: (RGBA image, its center)}"""
    changed,u=changes(shut,opened)
    def own(name):
        def alpha_of(mine,rgb):
            # the whole globe, also where the dark one is the color of the stone behind it
            l,t,r,b=boxes[name]; h,w=mine.shape; y,x=np.ogrid[:h,:w]
            globe=((x-w/2)/((r-l)/2))**2+((y-h/2)/((b-t)/2))**2<.9
            return (nd.binary_dilation(mine)|globe).astype('f'),rgb
        return alpha_of
    def half(name):
        l,t,r,b=boxes[name]; return (r-l)//2+3,(b-t)//2+3
    # the dark lamp with its bracket and its shadow, as far as they reach from the point
    (x,y),far=at['lamp1'],round(150*u)
    ys,xs=np.nonzero(changed[y-far:y+far,x-far:x+far])
    w,h=int(np.abs(xs-far).max())+4,int(np.abs(ys-far).max())+4
    assert max(w,h)<far,'the ninth lamp differs further than a lamp reaches'
    out={'lamp':cut_out(opened,changed,at['lamp5'],*half('lamp5'),own('lamp5')),
         'lamp-dark':cut_out(opened,changed,at['lamp1'],w,h,own('lamp1')),
         # the gate at a low threshold: a bar's thin end or a faint shadow left behind is a ghost
         'open':cut_out(opened,changes(shut,opened,6)[0],at['gateway'],*((110,150) if shut.width>shut.height else (92,125)),redrawn(u))}
    laid_is_open(shut,opened,out['open'],30)
    # each holds its own thing only: laid on its point, no cut-out reaches another lamp
    lamps=[n for n in at if n.startswith('lamp')]
    for cut,on in((out['lamp'][0],lamps),(out['lamp-dark'][0],['lamp1']),(out['open'][0],['gateway'])):
        y,x=np.nonzero(np.asarray(cut.getchannel('A'))>40)
        for name in on:
            px,py=x-cut.width//2+at[name][0],y-cut.height//2+at[name][1]
            for other in lamps:
                if other!=name:
                    ox,oy=at[other]; reach=(boxes[other][2]-boxes[other][0])/2-2
                    assert not (np.hypot(px-ox,py-oy)<reach).any(),f'the cut-out on {name} reaches {other}'
    return out

def beacon_light(shut,opened,at,boxes):
    """the finale's beacon: all that its light changes, in the room and out at sea, so it is as large as the picture
    and nothing of it ends in an edge. Returns {name: (RGBA image, its center)}"""
    def alpha_of(mine,rgb):
        return np.clip(nd.gaussian_filter(nd.binary_dilation(mine,iterations=4).astype('f'),1.5)*1.3,0,1),rgb
    w,h=shut.size; cut=cut_out(opened,changes(shut,opened,3)[0],[round(v) for v in at['light']],w//2,h//2,alpha_of)
    assert cut[0].size==shut.size; laid_is_open(shut,opened,cut,0)
    return dict(light=cut)

def light_spark_and_door(shut,opened,at,boxes):
    """the lamp room's cut-outs: the great lamp at full strength, the spark lit, and the Radio Room's
    door open. Returns {name: (RGBA image, its center)}"""
    changed,u=changes(shut,opened,6)
    def half(name,more):
        """as far from the point as the thing's box, and `more` pixels"""
        (x,y),(l,t,r,b)=at[name],boxes[name]; return max(x-l,r-x)+round(more*u),max(y-t,b-y)+round(more*u)
    def glow(name,s,strength):
        def alpha_of(mine,rgb):
            # the thing whole, with its lines, and a warm light around it. Only in its box: a line elsewhere can fall
            # a pixel off from one render to the next
            (x,y),(l,t,r,b)=at[name],boxes[name]; h,w=mine.shape; own=np.zeros_like(mine); own[t-y+h//2:b-y+h//2+1,l-x+w//2:r-x+w//2+1]=True; mine=mine&own
            thing=nd.binary_fill_holes(nd.binary_closing(mine,iterations=4)); halo=np.clip(nd.gaussian_filter(thing.astype('f'),s*u)*1.8,0,1)*strength
            return np.where(thing,1,halo),np.where(thing[...,None],rgb,h2('#FFD27A'))
        return alpha_of
    # the door goes down to its foot, and up no further than that: clear of the spark over it
    (x,y),(l,_,_,b)=at['doorway'],boxes['radio']; foot=round(4*u)
    out=dict(light=cut_out(opened,changed,at['light'],*half('light',60),glow('light',24,.55)),
             spark=cut_out(opened,changed,at['spark'],*half('spark',30),glow('spark',10,.6)),
             open=cut_out(opened,changed,at['doorway'],x-l-foot,b-y+foot,redrawn(u)))
    laid_is_open(shut,opened,out['open'],6)
    return out
