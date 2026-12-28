/**
 * Makes the Mac app: node tools/app.js [arm64 | x64]
 *
 * On a Mac the result is dist/MathLab-<kind>.dmg. Elsewhere it stops at the unsigned app, which a Mac with an Apple chip refuses.
 * The signature is "ad hoc": it seals the files but names no developer, which would take a paid Apple account.
 */
import { packager } from '@electron/packager';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, symlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..'), out = join(root, 'dist');
const arch = process.argv[2] ?? process.arch;
const KEEP = ['desktop', 'src', 'vendor', 'index.html', 'styles.css', 'package.json'];

const [folder] = await packager({
  dir: root, out, overwrite: true, platform: 'darwin', arch, name: 'MathLab',
  appBundleId: 'io.github.bomimgos.mathlab', appCategoryType: 'public.app-category.education', icon: join(root, 'desktop/icon.icns'),
  asar: true, prune: false, // the app itself uses no packages
  ignore: (path) => path !== '' && !KEEP.includes(path.split('/')[1]),
  extendInfo: { NSDocumentsFolderUsageDescription: 'Your library of .tex files and PDFs is a folder in Documents.' },
});
const app = join(folder, 'MathLab.app');
console.log(app);

if (process.platform === 'darwin') {
  const run = (command, ...data) => execFileSync(command, data, { stdio: 'inherit' });
  run('codesign', '--force', '--deep', '--sign', '-', app);
  run('codesign', '--verify', '--deep', '--strict', app);
  const stage = join(out, 'stage'), image = join(out, `MathLab-${arch === 'arm64' ? 'Apple-chip' : 'Intel'}.dmg`);
  rmSync(stage, { recursive: true, force: true });
  mkdirSync(stage);
  cpSync(app, join(stage, 'MathLab.app'), { recursive: true, verbatimSymlinks: true });
  symlinkSync('/Applications', join(stage, 'Applications'));
  run('hdiutil', 'create', '-volname', 'MathLab', '-srcfolder', stage, '-format', 'ULFO', '-ov', image);
  rmSync(stage, { recursive: true });
  console.log(image);
}
