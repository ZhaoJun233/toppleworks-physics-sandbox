import { cp, mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const project = fileURLToPath(new URL('.', import.meta.url));
const destination = resolve(process.env.MAKEFUN_OUTPUT_DIR || '/output');
await mkdir(destination, { recursive: true });
for (const directory of ['game', 'screenshots']) {
  await cp(join(project, directory), join(destination, directory), { recursive: true });
}
const dossier = buildDossier(destination, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
});
await writeFile(join(destination, 'dossier.json'), dossier);
console.log(`Packaged Toppleworks PRIME · ${dossier.byteLength} dossier bytes · ${destination}`);
