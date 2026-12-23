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

def gate_and_milestone(shut,opened,at):
    """the courtyard's two cut-outs, from the same picture drawn shut and drawn open with only
    the first milestone passed. at: the picture's named points. Returns {name: (RGBA image, its center)}"""
    a,b=(np.asarray(i.convert('RGB'),'f') for i in(shut,opened)); changed=np.abs(a-b).max(-1)>24
    u=shut.width/1920 if shut.width>shut.height else shut.width/780
    def cut(name,half_w,half_h,alpha_of):
        x,y=at[name]; box=(x-half_w,y-half_h,x+half_w,y+half_h); mine=np.asarray(Image.fromarray(changed).crop(box))
        rgb=np.asarray(opened.convert('RGB').crop(box),'f')/255; alpha,rgb=alpha_of(mine,rgb)
        return Image.fromarray((np.clip(np.dstack([rgb,alpha]),0,1)*255+.5).astype('uint8'),'RGBA'),(x,y)
    def lamp(mine,rgb):
        # the lamp's own pixels and a warm light around it: no floor comes along, so it fits every milestone
        halo=np.clip(nd.gaussian_filter(mine.astype('f'),11*u)*1.8,0,1)*.6
        return np.where(mine,1,halo),np.where(mine[...,None],rgb,h2('#FFB43C'))
    def gate(mine,rgb):
        solid=nd.binary_fill_holes(nd.binary_closing(np.pad(mine,9),iterations=4))[9:-9,9:-9]
        return np.clip(nd.gaussian_filter(nd.binary_dilation(solid,iterations=3).astype('f'),2*u),0,1),rgb
    r=round(36*u)
    # `open` keeps all that differs around the gate, so a lamp lit for a later milestone would light it on screen.
    # Only the lamp's middle is read: the gate's leaves reach down to the stones nearest it
    d=round(4*u)
    for name,(x,y) in at.items():
        if name.startswith('milestone') and name!='milestone1':
            assert not changed[y-d:y+d,x-d:x+d].any(),f'{name} differs when the gate opens: light only milestone1'
    gw,gh=(150,190) if shut.width>shut.height else (105,145)
    return dict(milestone=cut('milestone1',r,r,lamp),open=cut('doorway',gw,gh,gate))
