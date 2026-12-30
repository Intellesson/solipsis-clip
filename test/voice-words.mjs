// The words of a chapter put where its voice says them (fitted-words.js).
import { fitted, scripted } from '../app/js/fitted-words.js';

let bad = 0; const ok = (n, v, got) => { if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : JSON.stringify(got)); };
const line = (text, start, end, more = {}) => ({ start, end, text, method: 'proportional', words: text.split(' ').map((word, i, a) => ({ word, start: start + ((end - start) * i) / a.length, end: start + ((end - start) * (i + 1)) / a.length })), ...more });
const starts = (l) => l.words.map((w) => Math.round(w.start * 100) / 100);

let [l] = fitted([line('“Tom! Wake up, now.”', 1, 4)], [['Tom', 1.1, 1.4], ['Wake', 2.5, 2.8], ['up,', 2.8, 3], ['now.', 3.4, 3.9]]);
ok('each word where it is heard', starts(l).join() === '1.1,2.5,2.8,3.4' && l.method === 'heard' && l.words[0].word === '“Tom!', l);
[l] = fitted([line('one hundred and twelve of them in all', 0, 3)], [['112', 0.2, 1.4], ['of', 1.5, 1.7], ['them', 1.7, 2.2], ['in', 2.2, 2.4], ['all', 2.4, 2.8]]);
ok('a number said in words shares what was heard', starts(l)[0] === 0.2 && starts(l)[4] === 1.5 && l.words[3].end <= 1.41 && l.words.every((w, i) => !i || w.start > l.words[i - 1].start), l.words);
[l] = fitted([line('The storey of Isla', 0, 2)], [['The', 0.1, 0.3], ['story', 0.4, 0.8], ['of', 0.9, 1], ['Eyela', 1.2, 1.8]]);
ok('a word heard a little wrong is still that word', starts(l)[1] === 0.4 && starts(l)[2] === 0.9 && starts(l)[3] >= 1 && starts(l)[3] <= 1.2, l.words);
const plain = line('Nothing like it at all', 0, 2);
ok('a line that was not understood stays as it came', fitted([plain], [['Bananas', 0.2, 1]])[0] === plain);
ok('a line with no take too', fitted([{ ...plain, silent: true }], [['Nothing', 0.2, 1]])[0].method === 'proportional');
const two = fitted([line('Yes yes', 0, 1), line('Yes', 2, 3)], [['Yes', 0.1, 0.3], ['yes', 0.5, 0.8], ['Yes', 2.2, 2.6]]);
ok('only what is said in the line counts', starts(two[0]).join() === '0.1,0.5' && starts(two[1])[0] === 2.2, two);
ok('no word leaves its line', two.every((q) => q.words.every((w) => w.start >= q.start && w.end <= q.end && w.end > w.start)));
const mat = scripted('The cat sat on the mat.', [['the', 4.5, 4.6], ["cat's", 4.6, 4.9], ['out', 4.9, 5.1], ['on', 5.1, 5.2], ['the', 5.2, 5.4], ['mat.', 5.4, 6]]);
ok('a script puts right what was misheard', mat?.map((w) => w[0]).join(' ') === 'The cat sat on the mat.' && mat[3][1] === 5.1 && mat[5][1] === 5.4, mat);
ok('a script of something else is refused', scripted('Nothing like it, whatever they say', [['the', 0, 1], ['cat', 1, 2]]) === null);
const many = Array.from({ length: 3000 }, (_v, i) => (i * 7919 % 9973 * 65537).toString(26).replace(/\d/g, (d) => 'aeioustnrl'[d]).slice(0, 2 + i % 7)), began = Date.now(), long = scripted(many.join(' '), many.filter((_w, i) => i % 9).map((w, i) => [w, i * 0.3, i * 0.3 + 0.25]));
ok('a long one too, soon enough', long?.length === 3000 && Date.now() - began < 3000, Date.now() - began);
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
