// The annotations made on the page ("批注" / "Annotate" in edit.js): what the AI assistant is asked to change. Node ≥ 22.
// Annotation mode allows the same changes as edit mode, but they are kept in a document of their own and never shown to viewers.
// An item drawn in annotation mode (box, arrow, text …) is shown on one step only: the step (讲解页) on which it was drawn.
//   node tools/notes.mjs --url "<link>"                 the annotations in words, page by page, with the steps (讲解页, numbered
//                                                      as on the counter at the bottom right) where they show
//   node tools/notes.mjs --url "<link>" --json          the same as JSON: {of, rev, pages: [{key, title, items, steps}], doc}
//   node tools/notes.mjs --url "<link>" --shots <dir>   also pictures of each of those steps: <page>-<step>-now.webp (as viewers
//                                                      see it) and <page>-<step>-note.webp (with the annotations), to look at first
//   node tools/notes.mjs --url "<link>" --clear         remove the annotations once the changes are made (they stay in the
//                                                      annotation versions; run tools/history.mjs after first)
//   --fast                                              words only, without opening the site to find the steps
// <link> = the link that opens the site, e.g. https://x.example.com/?k=<VIEW_KEY> (see tools/site.mjs for the edit key).
import {mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {site, browse, bytes, arg, stepDiff} from './site.mjs';
import {describeNotes, notesText} from './annotations.mjs';

// {note, base, now, pages}; with steps: true each page gets steps: [n, …]; shots: <dir> writes the pictures; b: a browser from browse()
export async function readNotes(S, {steps = false, shots = null, b = null} = {}) {
  const note = await S.notes(); if (!note || note.of == null) return {note, pages: []};
  const base = note.of ? await S.doc(note.of) : {}, now = await S.doc(), C = await S.call('/content.json').catch(() => null);
  const titles = new Map((C && C.scenes || []).map(s => [s.key, typeof s.title === 'object' ? s.title.zh ?? s.title.en : s.title]));
  const titleOf = k => (note.pages && note.pages[k] && (note.pages[k].title?.zh ?? note.pages[k].title)) || titles.get(k) || k;
  const pages = describeNotes(base, note, titleOf), keys = pages.map(p => p.key).filter(k => k && k !== '*');
  if ((steps || shots) && keys.length) {
    const own = !b; b = b || await browse(S.link);
    try {
      const A = await b.pictures(keys, base || undefined, {steps: true}), B = await b.pictures(keys, note, {steps: true});
      if (shots) mkdirSync(shots, {recursive: true});
      for (const [j, p] of pages.entries()) {
        if (!p.key || p.key === '*') continue;
        const D = await stepDiff(b, A[p.key], B[p.key], async () => (await b.pictures([p.key], note, {steps: true}))[p.key]); p.steps = [...new Set(D.map(([q, s]) => (s || q).n))];
        if (!shots) continue;
        const name = String(j + 1).padStart(2, '0'), L = D.length ? D : [[A[p.key] && A[p.key].steps.at(-1), B[p.key] && B[p.key].steps.at(-1)]];
        for (const [q, s] of L) { const n = (s || q || {}).n || 0; if (q) writeFileSync(join(shots, `${name}-${n}-now.webp`), bytes(q.data)); if (s) writeFileSync(join(shots, `${name}-${n}-note.webp`), bytes(s.data)); }
      }
    } finally { if (own) await b.close(); }
  }
  return {note, base, now, pages};
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const S = site(arg('--url')), shots = arg('--shots'), clear = process.argv.includes('--clear');
  const {note, now, pages} = await readNotes(S, {steps: !clear && !process.argv.includes('--fast'), shots: clear ? null : shots});
  if (clear) {
    if (!note || note.of == null) console.log('no annotations');
    else { await S.saveNotes({v: 1, scenes: {}}, note.rev || 0); console.log(`annotations cleared (${pages.length} pages; version ${note.rev} is kept in their history)`); }
  } else if (process.argv.includes('--json')) console.log(JSON.stringify({of: note && note.of, rev: note && note.rev, pages, doc: note}, null, 1));
  else {
    if (!pages.length) console.log('no annotations');
    else { if (now && note.of !== (now.rev || 0)) console.log(`(the annotations were made on version ${note.of}; viewers now see version ${now.rev || 0})\n`); console.log(notesText(pages)); }
    if (shots && pages.length) console.log(`\npictures: ${shots} (<page>-<step>-now / -note; pages: ${pages.map((p, i) => p.key && p.key !== '*' ? `${String(i + 1).padStart(2, '0')} = ${p.key}` : null).filter(Boolean).join(', ')})`);
  }
}
