import { load, remove, save } from './store.js';

// A font the person chooses stays in this browser, so a licensed font never has to be published
// with the page. style.css puts the "Chosen" family first.
const WEIGHTS = [
  [/variable|vf\b/i, '100 900'],
  [/semi-?bold|demi/i, '600'],
  [/extra-?light/i, '200'],
  [/extra-?bold/i, '800'],
  [/thin/i, '100'],
  [/light/i, '300'],
  [/medium/i, '500'],
  [/bold/i, '700'],
  [/black|ultra|heavy/i, '900'],
];

const weightOf = (name) => WEIGHTS.find(([pattern]) => pattern.test(name))?.[1] ?? '400';

export const getFontNames = () => load('font', []).map((file) => file.name);

const toFace = ({ data, weight }) => new FontFace('Chosen', Uint8Array.from(atob(data), (char) => char.charCodeAt(0)), { weight });

function readBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function unload() {
  [...document.fonts].filter((face) => face.family.replaceAll('"', '') === 'Chosen').forEach((face) => document.fonts.delete(face));
}

export async function applyFont() {
  const faces = await Promise.all(load('font', []).map((file) => toFace(file).load()));
  unload();
  faces.forEach((face) => document.fonts.add(face));
}

export async function chooseFont(files) {
  const chosen = await Promise.all(files.map(async (file) => ({ name: file.name, weight: weightOf(file.name), data: await readBase64(file) })));
  // Loading first means a file that isn't a font is never saved.
  await Promise.all(chosen.map((file) => toFace(file).load()));
  save('font', chosen);
  await applyFont();
}

export function resetFont() {
  remove('font');
  unload();
}
