// Builds the vendored CARTEL WAR game bundle for Cartel Play.
//
// three.js + its addons are bundled directly into bundle.js so the game no
// longer depends on browser import-map support (older smart-TV browsers do not
// support import maps). Rapier stays a separate async ESM module resolved at
// runtime from the game's ./vendor folder.
import esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const deployedGame = path.join(root, 'storage', 'games', 'a3f8d1c4-6b2e-4f7a-9c10-2d84e5b6f901', '1');
const vendor = path.join(deployedGame, 'vendor');
const outFile = path.join(root, 'games', 'cartel-war', 'dist', 'bundle.js');

if (!fs.existsSync(path.join(vendor, 'three', 'build', 'three.module.js'))) {
  console.error('Vendored three.js not found at', vendor);
  process.exit(1);
}

const vendorThreePlugin = {
  name: 'vendor-three',
  setup(build) {
    build.onResolve({ filter: /^three$/ }, () => ({
      path: path.join(vendor, 'three', 'build', 'three.module.js'),
    }));
    build.onResolve({ filter: /^three\/addons\// }, (args) => ({
      path: path.join(vendor, 'three', 'examples', 'jsm', args.path.slice('three/addons/'.length)),
    }));
    build.onResolve({ filter: /^@dimforge\/rapier3d-compat$/ }, () => ({
      path: '@dimforge/rapier3d-compat',
      external: true,
    }));
  },
};

await esbuild.build({
  entryPoints: [path.join(root, 'games', 'cartel-war', 'src', 'main.ts')],
  bundle: true,
  format: 'esm',
  target: ['es2019'],
  minify: true,
  legalComments: 'none',
  sourcemap: false,
  outfile: outFile,
  plugins: [vendorThreePlugin],
  logLevel: 'info',
});

fs.mkdirSync(path.join(deployedGame, 'dist'), { recursive: true });
fs.copyFileSync(outFile, path.join(deployedGame, 'dist', 'bundle.js'));
try {
  fs.rmSync(path.join(deployedGame, 'dist', 'bundle.js.map'), { force: true });
} catch {
  /* ignore */
}
console.log('Copied bundle.js to', path.join(deployedGame, 'dist', 'bundle.js'));
