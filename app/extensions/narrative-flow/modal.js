// The app's own dialogs, for the editor.
import { host } from './host.js';

export const dsAlert = (text, { title = '' } = {}) => host.tell(title, text);
export const dsConfirm = (text, { okLabel = 'OK' } = {}) => host.confirm(text, okLabel);
export const dsPrompt = (text, { title = '', okLabel = 'OK', value = '' } = {}) => host.prompt(title, okLabel, value);
