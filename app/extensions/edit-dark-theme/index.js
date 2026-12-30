// The Cutting Room theme: neutral and dark, so nothing round the picture tints it.

import { addTheme } from '/ext/themes/index.js';

export function activate(api) {
  addTheme(api, {
    id: 'cutting-room', name: 'Cutting Room',
    colors: { background: '#1c1c1c', text: '#cfcfcf', accent: '#ed3533', canvas: '#101010', panels: '#202020', buttons: '#2c2c2c', borders: '#0c0c0c', selected: '#4a2322' },
    css: 'theme.css',
    corners: 1, shadows: 0.6,
  });
}
