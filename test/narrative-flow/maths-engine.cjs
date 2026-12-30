#!/usr/bin/env node
/*
 * maths-engine.cjs - NarrativeFlow's frame maths (flow/engine.js,
 * the one painter behind both the preview and the encoded mp4).
 *
 *   node test/narrative-flow/maths-engine.cjs      exit 0 = green
 *
 * A word is never drawn before its enter animation is due, and the lead makes it
 * legible on the spoken beat; each reveal mode behaves as described; only one
 * word animates at a time and never ahead of the word before it; per-character
 * styles inherit the default; layout is computed from the whole card so words
 * do not reflow as they arrive, and auto-fit keeps text inside any box. The
 * canvas is a stub that measures every glyph at a fixed width per font size.
 */

'use strict';

const path = require('path');
const { pathToFileURL } = require('url');

let failures = 0;
let current = '';
function t(name) { current = name; }
function ok(cond, detail) {
  console.log(`  ${cond ? '✓' : '✗'} ${current}${detail ? ` - ${detail}` : ''}`);
  if (!cond) failures += 1;
}
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

// A 2D context that measures each glyph as 10 px at the base size.
function stubCtx() {
  return {
    font: '',
    save() {}, restore() {},
    // Width scales with the font size just set, so the auto-fit shrink can be
    // tested.
    measureText(s) {
      const m = /(\d+)px/.exec(this.font || '');
      const px = m ? Number(m[1]) : 20;
      return { width: String(s).length * px * 0.5 };
    },
  };
}

const word = (w, start, end) => ({ word: w, start, end, measured: true });

(async () => {
  const E = await import(pathToFileURL(
    path.join(__dirname, '..', '..', 'app', 'extensions', 'narrative-flow', 'flow', 'engine.js')).href);
  const { newFlow, styleFor, styleForLine, lineCards, wordState, layoutCard,
    styleScale, DEFAULT_STYLE } = E;
  const { ENTER_ANIMS: ENTER } = await import(pathToFileURL(
    path.join(__dirname, '..', '..', 'app', 'extensions', 'narrative-flow', 'flow', 'animspecs.js')).href);

  const flow = newFlow();
  const dims = { w: 1920, h: 1080 };
  const scale = styleScale(dims);

  console.log('A. style resolution');

  t('the default style is used when a speaker has no override');
  ok(styleFor(flow, 'nobody').colour === DEFAULT_STYLE.colour, DEFAULT_STYLE.colour);

  t('a character override wins');
  flow.characters.hero = { colour: '#ff0000' };
  ok(styleFor(flow, 'hero').colour === '#ff0000', '#ff0000');

  t('...and everything it does not set is inherited');
  ok(styleFor(flow, 'hero').size === styleFor(flow, 'nobody').size, 'size inherited');

  t('a box saved as null is one not set');
  ok(styleFor({ ...flow, characters: { hero: { box: null } } }, 'hero').box === flow.defaultStyle.box, 'inherited');

  t('a character can carry its own animation');
  flow.characters.villain = { enter: { type: 'wipe' } };
  ok(styleFor(flow, 'villain').enter.type === 'wipe'
    && styleFor(flow, 'hero').enter.type === DEFAULT_STYLE.enter.type,
  'per-character animation');

  t('animation defaults are filled in from the spec');
  const wipe = styleFor(flow, 'villain').enter;
  ok(wipe.duration != null && wipe.soft != null, `duration ${wipe.duration}, soft ${wipe.soft}`);

  t('a portrait canvas does not silently double the type size');
  ok(near(styleScale({ w: 1080, h: 1920 }), 1) && near(styleScale({ w: 1920, h: 1080 }), 1),
    'both scale 1');

  console.log('B. cards');

  const words = [word('One', 0, 0.4), word('two', 0.4, 0.8), word('three', 0.8, 1.2),
    word('four', 1.2, 1.6), word('five', 1.6, 2)];
  const line = { start: 0, end: 2.4, words, speaker: '' };

  t('a whole line is one card by default');
  ok(lineCards(line, { chunkWords: 0 }).length === 1, '1');

  t('chunking cuts the line into cards of at most N words');
  const cards = lineCards(line, { chunkWords: 2 });
  ok(cards.length === 3 && cards[0].words.length === 2 && cards[2].words.length === 1,
    `${cards.length} cards: ${cards.map((c) => c.words.length).join('/')}`);

  t('a card hands over when the next card\'s first word is spoken');
  ok(near(cards[0].end, 0.8), `${cards[0].end}`);

  t('the last card runs to the line end, so a trailing pause is not blank');
  ok(near(cards[2].end, 2.4), `${cards[2].end}`);

  console.log('C. layout is stable and does not reflow');

  const ctx = stubCtx();
  const style = { ...DEFAULT_STYLE, box: { x: 0, y: 0, w: 1, h: 1 }, align: 'left',
    valign: 'top', letterSpacing: 0, uppercase: false };
  const card = { words, start: 0, end: 2.4, line };
  const laid = layoutCard(ctx, card, style, dims, scale);

  t('every word of the card is placed, spoken or not');
  ok(laid.length === 5, `${laid.length}`);

  t('words are laid left to right');
  ok(laid[0].x < laid[1].x && laid[1].x < laid[2].x, 'increasing x');

  t('the layout is identical however few words have arrived');
  // Layout must not depend on t.
  const again = layoutCard(ctx, card, style, dims, scale);
  ok(laid.every((it, i) => near(it.x, again[i].x) && near(it.y, again[i].y)), 'stable');

  t('a long line wraps rather than running off the canvas');
  const many = Array.from({ length: 40 }, (_, i) => word(`word${i}`, i * 0.1, i * 0.1 + 0.1));
  const wrapped = layoutCard(ctx, { words: many, start: 0, end: 4, line }, style, dims, scale);
  ok(wrapped.every((it) => it.x + it.w <= dims.w + 1), 'inside the canvas');

  t('...onto more than one row');
  ok(new Set(wrapped.map((it) => it.y)).size > 1,
    `${new Set(wrapped.map((it) => it.y)).size} rows`);

  t('a box narrowed by hand still holds its text - never clipped');
  // Auto-fit must keep the block inside any width a resize drag lands on.
  const longLine = { words: [word('controvert', 0, 0.5), word('universally', 0.5, 1),
    word('misconception', 1, 1.5), word('accepted', 1.5, 2)], start: 0, end: 2.2 };
  let overflowed = [];
  for (const bw of [0.9, 0.5, 0.3, 0.2, 0.12, 0.08]) {
    const narrow = { ...style, box: { x: 0.05, y: 0.05, w: bw, h: 0.9 } };
    const out = layoutCard(ctx, longLine, narrow, dims, scale);
    const left = 0.05 * dims.w;
    const right = left + bw * dims.w;
    const rows = new Set(out.map((it) => it.y)).size;
    const lh = out.length ? out[0].h : 0;
    if (out.some((it) => it.x < left - 0.5 || it.x + it.w > right + 0.5)
      || rows * lh > 0.9 * dims.h + 0.5) overflowed.push(bw);
  }
  ok(overflowed.length === 0,
    overflowed.length ? `overflowed at widths ${overflowed.join(', ')}` : 'fits at every width');

  t('uppercase is applied to what is drawn, not to the source text');
  const up = layoutCard(ctx, card, { ...style, uppercase: true }, dims, scale);
  ok(up[0].text === 'ONE' && up[0].word === 'One', `${up[0].text} / ${up[0].word}`);

  console.log('D. a word arrives on its word, not after it');

  // The default pairing: lead equals duration, so the word has fully arrived on
  // the beat.
  const fadeStyle = { ...DEFAULT_STYLE, reveal: 'word',
    enter: { type: 'fade', duration: 0.3, lead: 0.3 }, exit: { type: 'none' } };
  const w2 = words[1];   // "two", spoken 0.4 - 0.8

  t('invisible well before its moment');
  ok(wordState(w2, card, fadeStyle, 0.1, scale).visible === false, 'hidden');

  t('still invisible just before the lead begins');
  ok(wordState(w2, card, fadeStyle, 0.09, scale).visible === false, 'hidden at 0.09');

  t('starts animating one lead ahead of the spoken word');
  const atLead = wordState(w2, card, fadeStyle, 0.12, scale);
  ok(atLead.visible && atLead.opacity > 0 && atLead.opacity < 0.35,
    `opacity ${atLead.opacity.toFixed(2)}`);

  t('is fully up by the moment the word is spoken');
  ok(near(wordState(w2, card, fadeStyle, 0.4, scale).opacity, 1, 0.02),
    `${wordState(w2, card, fadeStyle, 0.4, scale).opacity.toFixed(3)}`);

  t('every enter animation in the catalog lands on the beat by default');
  const late = ENTER.filter((a) => {
    if (!a.params.some((p) => p.name === 'duration')) return false;
    const cfg = {};
    for (const p of a.params) cfg[p.name] = p.default;
    return (cfg.lead || 0) + 1e-9 < cfg.duration;
  }).map((a) => a.key);
  ok(late.length === 0, late.length ? `late: ${late.join(', ')}` : 'all land on time');

  t('zero lead starts exactly on the word');
  const noLead = { ...fadeStyle, enter: { type: 'fade', duration: 0.3, lead: 0 } };
  ok(wordState(w2, card, noLead, 0.39, scale).visible === false
    && wordState(w2, card, noLead, 0.41, scale).visible === true, 'on the beat');

  console.log('E. the reveal modes: letter, word, sentence, none');

  const { REVEAL_MODES: MODES, revealKey } = await import(pathToFileURL(
    path.join(__dirname, '..', '..', 'app', 'extensions', 'narrative-flow', 'flow', 'animspecs.js')).href);
  const { enterPose, letterProgress } = E;
  const later = words[4];  // "five", spoken 1.6 - 2.0
  const mk = (reveal) => ({ ...DEFAULT_STYLE, reveal,
    enter: { type: 'fade', duration: 0.2, lead: 0.1 }, exit: { type: 'none' } });
  // A plain style isolates the built-in envelopes from any enter animation.
  const plain = (reveal) => ({ ...DEFAULT_STYLE, reveal,
    enter: { type: 'none' }, exit: { type: 'none' } });

  t('the catalog is exactly the four, in that order, and says which are per word');
  ok(MODES.map((m) => m.key).join() === 'letter,word,sentence,none'
    && MODES.filter((m) => m.perWord).map((m) => m.key).join() === 'letter,word'
    && MODES.find((m) => m.key === 'none').unit === null, MODES.map((m) => m.key).join());

  t('the old names map onto the new, and an unknown one falls back to word by word');
  ok(revealKey('build') === 'word' && revealKey('line') === 'sentence' && revealKey('typewriter') === 'letter'
    && revealKey('spotlight') === 'word' && revealKey(undefined) === 'word' && revealKey('none') === 'none', 'mapped');

  t('...and styleFor hands the painter the new key for a flow saved with an old one');
  ok(styleFor({ defaultStyle: { reveal: 'line' }, characters: {} }, 'x').reveal === 'sentence'
    && styleFor({ defaultStyle: {}, characters: { x: { reveal: 'build' } } }, 'x').reveal === 'word', 'migrated');

  t('the default reveal is word by word, and the default exit is blur out');
  ok(DEFAULT_STYLE.reveal === 'word' && DEFAULT_STYLE.exit.type === 'blur'
    && styleFor(newFlow(), 'x').exit.type === 'blur', `${DEFAULT_STYLE.reveal}, ${DEFAULT_STYLE.exit.type}`);

  t('there is no highlight walk any more');
  ok(!('hi' in wordState(w2, card, plain('sentence'), 0.6, scale)) && !MODES.some((m) => m.key === 'line'), 'gone');

  t('word: an earlier word is still up while a later one is spoken');
  ok(wordState(w2, card, mk('word'), 1.8, scale).visible === true, 'held');

  t('word: it holds to the end of the line, then goes');
  ok(wordState(w2, card, mk('word'), 2.39, scale).visible === true
    && wordState(w2, card, mk('word'), 2.5, scale).visible === false, 'to line end');

  t('sentence: every word is up from the card start, including unspoken ones');
  ok(wordState(later, card, mk('sentence'), 0.1, scale).visible === true
    && near(wordState(later, card, mk('sentence'), 0.1, scale).opacity, 1), 'all up');

  t('card modes: the card is the animated unit - every word enters together');
  const a = wordState(words[0], card, mk('sentence'), 0.05, scale);
  const b = wordState(later, card, mk('sentence'), 0.05, scale);
  ok(near(a.opacity, b.opacity) && a.opacity > 0.3 && a.opacity < 0.95,
    `${a.opacity.toFixed(2)} == ${b.opacity.toFixed(2)}`);

  t('card modes: with no animation set, the card still fades in - never a pop');
  const cIn = wordState(later, card, plain('sentence'), -0.09, scale);
  ok(cIn.visible && cIn.opacity > 0.2 && cIn.opacity < 0.8, `opacity ${cIn.opacity.toFixed(2)}`);

  t('card modes: ...and fades out past the card end');
  const cOut = wordState(later, card, plain('sentence'), 2.49, scale);
  ok(cOut.visible && cOut.opacity > 0.2 && cOut.opacity < 0.8, `opacity ${cOut.opacity.toFixed(2)}`);

  t('none: the block is simply there - an arrival animation set on the style is not played');
  const n1 = wordState(later, card, mk('none'), 0.05, scale);   // where the sentence would be mid-fade
  ok(n1.visible && near(n1.opacity, 1) && near(n1.dx, 0) && near(n1.dy, 0) && a.opacity < 0.95,
    `none ${n1.opacity.toFixed(2)} vs sentence ${a.opacity.toFixed(2)}`);

  t('none: ...but never a hard cut - the built-in edge fade still applies');
  const nEdge = wordState(later, card, mk('none'), -0.09, scale);
  ok(nEdge.visible && nEdge.opacity > 0.2 && nEdge.opacity < 0.8, `opacity ${nEdge.opacity.toFixed(2)}`);

  t('none: the line still leaves through its exit');
  const nx = wordState(later, card, { ...mk('none'), exit: { type: 'fade', duration: 0.3 } }, 2.55, scale);
  ok(nx.visible && nx.opacity > 0.3 && nx.opacity < 0.7, `opacity ${nx.opacity.toFixed(2)}`);

  t('letter, no arrival animation: a word types across its own spoken span, hard');
  const tw = plain('letter');
  const tw0 = wordState(w2, card, tw, 0.4, scale).letters;   // "two" starts 0.4
  const twMid = wordState(w2, card, tw, 0.6, scale).letters;
  const twEnd = wordState(w2, card, tw, 0.8, scale).letters;
  ok(near(tw0, 0, 0.02) && near(twMid, 0.5, 0.02) && near(twEnd, 1, 0.02)
    && wordState(w2, card, tw, 0.6, scale).hardLetters === true,
  `${tw0.toFixed(2)} -> ${twMid.toFixed(2)} -> ${twEnd.toFixed(2)}, hard`);

  t('letter: a longer word takes proportionally longer to type');
  const slow = word('five', 1.6, 2);
  ok(near(wordState(slow, card, tw, 1.8, scale).letters, 0.5, 0.02),
    `${wordState(slow, card, tw, 1.8, scale).letters.toFixed(2)}`);

  t('letter: a word not yet reached is not on screen at all');
  const ahead = wordState(words[4], card, tw, 0.5, scale);
  ok(ahead.visible === false || ahead.letters <= 0.001, `visible ${ahead.visible}, letters ${ahead.letters}`);

  t('letter: an earlier word stays fully typed, like a real teleprinter');
  ok(near(wordState(w2, card, tw, 2.0, scale).letters, 1), 'stays');

  t('letter + an arrival animation: each letter is posed on its own, in order');
  // "two" spans 0.4-0.8 s; a 0.3 s fade is cut to half the window (0.2 s), so
  // the three letters land at 0.4, 0.5 and 0.6 and each takes 0.2.
  const lf = { ...DEFAULT_STYLE, reveal: 'letter', enter: { type: 'fade', duration: 0.3 }, exit: { type: 'none' } };
  const ls = wordState(w2, card, lf, 0.6, scale);
  ok(ls.letterAnim && !ls.hardLetters && near(ls.letterAnim.d, 0.2)
    && near(letterProgress(ls.letterAnim, 0, 3, 0.6), 1)
    && near(letterProgress(ls.letterAnim, 1, 3, 0.6), 0.5)
    && near(letterProgress(ls.letterAnim, 2, 3, 0.6), 0),
  ls.letterAnim ? [0, 1, 2].map((i) => letterProgress(ls.letterAnim, i, 3, 0.6).toFixed(2)).join(' ') : 'no letterAnim');

  t('letter: the last letter has fully arrived by the end of the word\'s window');
  ok(near(letterProgress(ls.letterAnim, 2, 3, 0.8), 1) && letterProgress(ls.letterAnim, 2, 3, 0.79) < 1, 'done at 0.8');

  t('letter: the word itself carries no pose - the letters do, or they would move twice');
  ok(near(ls.opacity, 1) && near(ls.dx, 0) && near(ls.dy, 0) && near(ls.scale, 1), 'still');

  t('letter: the arrival is the same one a word gets - fall in poses a letter above and drops it');
  const lfall = { ...lf, enter: { type: 'fall', duration: 0.3, distance: 90, bounce: false, fade: true } };
  const la = wordState(w2, card, lfall, 0.5, scale).letterAnim;
  ok(la && enterPose(la.cfg, 0.2, scale).dy < -30 && near(enterPose(la.cfg, 1, scale).dy, 0, 0.5)
    && near(enterPose(la.cfg, 1, scale).opacity, 1), `dy ${enterPose(la.cfg, 0.2, scale).dy.toFixed(1)}`);

  t('letter: a word with more room than the animation needs keeps the animation\'s own length');
  const roomy = word('extraordinarily', 0.4, 1.6);
  const roomyCard = { words: [roomy], start: 0.4, end: 2.6, line: null };
  ok(near(wordState(roomy, roomyCard, lf, 0.5, scale).letterAnim.d, 0.3), '0.3 s');

  t('a flow saved with the old enter typewriter keeps its intent');
  const legacy = styleFor({ defaultStyle: { enter: { type: 'typewriter' } }, characters: {} }, 'x');
  ok(legacy.reveal === 'letter' && legacy.enter.type === 'none', `reveal ${legacy.reveal}, enter ${legacy.enter.type}`);

  t('...and one saved with the old "letters" arrival becomes the letter reveal with a fade');
  const soft = styleFor({ defaultStyle: { enter: { type: 'letters', lead: 0.1 } }, characters: {} }, 'x');
  ok(soft.reveal === 'letter' && soft.enter.type === 'fade' && soft.enter.duration > 0,
    `reveal ${soft.reveal}, enter ${soft.enter.type}`);

  console.log('E2. one word animates at A time - every mode, every animation');

  // Sweep a fast line at 10 ms for every per-word reveal mode crossed with every
  // enter animation: no instant may have two words mid-flight (partly
  // transparent, offset, scaled, blurred, part-wiped or part-typed).
  const midFlight = (st) => st.visible && (
    (st.opacity > 0.02 && st.opacity < 0.98)
    || Math.abs(st.dx) > 0.5 || Math.abs(st.dy) > 0.5
    || Math.abs(st.scale - 1) > 0.01 || st.blur > 0.5
    || (st.wipe > 0.02 && st.wipe < 0.98)
    || (st.letters > 0.02 && st.letters < 0.98));

  // Words 0.18 s apart, tighter than most animation durations.
  const fastWords = ['One', 'must', 'follow', 'me', 'more'].map((w, i) =>
    word(w, i * 0.18, i * 0.18 + 0.18));
  const fastLine = { start: 0, end: 1.2, words: fastWords, speaker: '' };
  const fastCard = { words: fastWords, start: 0, end: 1.2, line: fastLine };

  const offenders = [];
  // Whole-card modes move every word together by design and are excluded.
  const perWordModes = MODES.filter((m) => m.perWord).map((m) => m.key);
  for (const mode of perWordModes) {
    for (const a of ENTER) {
      const st0 = { ...DEFAULT_STYLE, reveal: mode, exit: { type: 'none' },
        enter: { type: a.key, duration: 0.5, lead: 0.5, span: 1 } };
      let worst = 0;
      for (let tt = -0.6; tt <= 1.6; tt += 0.01) {
        const n = fastWords.filter((w) => midFlight(wordState(w, fastCard, st0, tt, scale))).length;
        if (n > worst) worst = n;
      }
      if (worst > 1) offenders.push(`${mode}/${a.key}:${worst}`);
    }
  }

  t('no instant of a fast line ever has two words mid-animation');
  ok(offenders.length === 0,
    offenders.length ? offenders.join(', ') : `${perWordModes.length} modes x ${ENTER.length} animations clean`);

  // A later word may never be further along than an earlier one, even when hand
  // nudges reorder the words in time.
  t('a word never arrives before the word in front of it, however it was nudged');
  // Word 3 dragged back past word 2, and words 5 and 6 on the same moment.
  const jumbled = [
    word('You', 0.0, 0.3), word('will', 0.35, 0.6), word('soon', 0.65, 0.9),
    word('need', 0.4, 0.6), word('from', 1.4, 1.8), word('you.', 1.0, 1.3),
    word('now', 1.9, 2.0), word('then', 1.9, 2.1),
  ];
  const jLine = { start: 0, end: 2.4, words: jumbled, speaker: '' };
  const jCards = lineCards(jLine, { ...DEFAULT_STYLE, chunkWords: 0 });
  const jWords = jCards[0].words;

  ok(jWords.every((w, i) => i === 0 || w.start > jWords[i - 1].start)
    && jWords.map((w) => w.word).join(' ') === jumbled.map((w) => w.word).join(' '),
  jWords.map((w) => `${w.word}@${w.start.toFixed(2)}`).join(' '));

  t('...so no later word is ever further revealed than an earlier one');
  // How far along each word is must never climb from left to right.
  const howFar = (st) => {
    if (!st.visible) return 0;
    if (st.letters < 1) return st.letters;
    if (st.wipe < 1) return st.wipe;
    return st.opacity >= 0.99 ? 1 : st.opacity;
  };
  const outOfOrder = [];
  for (const mode of perWordModes) {
    const st0 = { ...DEFAULT_STYLE, reveal: mode, chunkWords: 0,
      enter: { type: 'fade', duration: 0.4, lead: 0.3 }, exit: { type: 'none' } };
    for (const card of lineCards(jLine, st0)) {
      for (let tt = -0.4; tt <= 2.6; tt += 0.01) {
        const prog = card.words.map((w) => howFar(wordState(w, card, st0, tt, scale)));
        for (let i = 1; i < prog.length; i += 1) {
          if (prog[i] > prog[i - 1] + 0.01) {
            outOfOrder.push(`${mode}@${tt.toFixed(2)}:${card.words[i].word}`);
          }
        }
      }
    }
  }
  ok(outOfOrder.length === 0, outOfOrder.slice(0, 4).join(' ') || `${perWordModes.length} modes read left to right`);

  t('...and chunked cards inherit it, since they are cut from the same words');
  const chunked = lineCards(jLine, { ...DEFAULT_STYLE, chunkWords: 3 });
  const flat = chunked.flatMap((c) => c.words);
  ok(chunked.length === 3 && flat.every((w, i) => i === 0 || w.start > flat[i - 1].start),
    flat.map((w) => w.start.toFixed(2)).join(' '));

  t('...while a line already in order is passed through untouched');
  // Only an out-of-turn word is held back; an ordered line keeps its timings.
  const tidy = lineCards(fastLine, { ...DEFAULT_STYLE, chunkWords: 0 })[0].words;
  ok(tidy === fastWords, 'same array, same numbers');

  t('...and the clamp compresses rather than skips - words still animate');
  // The animation must still happen on that fast line.
  const tw2 = { ...DEFAULT_STYLE, reveal: 'letter', enter: { type: 'none' }, exit: { type: 'none' } };
  let everMid = false;
  for (let tt = 0; tt <= 1.2; tt += 0.01) {
    if (fastWords.some((w) => midFlight(wordState(w, fastCard, tw2, tt, scale)))) { everMid = true; break; }
  }
  ok(everMid, 'still typing');

  console.log('F. the animations do what their names say');

  const anim = (enter, t2, w = w2) => wordState(w, card,
    { ...DEFAULT_STYLE, reveal: 'word', exit: { type: 'none' }, enter }, t2, scale);

  t('fall starts above and settles at zero');
  const f0 = anim({ type: 'fall', duration: 0.4, lead: 0.2, distance: 90, bounce: false, fade: true }, 0.21);
  const f1 = anim({ type: 'fall', duration: 0.4, lead: 0.2, distance: 90, bounce: false, fade: true }, 0.65);
  ok(f0.dy < -50 && near(f1.dy, 0, 0.5), `dy ${f0.dy.toFixed(1)} -> ${f1.dy.toFixed(1)}`);

  t('rise starts below');
  ok(anim({ type: 'rise', duration: 0.4, lead: 0.2, distance: 70 }, 0.21).dy > 40, 'below');

  t('wipe reveals a growing fraction and nothing else moves');
  const wp = anim({ type: 'wipe', duration: 0.4, lead: 0.2, soft: 0 }, 0.4);
  ok(wp.wipe > 0 && wp.wipe < 1 && near(wp.dx, 0) && near(wp.dy, 0),
    `wipe ${wp.wipe.toFixed(2)}`);

  t('wipe finishes fully revealed');
  ok(near(anim({ type: 'wipe', duration: 0.4, lead: 0.2, soft: 0 }, 0.9).wipe, 1), '1');

  t('light fade blooms hot then settles');
  const l0 = anim({ type: 'lightfade', duration: 0.45, lead: 0.2, glow: 26 }, 0.21);
  const l1 = anim({ type: 'lightfade', duration: 0.45, lead: 0.2, glow: 26 }, 0.7);
  ok(l0.hot > 0.8 && l0.glow > 10 && near(l1.hot, 0, 0.05) && l1.glow < 1,
    `hot ${l0.hot.toFixed(2)} -> ${l1.hot.toFixed(2)}`);

  t('pop overshoots then settles to 1');
  const p0 = anim({ type: 'pop', duration: 0.3, lead: 0.1, overshoot: 1.2 }, 0.45);
  const p1 = anim({ type: 'pop', duration: 0.3, lead: 0.1, overshoot: 1.2 }, 0.75);
  ok(p0.scale > 1.05 && near(p1.scale, 1, 0.02), `${p0.scale.toFixed(2)} -> ${p1.scale.toFixed(2)}`);

  t('blur starts blurred and clears');
  const b0 = anim({ type: 'blur', duration: 0.3, lead: 0.1, amount: 14 }, 0.31);
  const b1 = anim({ type: 'blur', duration: 0.3, lead: 0.1, amount: 14 }, 0.75);
  ok(b0.blur > 8 && b1.blur < 0.5, `${b0.blur.toFixed(1)} -> ${b1.blur.toFixed(1)}`);

  t('"none" puts the word up plainly, with nothing moving');
  const n0 = anim({ type: 'none' }, 0.5);
  ok(n0.visible && near(n0.opacity, 1) && near(n0.dx, 0) && near(n0.dy, 0)
    && near(n0.scale, 1) && near(n0.wipe, 1), 'plain');

  console.log('G. exits');

  const exitStyle = (exit) => ({ ...DEFAULT_STYLE, reveal: 'build',
    enter: { type: 'none' }, exit });

  t('an exit plays after the line ends, not after the word');
  const ex = exitStyle({ type: 'fade', duration: 0.3 });
  ok(near(wordState(w2, card, ex, 1.5, scale).opacity, 1), 'still solid mid-line');

  t('...and fades once it does');
  const fading = wordState(w2, card, ex, 2.55, scale);
  ok(fading.visible && fading.opacity > 0.1 && fading.opacity < 0.9,
    `opacity ${fading.opacity.toFixed(2)}`);

  t('and is gone when the exit finishes');
  ok(wordState(w2, card, ex, 2.8, scale).visible === false, 'gone');

  t('"hold" keeps it to the line end and no longer');
  const hold = exitStyle({ type: 'none' });
  ok(wordState(w2, card, hold, 2.39, scale).visible === true
    && wordState(w2, card, hold, 2.41, scale).visible === false, 'exact');

  console.log('H. exit delays');

  t('every word exit animation offers a delay');
  const { EXIT_ANIMS: EXITS } = await import(pathToFileURL(
    path.join(__dirname, '..', '..', 'app', 'extensions', 'narrative-flow', 'flow', 'animspecs.js')).href);
  const missing = EXITS.filter((a) => a.key !== 'none'
    && !a.params.some((prm) => prm.name === 'delay')).map((a) => a.key);
  ok(missing.length === 0, missing.join(',') || 'all of them');

  t('a delayed exit holds the line up past its end, then leaves');
  const heldStyle = { ...DEFAULT_STYLE, reveal: 'build', enter: { type: 'none' },
    exit: { type: 'fade', duration: 0.4, delay: 1 } };
  const atEnd = wordState(w2, card, heldStyle, card.end + 0.5, scale);
  const leaving = wordState(w2, card, heldStyle, card.end + 1.2, scale);
  const left = wordState(w2, card, heldStyle, card.end + 1.5, scale);
  ok(near(atEnd.opacity, 1, 0.001) && leaving.opacity > 0 && leaving.opacity < 1
    && !left.visible,
  `${atEnd.opacity.toFixed(2)} / ${leaving.opacity.toFixed(2)} / visible ${left.visible}`);

  t('with no delay it still leaves at the line end, exactly as before');
  const nowStyle = { ...DEFAULT_STYLE, reveal: 'build', enter: { type: 'none' },
    exit: { type: 'fade', duration: 0.4 } };
  ok(wordState(w2, card, nowStyle, card.end + 0.2, scale).opacity < 0.6,
    `${wordState(w2, card, nowStyle, card.end + 0.2, scale).opacity.toFixed(2)}`);

  t('a negative lead delays an enter rather than being clamped away');
  // Lead and delay are one axis, so lead may go below zero.
  const leadSpec = ENTER.find((a) => a.key === 'fade').params.find((prm) => prm.name === 'lead');
  ok(leadSpec.min < 0, `min ${leadSpec.min}`);


  console.log('I. the box fits in both directions');

  // A shorter box must also fit: the type shrinks until the block fits both ways.
  const manyWordsFit = ['said', 'Filby,', 'an', 'argumentative', 'person', 'with',
    'red', 'hair,', 'leaning', 'towards', 'the', 'fire', 'once', 'again']
    .map((w, i) => word(w, i * 0.3, i * 0.3 + 0.3));
  const longCardFit = { start: 0, end: 4.2, words: manyWordsFit };
  const boxedFit = (h) => ({ ...DEFAULT_STYLE, box: { x: 0.08, y: 0.05, w: 0.5, h } });
  const blockOfFit = (items) => ({
    top: Math.min(...items.map((it) => it.y - it.h / 2)),
    bottom: Math.max(...items.map((it) => it.y + it.h / 2)),
    right: Math.max(...items.map((it) => it.x + it.w)),
    rows: new Set(items.map((it) => Math.round(it.y))).size,
    fs: items[0].fs,
  });

  t('however short the box, the block still fits inside it');
  // 0.06 is the editor's drag floor, so this covers the whole reachable range.
  let overflowedFit = '';
  for (const h of [0.8, 0.5, 0.3, 0.18, 0.1, 0.06]) {
    const bl = blockOfFit(layoutCard(stubCtx(), longCardFit, boxedFit(h), dims, scale));
    const by = 0.05 * dims.h;
    if (bl.top < by - 1 || bl.bottom > by + h * dims.h + 1) {
      overflowedFit = `h=${h}: ${bl.top.toFixed(0)}..${bl.bottom.toFixed(0)} in ${by.toFixed(0)}..${(by + h * dims.h).toFixed(0)}`;
      break;
    }
  }
  ok(!overflowedFit, overflowedFit || 'every height fits');

  t('...and inside it horizontally at the same time');
  let spilledFit = '';
  for (const h of [0.8, 0.3, 0.06]) {
    const bl = blockOfFit(layoutCard(stubCtx(), longCardFit, boxedFit(h), dims, scale));
    if (bl.right > (0.08 + 0.5) * dims.w + 1) spilledFit = `h=${h}: right ${bl.right.toFixed(0)}`;
  }
  ok(!spilledFit, spilledFit || 'no width spill either');

  t('a squash in one direction is paid for in the other: smaller type, fewer rows');
  const roomyFit = blockOfFit(layoutCard(stubCtx(), longCardFit, boxedFit(0.8), dims, scale));
  const squatFit = blockOfFit(layoutCard(stubCtx(), longCardFit, boxedFit(0.1), dims, scale));
  ok(squatFit.fs < roomyFit.fs && squatFit.rows <= roomyFit.rows,
    `${roomyFit.rows} rows at ${roomyFit.fs.toFixed(2)} -> ${squatFit.rows} at ${squatFit.fs.toFixed(2)}`);

  t('a box with room to spare is still drawn exactly as authored');
  // The fit only shrinks; a style that fits is not resized.
  const shortCardFit = { start: 0, end: 1, words: [word('Hello', 0, 0.5), word('there', 0.5, 1)] };
  ok(near(blockOfFit(layoutCard(stubCtx(), shortCardFit, boxedFit(0.8), dims, scale)).fs, scale),
    `${blockOfFit(layoutCard(stubCtx(), shortCardFit, boxedFit(0.8), dims, scale)).fs}`);


  console.log('J. a line that keeps its own position');

  t('a line with no override is laid out in the box its style gives it');
  const flowLB = newFlow();
  flowLB.defaultStyle.box = { x: 0.1, y: 0.1, w: 0.8, h: 0.8 };
  const plainLine = { lineIndex: 3, speaker: '', start: 0, end: 1, words: [] };
  ok(styleForLine(flowLB, plainLine).box.y === 0.1, `${styleForLine(flowLB, plainLine).box.y}`);

  t('and one that has an override is laid out in that, instead');
  // A per-line caption box overrides the style's box for that line only.
  flowLB.lineBoxes = { 3: { x: 0.1, y: 0.6, w: 0.8, h: 0.3 } };
  ok(styleForLine(flowLB, plainLine).box.y === 0.6, `${styleForLine(flowLB, plainLine).box.y}`);

  t('...and nothing else moves with it');
  // The next sentence by the same speaker stays where the style puts it.
  const sibling = { lineIndex: 4, speaker: '', start: 1, end: 2, words: [] };
  ok(styleForLine(flowLB, sibling).box.y === 0.1, `${styleForLine(flowLB, sibling).box.y}`);

  t('an override keeps everything else about the style');
  flowLB.defaultStyle.colour = '#00ff00';
  ok(styleForLine(flowLB, plainLine).colour === '#00ff00', 'only the box is overridden');

  t('a flow with no lineBoxes at all is fine');
  const bare2 = newFlow();
  delete bare2.lineBoxes;
  ok(styleForLine(bare2, plainLine).box != null, 'no crash, style box used');

  t('a gradient at 0 degrees runs left to right, and one with no angle at 135');
  const lines = [];
  const ctx2 = { save() {}, restore() {}, fillRect() {}, createLinearGradient: (...p) => { lines.push(p); return { addColorStop() {} }; } };
  E.drawBackground(ctx2, { background: { kind: 'gradient', gradient: { angle: 0 } } }, dims, 0, {});
  E.drawBackground(ctx2, { background: { kind: 'gradient', gradient: {} } }, dims, 0, {});
  ok(near(lines[0][1], 540) && near(lines[0][3], 540) && lines[0][0] < lines[0][2] && lines[1][0] > lines[1][2] && lines[1][1] < lines[1][3], JSON.stringify(lines));

  console.log(failures ? `\n${failures} FAILURE(S)` : '\nall tests passed');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
