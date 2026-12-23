"""One picture for each piece of furniture and each way it can face (#1017), into
src/assets/corner/pieces/: _make.py [name ...], a name being its file's, such as home-chest; all
of them without a name. Size, place and turns come from content/core/home.json (art/README.md)."""
import hashlib, importlib, json, os, subprocess, sys, tempfile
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
    import toon
    from toon import at,Cam
    data=pieces()[name]; w,d=data['size']; wall=data['place']=='wall'
    c=Cam(p=30,ortho=21.4*SIZE/1920)
    # the floor's frame of art/corner/draw.py: +x toward the back of the rows, +y toward the back of the columns
    turn=({'left':0,'right':-90}[way] if wall else TURN[way]-90)
    with at(0,0,0,45):
        with at(0,0,0,turn):
            with at((w-1)*U/2 if wall else 0): importlib.import_module(name).piece(state or None)
    # the anchor: a wall piece's first slot, a floor piece's back corner
    r=.7071; x,y=(0,0) if wall else (d*U/2,w*U/2); ax,ay=c.px(((x-y)*r,(x+y)*r,0))
    shadow=[]
    if data['place']=='floor':
        from scipy.spatial import ConvexHull
        # down the sun's rays onto the floor
        pts=[c.px((x-SUN[0]/SUN[2]*z,y-SUN[1]/SUN[2]*z,0)) for x,y,z in toon.V]
        shadow=[[round(float(pts[i][0]-ax),1),round(float(pts[i][1]-ay),1)] for i in ConvexHull(pts).vertices]
    Path('out.json').write_text(json.dumps(dict(anchor=[ax,ay],shadow=shadow)))
    c.shoot(str(Path.cwd()/'out.exr'),SUN,2*K)

def make(name):
    sys.path[:0]=[str(HERE),str(ART)]
    from ink import picture
    from PIL import Image
    data=pieces()[name]; states=list(getattr(importlib.import_module(name),'STATES',()))
    ways=['left','right'] if data['place']=='wall' else ['room',*data.get('turns',[])]
    stamp=scripts_hash(name)   # before the render: an edit made during it must show
    shots={}; views={}
    for way in ways:
        for state in ['',*states]:
            key=f'{way}.{state}' if state else way
            with tempfile.TemporaryDirectory() as tmp:
                subprocess.run([sys.executable,__file__,'--render',name,way,state],cwd=tmp,check=True,env={**os.environ,'SIZE':f'{SIZE}x{SIZE}'})
                img=picture(str(Path(tmp,'out.exr')),True,2*K,vignette=False).resize((round(SIZE*K),)*2,Image.LANCZOS)
                seen=json.loads(Path(tmp,'out.json').read_text())
            l,t,r,b=img.getchannel('A').getbbox()
            assert l>0 and t>0 and r<img.width and b<img.height,f'{name} {key} runs off the canvas'
            ax,ay=seen['anchor']; file=f'{name}.{key}.avif'; shots[file]=img.crop((l,t,r,b))
            views[key]=dict(file=file,box=[round(v,3) for v in(l/K-ax,t/K-ay,(r-l)/K,(b-t)/K)],**({'shadow':seen['shadow']} if seen['shadow'] else {}))
    # everything is drawn: only now is the old set taken away
    OUT.mkdir(parents=True,exist_ok=True)
    for old in OUT.glob(f'{name}.*.avif'): old.unlink()
    for file,img in shots.items(): img.save(OUT/file,quality=60); print(file,img.size,(OUT/file).stat().st_size)
    (OUT/f'{name}.json').write_text(json.dumps(dict(states=states,size=data['size'],views=views,hash=stamp),indent=2)+'\n')

if __name__=='__main__':
    if sys.argv[1:2]==['--render']: render(*sys.argv[2:])
    else:
        for name in sys.argv[1:] or sorted(f.stem for f in HERE.glob('*.py') if not f.name.startswith('_')): make(name)
