// Builds vendor/three/three.module.min.js: the vendored three.js r187 ES module build
// (three.module.js + three.core.js) bundled into ONE minified file.
// ~2.1 MB of JavaScript to parse becomes ~0.7 MB (and one request instead of two).
// Run after updating the vendored three.js files:  npm run build:three
import { build } from 'esbuild';

await build({
  entryPoints: ['vendor/three/three.module.js'],
  outfile: 'vendor/three/three.module.min.js',
  bundle: true,
  format: 'esm',
  minify: true,
  target: 'es2020',
  legalComments: 'inline',
  logLevel: 'info'
});
