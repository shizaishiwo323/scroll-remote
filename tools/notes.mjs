// The annotations made on the page ("批注" / "Annotate" in edit.js): what the AI assistant is asked to change. Node ≥ 22.
// Annotation mode allows the same changes as edit mode, but they are kept in a document of their own and never shown to viewers.
//   node tools/notes.mjs --url "<link>"                 the annotations in words, page by page
//   node tools/notes.mjs --url "<link>" --json          the same as JSON: {of, rev, pages: [{key, title, items}], doc}
//   node tools/notes.mjs --url "<link>" --shots <dir>   also pictures of each annotated page: <n>-now.webp (as viewers see it)
//                                                      and <n>-note.webp (with the annotations), to look at before changing it
//   node tools/notes.mjs --url "<link>" --clear         remove the annotations once the changes are made (they stay in the
//                                                      annotation versions; run tools/history.mjs after first)
// <link> = the link that opens the site, e.g. https://x.example.com/?k=<VIEW_KEY> (see tools/site.mjs for the edit key).
import {mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {site, browse, bytes, arg} from './site.mjs';
import {describeNotes, notesText} from './annotations.mjs';

export async function readNotes(S) {
  const note = await S.notes(); if (!note || note.of == null) return {note, pages: []};
  const base = note.of ? await S.doc(note.of) : {}, now = await S.doc(), C = await S.call('/content.json').catch(() => null);
  const titles = new Map((C && C.scenes || []).map(s => [s.key, typeof s.title === 'object' ? s.title.zh ?? s.title.en : s.title]));
  const titleOf = k => (note.pages && note.pages[k] && (note.pages[k].title?.zh ?? note.pages[k].title)) || titles.get(k) || k;
  return {note, base, now, pages: describeNotes(base, note, titleOf)};
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const S = site(arg('--url')), {note, now, pages} = await readNotes(S);
  if (process.argv.includes('--clear')) {
    if (!note || note.of == null) console.log('no annotations');
    else { await S.saveNotes({v: 1, scenes: {}}, note.rev || 0); console.log(`annotations cleared (${pages.length} pages; version ${note.rev} is kept in their history)`); }
  } else if (process.argv.includes('--json')) console.log(JSON.stringify({of: note && note.of, rev: note && note.rev, pages, doc: note}, null, 1));
  else {
    if (!pages.length) console.log('no annotations');
    else { if (now && note.of !== (now.rev || 0)) console.log(`(the annotations were made on version ${note.of}; viewers now see version ${now.rev || 0})\n`); console.log(notesText(pages)); }
    const dir = arg('--shots');
    if (dir && pages.length) {
      mkdirSync(dir, {recursive: true}); const keys = pages.map(p => p.key).filter(k => k && k !== '*'), b = await browse(S.link);
      try {
        const A = await b.pictures(keys), B = await b.pictures(keys, note);
        keys.forEach((k, i) => { const n = String(i + 1).padStart(2, '0'); if (A[k]) writeFileSync(join(dir, `${n}-now.webp`), bytes(A[k].data)); if (B[k]) writeFileSync(join(dir, `${n}-note.webp`), bytes(B[k].data)); });
        console.log(`\npictures: ${dir} (${keys.map((k, i) => `${String(i + 1).padStart(2, '0')} = ${k}`).join(', ')})`);
      } finally { await b.close(); }
    }
  }
}
