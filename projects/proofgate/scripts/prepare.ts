import { mkdirSync, writeFileSync } from 'node:fs';
import { buildSamples } from '../src/center/samples.ts';
mkdirSync('generated', { recursive: true });
writeFileSync('generated/samples.json', JSON.stringify(buildSamples()));
