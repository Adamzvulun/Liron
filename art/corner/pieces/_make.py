"""One picture for each piece of furniture and each way it can face (#1017), into
src/assets/corner/pieces/: _make.py [name ...], a name being its file's, such as home-chest; all
of them without a name. Size, place and turns come from content/core/home.json (art/README.md)."""
import hashlib, importlib, json, math, os, subprocess, sys, tempfile
from pathlib import Path

HERE=Path(__file__).resolve().parent; ART=HERE.parents[1]; ROOT=ART.parent; OUT=ROOT/'src/assets/corner/pieces'
K=1.6; SIZE=800   # pixels of a picture to a stage unit; the canvas a piece is shot on, in stage units
U=.87; SUN=(-.30,-.52,.80)
TURN={'room':0,'away':180,'to-right':90,'to-left':-90}   # +column is to the right of the old room's view

def pieces():
    home=json.loads((ROOT/'content/core/home.json').read_text())
    return {i['id'].replace(':','-'):i['data'] for i in home['items'] if i['type'] in('home-piece','home-furniture')}

def scripts_hash(name):
    """tests/corner-furniture-pictures.test.ts hashes the same files in the same order"""
    s=hashlib.sha256()
    for f in [ART/'ink.py',ART/'toon.py',*sorted(HERE.glob('_*.py')),HERE/f'{name}.py']:
        s.update(f.relative_to(ART).as_posix().encode()+b'\0'+f.read_bytes()+b'\0')
    return s.hexdigest()

def render(name,way,state):
    """one view, shot to out.exr with out.json; runs in a process of its own, as toon keeps its model in globals"""
    sys.path[:0]=[str(HERE),str(ART)]
    import numpy as np, toon
    from toon import at,Cam
    data=pieces()[name]; w,d=data['size']; wall=data['place']=='wall'
    c=Cam(p=30,ortho=21.4*SIZE/1920)
    # the floor's frame of art/corner/draw.py: +x toward the back of the rows, +y toward the back of the columns
    turn=({'left':0,'right':-90}[way] if wall else TURN[way]-90)
    with at(0,0,0,45):
        with at(0,0,0,turn):
            with at((w-1)*U/2 if wall else 0):
                module=importlib.import_module(name); info={}; point=None
                if state.startswith('part:'): key,i=state[5:].split('.'); info=module.part(key,int(i))
                else: module.piece(state or None)
                if 'point' in info:
                    point=np.array([info['point']],float)
                    for place in reversed(toon._t): point=place(point)
    # the anchor: a wall piece's first slot, a floor piece's back corner
    r=.7071; x,y=(0,0) if wall else (d*U/2,w*U/2); ax,ay=c.px(((x-y)*r,(x+y)*r,0))
    shadow=[]
    if data['place']=='floor':
        from scipy.spatial import ConvexHull
        # down the sun's rays onto the floor
        pts=[c.px((x-SUN[0]/SUN[2]*z,y-SUN[1]/SUN[2]*z,0)) for x,y,z in toon.V]
        shadow=[[round(float(pts[i][0]-ax),1),round(float(pts[i][1]-ay),1)] for i in ConvexHull(pts).vertices]
    # a part is placed by a point of its own; one that goes round a level circle gives its ellipse too
    seen=dict(anchor=[ax,ay],shadow=shadow)
    if point is not None: seen['at']=[float(v) for v in c.px(point[0])]
    if 'ring' in info:
        cx,cy=c.px(point[0]+(0,0,info['lift'])); rx=info['ring']*toon.W/c.o
        seen['more']=dict(ring=[round(float(v),2) for v in(cx-ax,cy-ay,rx,rx*math.sin(toon.R(c.p)))],rest=info['rest'])
    if 'only' in info: seen['only']=sorted(info['only'])
    Path('out.json').write_text(json.dumps(seen))
    c.shoot(str(Path.cwd()/'out.exr'),SUN,2*K)

def shot(name,way,state):
    """one picture, cut to what is drawn; its box from the piece's anchor, or from its own point"""
    import numpy as np
    from ink import picture,load,disk
    from PIL import Image
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run([sys.executable,__file__,'--render',name,way,state],cwd=tmp,check=True,env={**os.environ,'SIZE':f'{SIZE}x{SIZE}'})
        exr=str(Path(tmp,'out.exr')); img=picture(exr,True,2*K,vignette=False)
        seen=json.loads(Path(tmp,'out.json').read_text())
        if 'only' in seen:
            # shot with what hides it, then cut to its own faces and their ink line
            own=disk(np.isin(np.rint(load(exr)['d'][...,0]*1000),seen['only']),2*K+1)
            a=np.array(img); a[~own]=0; img=Image.fromarray(a,'RGBA')
    img=img.resize((round(SIZE*K),)*2,Image.LANCZOS)
    l,t,r,b=img.getchannel('A').getbbox()
    assert l>0 and t>0 and r<img.width and b<img.height,f'{name} {way} {state} runs off the canvas'
    ax,ay=seen.get('at',seen['anchor'])
    return img.crop((l,t,r,b)),[round(v,3) for v in(l/K-ax,t/K-ay,(r-l)/K,(b-t)/K)],seen

def sheet(frames):
    """frames in a grid, one file: where each is in it, and its box, in stage units"""
    from PIL import Image
    cols=math.ceil(math.sqrt(len(frames))); w,h=(max(f[0].size[i] for f in frames)+2 for i in(0,1))
    img=Image.new('RGBA',(cols*w,math.ceil(len(frames)/cols)*h)); listed=[]
    for n,(frame,box,_) in enumerate(frames):
        x,y=n%cols*w+1,n//cols*h+1; img.paste(frame,(x,y)); listed.append(dict([('from',[x/K,y/K]),('box',box)]))
    return img,dict(size=[v/K for v in img.size],frames=listed)

def make(name):
    sys.path[:0]=[str(HERE),str(ART)]
    data=pieces()[name]; module=importlib.import_module(name); states=list(getattr(module,'STATES',()))
    ways=['left','right'] if data['place']=='wall' else ['room',*data.get('turns',[])]
    stamp=scripts_hash(name)   # before the render: an edit made during it must show
    shots={}; views={}; moving={}
    for way in ways:
        for state in ['',*states]:
            key=f'{way}.{state}' if state else way
            file=f'{name}.{key}.avif'; shots[file],box,seen=shot(name,way,state)
            views[key]=dict(file=file,box=box,**({'shadow':seen['shadow']} if seen['shadow'] else {}))
    # the moving parts, drawn for the way `room` only: no piece that has them turns
    for key,many in getattr(module,'PARTS',{}).items():
        drawn=[shot(name,'room',f'part:{key}.{i}') for i in range(many or 1)]
        if key in getattr(module,'SHEETS',()):
            file=f'{name}.{key}.avif'; shots[file],listed=sheet(drawn); moving[key]=dict(file=file,**listed)
            continue
        listed=[]
        for i,(img,box,seen) in enumerate(drawn):
            file=f'{name}.{key}{i if many else ""}.avif'; shots[file]=img; listed.append(dict(file=file,box=box,**seen.get('more',{})))
        moving[key]=listed if many else listed[0]
    # everything is drawn: only now is the old set taken away
    OUT.mkdir(parents=True,exist_ok=True)
    for old in OUT.glob(f'{name}.*.avif'): old.unlink()
    quality=getattr(module,'QUALITY',{})   # by the key in the file's name, where 60 is too heavy
    for file,img in shots.items(): img.save(OUT/file,quality=quality.get(file[len(name)+1:-len('.avif')],60)); print(file,img.size,(OUT/file).stat().st_size)
    (OUT/f'{name}.json').write_text(json.dumps(dict(states=states,size=data['size'],views=views,**({'moving':moving} if moving else {}),hash=stamp),indent=2)+'\n')

if __name__=='__main__':
    if sys.argv[1:2]==['--render']: render(*sys.argv[2:])
    else:
        for name in sys.argv[1:] or sorted(f.stem for f in HERE.glob('*.py') if not f.name.startswith('_')): make(name)
