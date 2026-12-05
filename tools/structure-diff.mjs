// Сверяет структуру страницы с версией в git HEAD: правки текста не должны
// менять теги, ссылки, id и количество элементов.
//
//   node tools/structure-diff.mjs <файл>
//
// Код возврата 1, если структура разошлась или сломан JSON-LD.
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rel = process.argv[2];
if (!rel) {
    console.error('Укажите файл: node tools/structure-diff.mjs blog/example/index.html');
    process.exit(2);
}

let working;
try {
    working = await readFile(path.resolve(ROOT, rel), 'utf8');
} catch {
    console.error(`Не читается файл ${rel}`);
    process.exit(2);
}

let head = '';
try {
    head = execFileSync('git', ['show', `HEAD:${rel.replace(/\\/g, '/')}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
} catch {
    console.log('В HEAD этого файла нет, сверять не с чем.');
    process.exit(0);
}

function collect(html) {
    const counts = new Map();
    const hrefs = [];
    const ids = [];
    for (const match of html.matchAll(/<([a-zA-Z][\w-]*)([^>]*)>/g)) {
        const name = match[1].toLowerCase();
        counts.set(name, (counts.get(name) || 0) + 1);
        const attrs = match[2];
        const href = /\bhref="([^"]*)"/.exec(attrs);
        if (href) hrefs.push(href[1]);
        const id = /\bid="([^"]*)"/.exec(attrs);
        if (id) ids.push(id[1]);
    }
    return { counts, hrefs: hrefs.sort(), ids: ids.sort() };
}

function jsonLd(html) {
    const blocks = [...html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((match) => match[1]);
    const errors = [];
    for (const block of blocks) {
        try {
            JSON.parse(block);
        } catch (error) {
            errors.push(error.message);
        }
    }
    return { blocks: blocks.length, errors };
}

const problems = [];
const before = collect(head);
const after = collect(working);

for (const [name, count] of before.counts) {
    const now = after.counts.get(name) || 0;
    if (now !== count) problems.push(`тегов <${name}> было ${count}, стало ${now}`);
}
for (const [name, count] of after.counts) {
    if (!before.counts.has(name)) problems.push(`появился новый тег <${name}> (${count})`);
}

const beforeHrefs = before.hrefs.join('\n');
const afterHrefs = after.hrefs.join('\n');
if (beforeHrefs !== afterHrefs) {
    const lost = before.hrefs.filter((href) => !after.hrefs.includes(href));
    const added = after.hrefs.filter((href) => !before.hrefs.includes(href));
    if (lost.length) problems.push(`пропали ссылки: ${[...new Set(lost)].join(', ')}`);
    if (added.length) problems.push(`новые ссылки: ${[...new Set(added)].join(', ')}`);
    if (!lost.length && !added.length) problems.push('ссылки переставлены или изменились количество и порядок');
}

if (before.ids.join('\n') !== after.ids.join('\n')) problems.push('изменились id элементов');

const ldBefore = jsonLd(head);
const ldAfter = jsonLd(working);
if (ldBefore.blocks !== ldAfter.blocks) problems.push(`блоков JSON-LD было ${ldBefore.blocks}, стало ${ldAfter.blocks}`);
if (ldAfter.errors.length) problems.push(`сломан JSON-LD: ${ldAfter.errors.join('; ')}`);

if (problems.length === 0) {
    console.log(`структура совпадает: ${rel}`);
    process.exit(0);
}

console.log(`структура разошлась: ${rel}`);
for (const problem of problems) console.log(`  - ${problem}`);
process.exit(1);
