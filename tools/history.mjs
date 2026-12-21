// The change history (editor → "Changes" → "Edits"): pictures of each step (讲解页) that looks different, before and after a round of changes.
// Saving in edit mode adds an entry by itself; changes made by the AI assistant (in scenes.js, after annotations) are recorded with:
//   node tools/history.mjs before --url "<link>"     pictures of every step as the site is now (before changing anything)
//   … change the deck, deploy …
//   node tools/history.mjs after --url "<link>" --title "<what was changed>" [--notes]
//                                                     pictures again; each step that looks different goes into the history,
//                                                     before | after, with its number on the counter. --notes adds the current annotations (tools/notes.mjs)
//                                                     as the request that led to it; clear them afterwards with notes.mjs --clear.
// The pictures of "before" are kept in --dir (default: the system's temp folder, one per site). Node ≥ 22.
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {site, browse, bytes, arg, stepDiff} from './site.mjs';
import {readNotes} from './notes.mjs';
import {onSteps} from './annotations.mjs';

const what = process.argv[2], S = site(arg('--url')), dir = arg('--dir') || join(tmpdir(), 'sr-history-' + new URL(S.link).hostname.replace(/[^a-z0-9.-]/gi, '_'));
const file = join(dir, 'before.json');
if (what !== 'before' && what !== 'after') { console.error('usage: node tools/history.mjs before|after --url <link> [--title …] [--notes]'); process.exit(2); }
const b = await browse(S.link);
try {
  const now = await b.pictures(null, undefined, {steps: true});
  if (what === 'before') {
    mkdirSync(dir, {recursive: true}); writeFileSync(file, JSON.stringify({at: Date.now(), rev: (await S.doc() || {}).rev || 0, pages: now}));
    console.log(`before: ${Object.keys(now).length} pages → ${file}`);
  } else {
    if (!existsSync(file)) throw new Error('run "before" first: ' + file + ' is missing');
    const was = JSON.parse(readFileSync(file, 'utf8')).pages, keys = [...Object.keys(now), ...Object.keys(was).filter(k => !now[k])];
    const up = data => data ? S.upload(bytes(data)) : null, pages = [];
    for (const k of keys) {
      const x = was[k], y = now[k], D = x && y && x.steps ? await stepDiff(b, x, y, async () => (await b.pictures([k], undefined, {steps: true}))[k]) : null;
      if (D ? !D.length && x.text === y.text : x && y && x.text === y.text && (x.data === y.data || !await b.differ(x.data, y.data))) continue;
      const steps = []; for (const [q, s] of (D || []).slice(0, 12)) steps.push({n: (s || q).n, i: (s || q).i, uid: (s || q).uid, before: q ? await up(q.data) : null, after: s ? await up(s.data) : null});
      pages.push({key: k, title: (y || x).title, before: steps[0] ? steps[0].before : x ? await up(x.data) : null, after: steps[0] ? steps[0].after : y ? await up(y.data) : null, steps, ...(x && y && x.text === y.text ? {} : {beforeText: x ? x.text : '', afterText: y ? y.text : ''})});
    }
    const N = process.argv.includes('--notes') ? await readNotes(S, {steps: true, b}) : null, notes = N ? N.pages.flatMap(p => p.items.map(s => `${p.title}${onSteps(p)}：${s}`)) : [];
    if (!pages.length && !notes.length) console.log('no page looks different; nothing recorded');
    else { await S.addLog({by: N ? 'note' : 'edit', title: arg('--title') || '', rev: (await S.doc() || {}).rev || 0, noteRev: N && N.note ? N.note.rev || 0 : 0, notes, pages}); console.log(`history: ${pages.length} pages recorded (${pages.map(p => p.title).join(', ')})`); }
  }
  if (b.page.logs.length) console.warn('page errors:\n' + b.page.logs.join('\n'));
} finally { await b.close(); }
