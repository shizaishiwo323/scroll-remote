// The change history (editor → "Changes" → "History"): pictures of the pages before and after a round of changes, side by side.
// Saving in edit mode adds an entry by itself; changes made by the AI assistant (in scenes.js, after annotations) are recorded with:
//   node tools/history.mjs before --url "<link>"     pictures of every page as the site is now (before changing anything)
//   … change the deck, deploy …
//   node tools/history.mjs after --url "<link>" --title "<what was changed>" [--notes]
//                                                     pictures again; each page that looks different goes into the history,
//                                                     before | after. --notes adds the current annotations (tools/notes.mjs)
//                                                     as the request that led to it; clear them afterwards with notes.mjs --clear.
// The pictures of "before" are kept in --dir (default: the system's temp folder, one per site). Node ≥ 22.
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {site, browse, bytes, arg} from './site.mjs';
import {readNotes} from './notes.mjs';

const what = process.argv[2], S = site(arg('--url')), dir = arg('--dir') || join(tmpdir(), 'sr-history-' + new URL(S.link).hostname.replace(/[^a-z0-9.-]/gi, '_'));
const file = join(dir, 'before.json');
if (what !== 'before' && what !== 'after') { console.error('usage: node tools/history.mjs before|after --url <link> [--title …] [--notes]'); process.exit(2); }
const b = await browse(S.link);
try {
  const now = await b.pictures();
  if (what === 'before') {
    mkdirSync(dir, {recursive: true}); writeFileSync(file, JSON.stringify({at: Date.now(), rev: (await S.doc() || {}).rev || 0, pages: now}));
    console.log(`before: ${Object.keys(now).length} pages → ${file}`);
  } else {
    if (!existsSync(file)) throw new Error('run "before" first: ' + file + ' is missing');
    const was = JSON.parse(readFileSync(file, 'utf8')).pages, keys = [...Object.keys(now), ...Object.keys(was).filter(k => !now[k])];
    const changed = []; for (const k of keys) if (!was[k] || !now[k] || was[k].text !== now[k].text || (was[k].data !== now[k].data && await b.differ(was[k].data, now[k].data))) changed.push(k);
    const pages = [];
    for (const k of changed) {
      const x = was[k], y = now[k], same = x && y && x.data === y.data;
      pages.push({key: k, title: (y || x).title, before: x ? await S.upload(bytes(x.data)) : null, after: y ? (same ? null : await S.upload(bytes(y.data))) : null, ...(x && y && x.text === y.text ? {} : {beforeText: x ? x.text : '', afterText: y ? y.text : ''})});
      if (same) pages.at(-1).after = pages.at(-1).before;
    }
    const notes = process.argv.includes('--notes') ? (await readNotes(S)).pages.flatMap(p => p.items.map(s => `${p.title}：${s}`)) : [];
    if (!pages.length && !notes.length) console.log('no page looks different; nothing recorded');
    else { await S.addLog({by: notes.length || process.argv.includes('--notes') ? 'note' : 'edit', title: arg('--title') || '', rev: (await S.doc() || {}).rev || 0, notes, pages}); console.log(`history: ${pages.length} pages recorded (${pages.map(p => p.title).join(', ')})`); }
  }
  if (b.page.logs.length) console.warn('page errors:\n' + b.page.logs.join('\n'));
} finally { await b.close(); }
