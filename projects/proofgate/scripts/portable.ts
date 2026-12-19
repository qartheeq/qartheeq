import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { buildSamples } from '../src/center/samples.ts';
import { run } from '../src/center/run.ts';
import { cases, choices } from '../src/center/types.ts';

const samples = buildSamples();
const runs = Object.fromEntries(
  cases.map((s) => [s, Object.fromEntries(choices.map((c) => [c, run(samples, s, c)]))]),
);
const output = await build({
  stdin: {
    contents: `import {createRoot} from 'react-dom/client';
    import {Center} from './web/Center.tsx';
    const recording=${JSON.stringify(runs)};
    createRoot(document.getElementById('root')).render(<Center initial={recording.unsafe.pending} recording={recording}/>);`,
    resolveDir: process.cwd(),
    loader: 'tsx',
  },
  jsx: 'automatic',
  bundle: true,
  write: false,
  minify: true,
  platform: 'browser',
  legalComments: 'inline',
  define: { 'process.env.NODE_ENV': '"production"' },
});
const css = readFileSync('web/style.css', 'utf8');
const js = output.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const notices = ['react', 'react-dom', 'scheduler', 'lucide-react']
  .map((pkg) => readFileSync('node_modules/' + pkg + '/LICENSE', 'utf8'))
  .join('\n');
mkdirSync('dist', { recursive: true });
writeFileSync(
  'dist/ProofGate.html',
  `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>ProofGate · Offline demo</title><style>${css}</style></head>
<body><div id="root"></div><noscript>Open this file in a browser with JavaScript enabled.</noscript>
<script>${js}</script><!--\n${notices.replaceAll('--', '- -')}\n--></body></html>`,
);
