import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { validateAnchorLetters } from '../src/lib/letterSchema.ts';

const targetPath = resolve(process.cwd(), 'data/letters/anchors.json');
const raw = JSON.parse(readFileSync(targetPath, 'utf8'));
const errors = validateAnchorLetters(raw);

const minExpected = Number(process.argv[2] || 0);
if (minExpected > 0 && Array.isArray(raw) && raw.length < minExpected) {
  errors.push(`expected at least ${minExpected} anchors, found ${raw.length}`);
}

if (errors.length > 0) {
  console.error('ANCHOR_VALIDATION_FAILED:\n' + errors.join('\n'));
  process.exit(1);
}

const byVoice = {};
for (const item of raw) {
  byVoice[item.voice] = (byVoice[item.voice] || 0) + 1;
}
console.log('ANCHOR_VALIDATION_OK', { total: raw.length, byVoice });
