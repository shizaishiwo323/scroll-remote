import {createDeck} from './engine.js';
import {scenes, i18n} from './scenes.js';
import {initRemote} from './remote.js';
import {loadDoc, initEdit} from './edit.js';
import {initOverview} from './overview.js';
import {initExport} from './export.js';

const deck = createDeck({scenes, i18n, doc: await loadDoc()});
initRemote(deck, {reload: rev => loadDoc(rev).then(d => d && deck.setDoc(d))});
if (!deck.CONTROL) { initEdit(deck); initOverview(deck); initExport(deck); }      // the control link only controls
window.deck = deck;   // for tools/shots.mjs and the console
