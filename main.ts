// Fastest Log Secret Redactor: mask API keys, emails and card numbers, in
// that order, leaving every other byte untouched.
//
// The three patterns name only ASCII characters and the input is valid
// UTF-8, so the text is handled as latin1: one char per byte, and writing
// it back as latin1 reproduces the untouched bytes exactly, multi-byte
// characters included.
//
// Keys and cards are single regex replaces. Emails are not: the email
// pattern's local part makes the regex engine retry at almost every
// position of a long token, which dominates the run time on log text.
// Instead the scan anchors on '@' (found with indexOf), expands the local
// part leftwards and the domain rightwards, and picks the rightmost dot
// that can end the domain -- exactly the match the greedy pattern with
// backtracking would take, in linear time.

import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

const LOCAL = new Uint8Array(256);
const DOMAIN = new Uint8Array(256);
const LETTER = new Uint8Array(256);
for (let c = 0; c < 256; c++) {
  const alnum = (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
  if (alnum || c === 46 || c === 95 || c === 37 || c === 43 || c === 45) LOCAL[c] = 1;
  if (alnum || c === 46 || c === 45) DOMAIN[c] = 1;
  if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122)) LETTER[c] = 1;
}

function maskEmails(s) {
  let parts = null;
  let last = 0;
  let pos = 0;
  const n = s.length;
  for (;;) {
    const at = s.indexOf('@', pos);
    if (at < 0) break;
    let ls = at;
    while (ls > last && LOCAL[s.charCodeAt(ls - 1)]) ls--;
    if (ls === at) {
      pos = at + 1;
      continue;
    }
    let de = at + 1;
    let lastDot = -1;
    while (de < n && DOMAIN[s.charCodeAt(de)]) {
      if (s.charCodeAt(de) === 46) lastDot = de;
      de++;
    }
    // Rightmost dot with at least one domain char before it and at least
    // two letters after it: the domain the greedy pattern backtracks to.
    let dot = -1;
    for (let i = lastDot; i > at + 1; i--) {
      if (
        s.charCodeAt(i) === 46 &&
        i + 2 < de &&
        LETTER[s.charCodeAt(i + 1)] &&
        LETTER[s.charCodeAt(i + 2)]
      ) {
        dot = i;
        break;
      }
    }
    if (dot < 0) {
      pos = at + 1;
      continue;
    }
    let end = dot + 1;
    while (end < de && LETTER[s.charCodeAt(end)]) end++;
    if (parts === null) parts = [];
    parts.push(s.slice(last, ls), '[EMAIL]');
    last = end;
    pos = end;
  }
  if (parts === null) return s;
  parts.push(s.slice(last));
  return parts.join('');
}

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = readdirSync(inDir).find((f) => f.endsWith('.in'));

let s = readFileSync(inDir + '/' + name, 'latin1');
s = s.replace(/(?:sk|pk|mfk)_[A-Za-z0-9_-]{12,}/g, '[KEY]');
s = maskEmails(s);
s = s.replace(/\b\d{4}[- ]?\d{4}[- ]?\d{4}[- ]?\d{4}\b/g, '[CARD]');
writeFileSync(outDir + '/' + name.slice(0, -2) + 'out', s, 'latin1');
