// The pictures in the editor.

import { loadArt, loadMatte, loadPicture } from '../../art.js';
import { host } from '../../host.js';
import { state } from './state.js';

// Decoded pictures by file name: the map the engine draws from.
export const assets = {};
export const loadAsset = (file) => loadPicture(assets, state.flow, file, host.urlOf(file));
export const loadBackgroundImage = () => loadAsset(state.flow.background && state.flow.background.file);
export const ensureMatte = (cfg) => loadMatte(assets, state.flow, cfg, host.urlOf);
export const loadAllAssets = () => loadArt(assets, state.flow, host.urlOf);
