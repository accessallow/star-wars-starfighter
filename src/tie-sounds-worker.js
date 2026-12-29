// Computes the TIE sounds in the background while the menu is showing: about two seconds of work.
import { renderAll } from './tie-sounds.js';

self.onmessage = ({ data: { rate } }) => {
  for (const sound of renderAll(rate)) self.postMessage(sound, [sound.data.buffer]);
};
