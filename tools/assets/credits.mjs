/**
 * Generates the credits data from assets/manifest.json so attribution can't be forgotten:
 *   assets/CREDITS.md        human-readable (CC BY entries are REQUIRED credits; CC0 are courtesy)
 *   public/credits.json      for the in-game Credits screen (Phase 7)
 * Fails (exit 1) if any asset is missing a licence, or a CC-BY asset has no creditText.
 * Assets whose manifest record has `distribution.status` starting with "blocked" (e.g. the Sketchfab Standard hand: clause 2.2 forbids shipping it
 * where players can extract it) are listed as WARNINGS in a normal run and FAIL the check with --release (or RELEASE=1) until the owner approves.
 *   node tools/assets/credits.mjs [--release]
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const m = JSON.parse(readFileSync(resolve(root, 'assets/manifest.json'), 'utf8'));
const release = process.argv.includes('--release') || process.env.RELEASE === '1';
const bad = [], blocked = [];
/** Which part of the end credits roll (src/ui/CreditsRoll.ts) an asset is listed under, from its source and the role it plays in the game. */
function groupOf(a) {
  const role = a.role ?? '', src = a.source ?? a.id.split('/')[0];
  if (/^owner/.test(src)) return 'her';
  if (/^music/.test(role)) return 'music';
  if (/^sound effect/.test(role)) return 'sound';
  if (/first-person hand flash|flashlight|torch|revolver/i.test(role)) return 'things';
  if (src === 'makehuman' || /protagonist|young woman|antagonist|first-person hands|character/i.test(role)) return 'people';
  if (src === 'fontsource' || src === 'derived' || /^evidence/.test(role)) return 'evidence';
  if (src === 'ambientcg' || /IBL|lighting|texture|material/i.test(role)) return 'surfaces';
  if (src === 'polyhaven') return 'rooms';
  return 'town';
}
const required = [], courtesy = [];
for (const a of m.assets) {
  if (a.status === 'retired') continue;                                   // not shipped, nothing to credit
  if (!a.license) { bad.push(`${a.id}: no licence`); continue; }
  const by = /^CC-BY/.test(a.license) || a.creditRequired === true;
  if (a.distribution && /^blocked/.test(a.distribution.status) && !a.distribution.approvedByOwner) blocked.push(`${a.id}: ${a.distribution.status}`);
  if (by && !a.creditText) bad.push(`${a.id}: credit-required asset without creditText`);
  const entry = { id: a.id, title: a.name, authors: a.authors ?? [], license: a.license, licenseUrl: a.licenseUrl, url: a.pageUrl, text: a.creditText ?? `"${a.name}" by ${(a.authors ?? []).join(', ')} — ${a.pageUrl} — ${a.license}`, group: groupOf(a), ...(a.creditNote ? { note: a.creditNote } : {}) };
  (by ? required : courtesy).push(entry);
}
if (release && blocked.length) bad.push(...blocked.map((b) => `RELEASE BLOCKED — ${b} (licence forbids public distribution as-is; owner must approve or replace)`));
if (bad.length) { console.error('CREDITS CHECK FAILED:\n  ' + bad.join('\n  ')); process.exit(1); }
const md = `# Credits\n\n> Generated from \`assets/manifest.json\` by \`tools/assets/credits.mjs\`. Do not edit by hand.\n\n## Required attribution (Creative Commons Attribution, and other licences that require a credit)\n${required.length ? required.map((e) => `* ${e.text}${e.note ? `\n  ${e.note}` : ''}`).join('\n') : '_none_'}\n\n## Courtesy credits (CC0 / public domain — credit not required)\n${courtesy.map((e) => `* ${e.title} — ${e.authors.join(', ')} — ${e.url} — ${e.license}`).join('\n')}\n`;
writeFileSync(resolve(root, 'assets/CREDITS.md'), md);
mkdirSync(resolve(root, 'public'), { recursive: true });
writeFileSync(resolve(root, 'public/credits.json'), JSON.stringify({ required, courtesy }, null, 2));
console.log(`credits: ${required.length} required, ${courtesy.length} courtesy (CC0) -> assets/CREDITS.md, public/credits.json`);
for (const b of blocked) console.warn(`WARNING (not a release candidate until resolved): ${b}`);
