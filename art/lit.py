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

def cutouts(spec,at,shots,u):
    """a room's cut-outs, each with its named point in its middle, so the app puts it there like any
    other point. spec: {name: dict(ids, at, lit?, halo?, glow?)}. shots: {False: (the picture at u
    times its size, its exr), True: the same of the room lit, and that render's own spec: its face
    ids differ}. `glow` is the square's light; the others
    are that picture's own pixels, with a soft edge of lamplight if `halo`"""
    out={}
    for name,s in spec.items():
        img,exr,*own=shots[bool(s.get('lit'))]; x,y=at[s['at']]; ids=(own[0] if own else spec)[name]['ids']
        if s.get('glow'):
            small,b=lit(exr,{name:ids},u)[name]; x0,y0=b['x'],b['y']
        else:
            on=np.isin(np.round(load(exr)['d'][...,0]*1000).astype(int),ids)
            body=nd.binary_dilation(on,iterations=round(1.5*u))
            halo=np.clip(blur(body.astype('f'),7*u)*2,0,1)*.6 if s.get('halo') else 0
            px=np.asarray(img,'f')/255
            color=np.where(body[...,None],px[...,:3],h2('#FFB43C')); alpha=np.where(body,1,halo)
            small=Image.fromarray((np.clip(np.dstack([color,alpha]),0,1)*255+.5).astype('uint8'),'RGBA')
            small=small.resize((round(small.width/u),round(small.height/u)),Image.LANCZOS)
            x0,y0,x1,y1=small.getchannel('A').point(lambda a:255 if a>2 else 0).getbbox(); small=small.crop((x0,y0,x1,y1))
        hw=max(x-x0,x0+small.width-x); hh=max(y-y0,y0+small.height-y)
        whole=Image.new('RGBA',(2*hw,2*hh)); whole.paste(small,(x0-x+hw,y0-y+hh)); out[name]=whole
    return out
def boxes(spec,exr,u):
    """where each named thing is seen, in the picture's pixels. spec: {name: face ids}"""
    ids=np.round(load(exr)['d'][...,0]*1000).astype(int); out={}
    for name,mine in spec.items():
        y,x=np.nonzero(np.isin(ids,mine))
        if len(x): out[name]=dict(x=round(x.min()/u),y=round(y.min()/u),width=round((x.max()-x.min()+1)/u),height=round((y.max()-y.min()+1)/u))
    return out
