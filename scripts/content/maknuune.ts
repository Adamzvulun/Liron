// Builds content/arabic/maknuune-words.json from the official Maknuune lexicon (CC BY-SA 4.0, ADR 0065).
// Run: node --experimental-strip-types scripts/content/maknuune.ts <path-to-zip> <path-to-levanti_v1.csv>
// The zip: https://drive.google.com/uc?id=1prIUi6nw9DHVkvBx0YiVcm6aQYYfqXLy&export=download (v1.0.1).
// Levanti: https://huggingface.co/datasets/guymorlan/levanti/resolve/main/levanti_v1.csv
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SHA256 = '7aa9b53d494965801143a62b6bafabceb2fe5377fdc3551bbe802d654826bb0f';
const LEVANTI_SHA256 = 'b1945feaa70d3e02cce67e8ac6b3d4b1197e950f323896c93efcf7c235dfd950';
const KEEP_TOP = 360; // #776: 300 plus a margin of 60
const TSV = 'maknuune-v1.0.1/maknuune-v1.0.1.tsv';
const HEADER =
  'ID ROOT ROOT_NTWS ROOT_1 LEMMA LEMMA_SEARCH FORM LEMMA_BW FORM_BW CAPHI++ ANALYSIS GLOSS GLOSS_MSA EXAMPLE_USAGE NOTES SOURCE ANNOTATOR'.split(
    ' ',
  );
const KEEP = ['NOUN:MS', 'NOUN:FS', 'NOUN:P', 'ADJ:MS', 'ADJ:P', 'ADJ:FS', 'NOUN_ACT:MS', 'VERB:P'];

export type Word = {
  id: number;
  lemma: string;
  root: string;
  gloss: string;
  pos: string;
  caphi: string;
  example?: string;
};

// Curly quotes and one-character ellipsis, as tests/spelling.test.ts wants for what a player reads.
const typography = (t: string) =>
  t
    .replace(/\.\.\./g, '…')
    .replace(/(\w)'(?=\w)/g, '$1’')
    .replace(/"([^"]*)"/g, '“$1”')
    .replace(/"/g, '') // an unbalanced quote
    .replace(/ {2,}/g, ' ');

// The lexicon's glosses are British; tests/spelling.test.ts wants American for what a player reads.
const american = (t: string) =>
  t
    .replace(/\b(colo|neighbo|favo|hono|behavio|flavo|armo)ur/gi, '$1r')
    .replace(/\btowards\b/gi, 'toward')
    .replace(/\b(cancel|travel)l(?=ed|ing|er)/gi, '$1')
    .replace(/\bgrey\b/gi, 'gray')
    .replace(/\b(realis|organis|recognis)(?=e|es|ed|ing\b)/gi, (w) => w.slice(0, -1) + 'z')
    .replace(/\bcentre/gi, 'center');

// Rows are objects keyed by the header names. Pure: no I/O.
export function filterRows(rows: Record<string, string>[]): Word[] {
  const seen = new Set<string>();
  const out: Word[] = [];
  const byId = [...rows].sort((a, b) => Number(a.ID) - Number(b.ID));
  for (const r of byId) {
    const pos = r.ANALYSIS ?? '';
    if (!KEEP.some((k) => pos === k || pos.startsWith(k + ':') || pos.startsWith(k + ' ')))
      continue;
    if (pos.includes(':PHRASE') || pos.startsWith('NOUN_PROP')) continue;
    const lemma = (r.LEMMA ?? '').trim();
    if (!lemma || /\s/.test(lemma) || seen.has(lemma)) continue;
    const gloss = american(
      typography(
        (r.GLOSS ?? '')
          .replace(/_\[auto\]/g, '')
          .replace(/_/g, ' ')
          .trim(),
      ),
    );
    if (!gloss) continue;
    seen.add(lemma);
    const example = (r.EXAMPLE_USAGE ?? '').split('#')[0]?.trim();
    out.push({
      id: Number(r.ID),
      lemma,
      root: r.ROOT ?? '',
      gloss,
      pos: pos.split(':').slice(0, 2).join(':'),
      caphi: r['CAPHI++'] ?? '',
      ...(example ? { example } : {}),
    });
  }
  return out;
}

const bare = (t: string) => t.replace(/[\u064b-\u0652\u0670\u0640]/g, '');
// A bare ب, ل or ف is never stripped: بعض ("some") must not count for عض.
const PREFIXES = ['ال', 'بال', 'لل', 'فال', 'و'];

// Tags (before any ":") of function words, read from the lexicon's own ANALYSIS column.
const FUNCTION_TAG =
  /^(PREP|CONJ|CONJ_SUB|PRON|PRON_\w+|PART|PART_\w+|ADV|ADV_\w+|INTERJ|NOUN_QUANT|NOUN_NUM|ADJ_NUM|VERB_PSEUDO)$/;

// Drops a word whose bare spelling is also a function word in any row of the whole lexicon.
export function dropFunctionWords(words: Word[], rows: Record<string, string>[]): Word[] {
  const fn = new Set(
    rows
      .filter((r) => FUNCTION_TAG.test((r.ANALYSIS ?? '').split(':')[0] ?? ''))
      .map((r) => bare(r.LEMMA ?? '')),
  );
  return words.filter((w) => !fn.has(bare(w.lemma)));
}

// One word per bare spelling: the lowest id.
export function oneWordPerSpelling(words: Word[]): Word[] {
  const seen = new Set<string>();
  return [...words]
    .sort((a, b) => a.id - b.id)
    .filter((w) => !seen.has(bare(w.lemma)) && seen.add(bare(w.lemma)));
}

export type Senses = {
  pick: Record<string, number>;
  drop: string[];
  caphi?: Record<string, string>;
};

// Our curation (#792): `pick` swaps a spelling's lemma for the candidate with that id, `drop` removes the spelling,
// and `caphi` (#891) replaces a word's pronunciation where the lexicon gives another form than its lemma.
// A pick whose id is not a candidate with that spelling, or a drop no candidate has, throws, so a
// stale or mistyped file fails loudly.
export function applySenses(chosen: Word[], candidates: Word[], senses: Senses): Word[] {
  for (const [spelling, id] of Object.entries(senses.pick)) {
    if (!candidates.some((c) => c.id === id && bare(c.lemma) === spelling))
      throw new Error(`Unknown sense id ${id} for ${spelling}`);
  }
  for (const spelling of senses.drop)
    if (!candidates.some((c) => bare(c.lemma) === spelling))
      throw new Error(`Drop names no candidate: ${spelling}`);
  const caphi = senses.caphi ?? {};
  for (const id of Object.keys(caphi))
    if (!candidates.some((c) => c.id === Number(id))) throw new Error(`Unknown caphi id ${id}`);
  return chosen
    .filter((w) => !senses.drop.includes(bare(w.lemma)))
    .map((w) => {
      const id = senses.pick[bare(w.lemma)];
      const word = id === undefined ? w : (candidates.find((c) => c.id === id) ?? w);
      const fixed = caphi[String(word.id)];
      return fixed === undefined ? word : { ...word, caphi: fixed };
    });
}

// Counts each word's bare spelling as a whole token in the sentences (after stripping up to two
// leading prefixes where the rest matches), keeps the top `limit` with a count, ties by id.
export function rankWords(words: Word[], sentences: string[], limit = KEEP_TOP): Word[] {
  const byBare = new Map<string, Word[]>();
  for (const w of words) byBare.set(bare(w.lemma), [...(byBare.get(bare(w.lemma)) ?? []), w]);
  const counts = new Map<Word, number>();
  for (const sentence of sentences) {
    for (const token of sentence.match(/[\p{Script=Arabic}]+/gu) ?? []) {
      let t = bare(token);
      for (let i = 0; i < 3; i++) {
        const hit = byBare.get(t);
        if (hit) {
          for (const w of hit) counts.set(w, (counts.get(w) ?? 0) + 1);
          break;
        }
        const p = PREFIXES.find((x) => t.startsWith(x) && t.length - x.length >= 2);
        if (!p) break;
        t = t.slice(p.length);
      }
    }
  }
  const n = (w: Word) => counts.get(w) ?? 0;
  return words
    .filter((w) => n(w) > 0)
    .sort((a, b) => n(b) - n(a) || a.id - b.id)
    .slice(0, limit);
}

// Minimal RFC 4180 reader for the dialect and arabic columns (quoted fields may hold newlines).
export function palestinianSentences(csv: string): string[] {
  const head = csv
    .slice(0, csv.indexOf('\n'))
    .replace(/^\uFEFF/, '')
    .trim()
    .split(',');
  const di = head.indexOf('dialect');
  const ai = head.indexOf('arabic');
  if (di < 0 || ai < 0) throw new Error(`Unexpected Levanti header: ${head.join(',')}`);
  const out: string[] = [];
  let row: string[] = [];
  let cur = '';
  let quoted = false;
  const endRow = () => {
    row.push(cur);
    if (row[di] === 'Palestinian' && row[ai]) out.push(row[ai]);
    row = [];
    cur = '';
  };
  for (let i = csv.indexOf('\n') + 1; i < csv.length; i++) {
    const c = csv[i];
    if (quoted) {
      if (c !== '"') cur += c;
      else if (csv[i + 1] === '"') {
        cur += '"';
        i++;
      } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(cur);
      cur = '';
    } else if (c === '\n') endRow();
    else if (c !== '\r') cur += c;
  }
  if (cur || row.length) endRow();
  return out;
}

export function parseTsv(text: string): Record<string, string>[] {
  const [head, ...lines] = text.split(/\r?\n/);
  const cols = (head ?? '').split('\t');
  if (cols.join(' ') !== HEADER.join(' ')) throw new Error(`Unexpected Maknuune header: ${head}`);
  return lines
    .filter((l) => l.trim())
    .map((l) => {
      const cells = l.split('\t');
      return Object.fromEntries(cols.map((c, i) => [c, cells[i] ?? '']));
    });
}

async function main() {
  const [zip, levanti] = process.argv.slice(2);
  if (!zip || !levanti) throw new Error('Usage: maknuune.ts <zip> <levanti_v1.csv>');
  const sum = createHash('sha256').update(readFileSync(zip)).digest('hex');
  if (sum !== SHA256) throw new Error(`Zip checksum mismatch: ${sum}`);
  const text = execFileSync('unzip', ['-p', zip, TSV], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const csv = readFileSync(levanti);
  const lsum = createHash('sha256').update(csv).digest('hex');
  if (lsum !== LEVANTI_SHA256) throw new Error(`Levanti checksum mismatch: ${lsum}`);
  const rows = parseTsv(text);
  const candidates = dropFunctionWords(filterRows(rows), rows);
  const senses = JSON.parse(
    readFileSync(join(import.meta.dirname, 'maknuune-senses.json'), 'utf8'),
  );
  const words = rankWords(
    applySenses(oneWordPerSpelling(candidates), candidates, senses),
    palestinianSentences(csv.toString('utf8')),
  );
  const file = {
    license: 'CC BY-SA 4.0',
    credit:
      'Dibas, Khairallah, Habash, Sadi, Sairafy, Sarabta, Ardah. “Maknuune: A Large Open Palestinian Arabic Lexicon.” WANLP 2022, pages 131–141. Word order from Levanti (guymorlan/levanti, https://huggingface.co/datasets/guymorlan/levanti, CC BY-SA 4.0), used for ranking only.',
    source: 'https://sites.google.com/nyu.edu/palestine-lexicon',
    changes: 'filtered, ranked, reformatted; a few pronunciations corrected to their lemma',
    words,
  };
  const out = join(import.meta.dirname, '../../content/arabic/maknuune-words.json');
  writeFileSync(out, JSON.stringify(file, null, 2) + '\n');
  execFileSync('npx', ['prettier', '--write', out], { stdio: 'inherit' });
  console.log(`${words.length} words`);
}

if (process.argv[1] === import.meta.filename) await main();
