import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(appRoot, '..', '..');

const candidateModelDirs = [
  path.join(appRoot, 'node_modules', '@vladmandic', 'face-api', 'model'),
  path.join(repoRoot, 'node_modules', '@vladmandic', 'face-api', 'model'),
];

const sourceDir = candidateModelDirs.find((dir) => fs.existsSync(dir));
if (!sourceDir) {
  console.error('Could not locate @vladmandic/face-api model directory. Run npm install first.');
  process.exit(1);
}

const targetDir = path.join(appRoot, 'public', 'models');
fs.mkdirSync(targetDir, { recursive: true });

const prefixes = [
  'tiny_face_detector_model',
  'face_landmark_68_tiny_model',
  'face_recognition_model',
];

const files = fs
  .readdirSync(sourceDir)
  .filter((name) => prefixes.some((prefix) => name.startsWith(prefix)));

let copied = 0;
for (const file of files) {
  const src = path.join(sourceDir, file);
  const dst = path.join(targetDir, file);
  const shouldCopy =
    !fs.existsSync(dst) || fs.statSync(src).size !== fs.statSync(dst).size;
  if (shouldCopy) {
    fs.copyFileSync(src, dst);
    copied += 1;
  }
}

console.log(
  `[appfa] Local face models ready in public/models (${files.length} files, ${copied} updated).`,
);
