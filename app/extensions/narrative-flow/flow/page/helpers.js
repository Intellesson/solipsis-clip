// Small helpers, and the overlay for messages.

import { els } from './state.js';

// ── small helpers ───────────────────────────────────────────────────────────

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g,
  (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function fmtTime(sec) {
  const t = Math.max(0, sec || 0);
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}
// Accepts "1:23.4", "83.4" or "83" - people type all three.
export function parseTime(str) {
  const t = String(str || '').trim();
  if (!t) return null;
  const m = /^(\d+):(\d+(?:\.\d+)?)$/.exec(t);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function overlay(title, note, buttons) {
  els.overlay.classList.add('on');
  els.overlayTitle.textContent = title;
  els.overlayNote.textContent = note || '';
  els.overlayBtns.innerHTML = '';
  for (const b of buttons || []) {
    const el = document.createElement('button');
    el.className = `bar-btn${b.primary ? ' primary' : ''}`;
    el.textContent = b.label;
    el.addEventListener('click', b.onClick);
    els.overlayBtns.appendChild(el);
  }
}
export function overlayProgress(frac) {
  els.barFill.style.width = `${clamp(frac * 100, 0, 100).toFixed(1)}%`;
}
export function overlayOff() { els.overlay.classList.remove('on'); }
