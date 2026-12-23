import './core/strictCsp.ts';
import './zz.css';
import { useState, type ComponentProps } from 'react';
import { createRoot } from 'react-dom/client';
import { Figure } from './core/avatar/Figure.tsx';
import { NOUR_LOOK } from './core/guide/nour.ts';
import {
  BEARDS, BUILDS, DEFAULT_LOOK, FACES, HAIRS, HAIR_COLOURS, SCARVES, SKINS, DYES, type Look,
} from './core/avatar/looks.ts';

const q0 = new URLSearchParams(location.search).get('s') ?? 'sheet';
const base: Look = { ...DEFAULT_LOOK, gear: {}, ...(q0 === 'sheet' ? { hair: 'swept' as const } : {}) };
const q = new URLSearchParams(location.search);
const scene = q.get('s') ?? 'sheet';
type P = Partial<ComponentProps<typeof Figure>> & { l?: Partial<Look>; t: string; h?: number };
function C({ l, t, h = 280, ...p }: P) {
  return (
    <div className="cell">
      <Figure look={{ ...base, ...l }} height={h} width={(h * 200) / 330} {...p} />
      <span>{t}</span>
    </div>
  );
}
const W = { legL: 14, legR: -14, armL: 12, armR: -12 };
const R = ({ title, c, cls = '' }: { title?: string; c: P[]; cls?: string }) => (
  <>
    {title && <h2>{title}</h2>}
    <div className={`row ${cls}`}>{c.map((p, i) => <C key={i} {...p} />)}</div>
  </>
);
const four = (t: string, extra: Partial<P> = {}): P[] => [
  { t: `${t} front`, ...extra },
  { t: `${t} front mirrored`, flip: true, ...extra },
  { t: `${t} back`, side: 'back', ...extra },
  { t: `${t} back mirrored`, side: 'back', flip: true, ...extra },
];
const ebonyScarf: Partial<Look> = { build: 'slim', skin: 'ebony', scarf: 'indigo' };

function Sheet() {
  const determined = ['cheerful', 'determined'] as const;
  return (
    <>
      <R c={four('', {})} />
      <R c={four('walking', { turns: W })} />
      <R c={[{ t: 'sitting', sit: true }, { t: 'sitting mirrored', sit: true, flip: true },
        { t: 'lantern (ebony)', pole: true, l: ebonyScarf },
        { t: 'broad sitting (ebony)', sit: true, l: { build: 'broad', skin: 'ebony', hair: 'curly', hairColour: 'black', beard: 'full' } }]} />
      {determined.map((face) => (
        <R key={face} c={SKINS.map((s) => ({ t: `${s.label}, ${face}`, view: 'portrait' as const, width: 230, height: 230, l: { skin: s.id, face, hair: 'swept', hairColour: 'black' } }))} />
      ))}
      <R cls="small" c={SKINS.map((s) => ({ t: 'at 60px', h: 99, l: { skin: s.id } }))} />
    </>
  );
}
function Matrix() {
  const which = q.get('m');
  if (which === 'build')
    return <>{BUILDS.map((b) => (
      <div key={b.id}>
        <R title={b.label} cls="" c={[...four(b.id, { l: { build: b.id } })]} />
        <R c={four(`${b.id} walking`, { l: { build: b.id }, turns: W })} />
        <R c={[{ t: 'sit', sit: true, l: { build: b.id } }, { t: 'sit mirrored', sit: true, flip: true, l: { build: b.id } },
          { t: 'pole', pole: true, l: { build: b.id } }, { t: 'pole mirrored', pole: true, flip: true, l: { build: b.id } }]} />
      </div>
    ))}</>;
  if (which === 'skin')
    return <>{SKINS.map((s) => <R key={s.id} title={s.label} c={[...four(s.id, { l: { skin: s.id } }), { t: 'sit', sit: true, l: { skin: s.id } }, { t: 'walk', turns: W, l: { skin: s.id } }]} />)}</>;
  if (which === 'hair')
    return <>{HAIRS.map((h) => <R key={h.id} title={h.label} c={[...four(h.id, { l: { hair: h.id } }), { t: 'sit', sit: true, l: { hair: h.id } }, { t: 'walk', turns: W, l: { hair: h.id } }]} />)}
      <R title="hair colours" c={HAIR_COLOURS.map((h) => ({ t: h.label, l: { hair: 'long', hairColour: h.id, beard: 'full' } }))} /></>;
  if (which === 'face')
    return <>{FACES.map((f) => <R key={f.id} title={f.label} c={SKINS.map((s) => ({ t: `${f.id} ${s.id}`, view: 'portrait' as const, width: 200, height: 200, l: { face: f.id, skin: s.id } }))} />)}
      {BEARDS.map((b) => <R key={b.id} title={`beard ${b.id}`} c={SKINS.map((s) => ({ t: s.id, view: 'portrait' as const, width: 200, height: 200, l: { beard: b.id, skin: s.id, hairColour: 'black' } }))} />)}</>;
  return <>
    {SCARVES.map((c) => <R key={c.id} title={`scarf ${c.label}`} c={[...four(c.id, { l: { scarf: c.id, hair: 'long' } }), { t: 'sit', sit: true, l: { scarf: c.id, beard: 'full' } }, { t: 'walk', turns: W, l: { scarf: c.id, build: 'broad' } }]} />)}
    <R title="scarf portraits x face/beard" c={[...FACES.map((f) => ({ t: f.id, view: 'portrait' as const, width: 200, height: 200, l: { scarf: 'white' as const, face: f.id, skin: 'ebony' as const } })), { t: 'scarf+beard', view: 'portrait' as const, width: 200, height: 200, l: { scarf: 'black' as const, beard: 'full' } }, { t: 'scarf+stubble', view: 'portrait' as const, width: 200, height: 200, l: { scarf: 'sand' as const, beard: 'stubble' } }]} />
    <R title="dyes (no pieces yet)" c={DYES.slice(0, 2).map((d) => ({ t: d.id, l: { gear: { torso: 'tunic' }, dye: d.id } }))} />
  </>;
}
function Joints() {
  const big = [-35, -20, 20, 35];
  return <>
    {(['legL', 'legR', 'armL', 'armR', 'head'] as const).map((n) => <R key={n} title={n} c={[...big.map((a) => ({ t: `${a}`, turns: { [n]: a } })), ...big.map((a) => ({ t: `back ${a}`, side: 'back' as const, turns: { [n]: a } }))]} />)}
  </>;
}
const friendLooks: Partial<Look>[] = SKINS.concat(SKINS.slice(0, 2)).map((s, i) => ({
  skin: s.id, build: BUILDS[i % 3]!.id, hair: HAIRS[i % 6]!.id, face: FACES[i % 4]!.id,
  scarf: i === 3 || i === 6 ? SCARVES[i % 6]!.id : undefined, beard: i === 5 ? 'full' : 'none',
}));
function Eight() {
  const w = Number(q.get('w') ?? 56), h = Number(q.get('h') ?? 92);
  return <div className="row phone">{friendLooks.map((l, i) => <div className="cell" key={i}><Figure look={{ ...base, ...l }} shadow width={w} height={h} /><span>{`friend ${i + 1}`}</span></div>)}</div>;
}
function Load() {
  const [n, setN] = useState(1);
  const [epoch, setEpoch] = useState(0);
  const [look, setLook] = useState<Look>(base);
  return <>
    <button id="more" onClick={() => setN(n + 1)}>more</button>
    <button id="remount" onClick={() => setEpoch(epoch + 1)}>remount</button>
    <button id="broad" onClick={() => setLook({ ...base, build: 'broad' })}>broad</button>
    <button id="avg" onClick={() => setLook(base)}>average</button>
    <p id="above">above</p>
    <div className="row" key={epoch}>
      {Array.from({ length: n }, (_, i) => <div className="cell" key={i}><Figure look={look} className="fig" width={120} height={198} /><span>under</span></div>)}
    </div>
  </>;
}
function Portraits() {
  const tall: P[] = [...HAIRS.map((h) => ({ t: h.id, l: { hair: h.id } })), { t: 'scarf', l: { scarf: 'indigo' as const } }, { t: 'beard', l: { beard: 'full' as const, hair: 'curly' as const, skin: 'ebony' as const } }];
  return <>{BUILDS.map((b) => <div key={b.id}>
    <R title={b.id} c={tall.map((p) => ({ ...p, view: 'portrait' as const, width: 130, height: 130, className: 'edge', l: { ...p.l, build: b.id } }))} />
  </div>)}
  <R title="HUD size 56" cls="tiny" c={tall.map((p) => ({ ...p, view: 'portrait' as const, width: 56, height: 56, className: 'edge' }))} />
  <R title="beard close" c={FACES.map((f) => ({ t: f.id, view: 'portrait' as const, width: 420, height: 420, l: { face: f.id, beard: 'full' as const, hairColour: 'black' as const, skin: 'sand' as const } }))} />
  </>;
}
function Two() {
  return <R c={[{ t: 'Sand traveler', l: {} }, { t: 'Nour', l: NOUR_LOOK, pole: true }, { t: 'same again', l: {} }]} />;
}
const scenes: Record<string, () => React.JSX.Element> = { sheet: Sheet, matrix: Matrix, joints: Joints, eight: Eight, portraits: Portraits, load: Load, two: Two };
const S = scenes[scene]!;
createRoot(document.getElementById('root')!).render(<S />);
