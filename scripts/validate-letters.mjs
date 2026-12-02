import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  GRAMMAR_VOICES,
  validateAnchorLetters,
  validateGrammarFragments,
} from '../src/lib/letterSchema.ts';

const mode = process.argv[2] === '--fragments' ? 'fragments' : 'anchors';

if (mode === 'anchors') {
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
} else {
  const fragPath = resolve(process.cwd(), 'data/letters/fragments.json');
  if (!existsSync(fragPath)) {
    console.error('Missing data/letters/fragments.json');
    process.exit(1);
  }
  const data = JSON.parse(readFileSync(fragPath, 'utf8'));
  const errors = validateGrammarFragments(data);
  if (errors.length > 0) {
    console.error('FRAGMENTS_VALIDATION_FAILED:\n' + errors.join('\n'));
    process.exit(1);
  }

  const summary = {};
  for (const v of GRAMMAR_VOICES) {
    const d = data.voices[v];
    summary[v] = {
      openings: d.openings.length,
      bodies: d.bodies.length,
      closings: d.closings.length,
      surprises: d.surprises?.length ?? 0,
      combos: d.openings.length * d.bodies.length * d.closings.length,
    };
  }
  console.log('FRAGMENTS_VALIDATION_OK', summary);

  if (process.argv.includes('--sample')) {
    const fillSlots = (text, seed) =>
      text
        .replaceAll('{object}', data.slots.object[seed % data.slots.object.length])
        .replaceAll('{place}', data.slots.place[(seed * 3 + 1) % data.slots.place.length])
        .replaceAll('{figure}', data.slots.figure[(seed * 5 + 2) % data.slots.figure.length]);

    const samples = [];
    for (let i = 0; i < 20; i++) {
      const voice = GRAMMAR_VOICES[i % GRAMMAR_VOICES.length];
      const deck = data.voices[voice];
      const o = deck.openings[(i * 7 + 3) % deck.openings.length];
      const b = deck.bodies[(i * 11 + 5) % deck.bodies.length];
      const c = deck.closings[(i * 13 + 2) % deck.closings.length];
      const text = fillSlots(`${o.text} ${b.text} ${c.text}`, i + 1);
      samples.push(`${i + 1}. [${voice}] ${text}`);
    }
    console.log('SAMPLES_START\n' + samples.join('\n') + '\nSAMPLES_END');
  }
}
