// Ctrl+A is the work's, never the words on the page. Left alone, Chromium highlights the
// Agent Backdoor's chat with it wherever the focus is, and the menu never hears it. A field has
// its own, and so has the chat while some of it is highlighted. The same file in Clip and Text.
const OWN = 'input:not([type="range"], [type="checkbox"], [type="radio"], [type="color"], [type="button"]), textarea, [contenteditable]';
const CHAT = '#claude-log, #claude-connect, #notice';

export function bindSelectAll(run, own = OWN) {
  window.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'a' || e.defaultPrevented) return;
    if (e.composedPath()[0].closest?.(own) || document.activeElement?.matches?.(own)) return;
    e.preventDefault();
    const s = getSelection(), at = s.isCollapsed ? null : s.anchorNode, chat = (at?.nodeType === 1 ? at : at?.parentElement)?.closest(CHAT);
    if (chat) s.selectAllChildren(chat);
    else if (!document.querySelector('dialog[open]')) run();
  });
}
