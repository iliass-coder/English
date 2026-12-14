const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const Q = require('../listening/core');
const root = path.join(__dirname, '..', 'listening');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'clips.json'), 'utf8'));
const registry = JSON.parse(fs.readFileSync(path.join(root, 'sources.json'), 'utf8'));
const errors = Q.validateManifest(manifest, registry);
for (const clip of manifest.clips) {
    const file = path.join(root, clip.audio);
    if (!fs.existsSync(file)) errors.push(`${clip.id}: missing audio file`);
    else if (createHash('sha256').update(fs.readFileSync(file)).digest('hex') !== clip.sha256) errors.push(`${clip.id}: audio checksum mismatch`);
}
const expected = new Set(manifest.clips.map(clip => path.basename(clip.audio)));
if (fs.existsSync(path.join(root, 'audio'))) for (const file of fs.readdirSync(path.join(root, 'audio'))) if (!expected.has(file)) errors.push(`Unlisted audio file: ${file}; remove it from the published directory`);
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log(`Listening: ${manifest.clips.length} authorized clips; provenance, questions, transcripts, non-overlap and audio checksums passed.`);
