// A stretch of the timeline highlighted by dragging along the top half of the ruler: the
// window's, never the project's. What can be done with it is in the right-click menu anywhere
// inside it (a layer's spanMenu). The work area is something else: playing and exports keep to that.

let span = null;   // [from, to]
export const highlighted = () => span;
export function highlight(a = null, b = null) { span = a === null || a === b ? null : [Math.min(a, b), Math.max(a, b)]; }
export function drawHighlight(ctx, { xOf, W, H, css }) {
  if (!span) return;
  const a = Math.round(Math.max(-2, xOf(span[0]))), b = Math.round(Math.min(W + 2, xOf(span[1])));
  if (b < 0 || a > W) return;
  ctx.fillStyle = css.text; ctx.globalAlpha = 0.18; ctx.fillRect(a, 0, b - a, H);
  ctx.globalAlpha = 0.8; ctx.fillRect(a, 0, 1, H); ctx.fillRect(b - 1, 0, 1, H); ctx.globalAlpha = 1;
}
