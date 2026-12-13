/* Compile fully authored editorial sources. No generated prose and no network. */
const fs = require('node:fs');
const path = require('node:path');
const { validateContent } = require('../speaking/core');
const root = path.join(__dirname, '..');
const banks = {};
for (const language of ['en', 'fr']) {
    const glossary = {};
    let category;
    for (const line of fs.readFileSync(path.join(root, `content/source/expressions-${language}.txt`), 'utf8').split(/\r?\n/).filter(Boolean)) {
        if (line.startsWith('[')) { category = line.slice(1, -1); glossary[category] = []; }
        else {
            const [expression, definition, example] = line.split('|');
            glossary[category].push({ expression, definition, example });
        }
    }
    for (const type of ['reformulation', 'impromptu']) {
        const chunks = fs.readFileSync(path.join(root, `content/source/${language}-${type}.txt`), 'utf8').trim().split(/\r?\n\s*\r?\n/);
        banks[`${language}-${type}`] = chunks.map(chunk => {
            const [header, prompt, ideas, model, followUp] = chunk.split(/\r?\n/);
            const [title, category, difficulty, id] = header.split('|');
            return { id, title, language, type, category, difficulty, ...(type === 'reformulation' ? { passage: prompt, keyIdeas: ideas.split('|') } : { question: prompt, angles: ideas.split('|'), followUp }), expressions: glossary[category], model };
        });
    }
}
const errors = validateContent(banks);
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
for (const [name, bank] of Object.entries(banks)) fs.writeFileSync(path.join(root, `content/${name}.json`), JSON.stringify(bank, null, 2) + '\n');
console.log(Object.entries(banks).map(([name, bank]) => `${name}: ${bank.length}`).join('\n'));
