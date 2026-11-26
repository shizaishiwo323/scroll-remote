import {createDeck} from './engine.js';
import {scenes, i18n} from './scenes.js';
import {initRemote} from './remote.js';

const deck = createDeck({scenes, i18n});
initRemote(deck);
