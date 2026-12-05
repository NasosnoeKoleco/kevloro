// Проставляет защитную метку об авторских правах в начало js/css.
// Запуск: node tools/add-legal-headers.mjs  (идемпотентно)
import { readFile, writeFile } from 'node:fs/promises';

const MARK = '/*! © 2026 kevloro.ru · защитная метка kv-7f3a91c4-2026 · все права защищены */';
const FILES = [
    'core.js',
    'app.js',
    'ui.js',
    'engine.js',
    'calculators.js',
    'ads.js',
    'ads.config.js',
    'styles.css'
];

for (const file of FILES) {
    const source = await readFile(file, 'utf8');
    if (source.startsWith(MARK)) {
        console.log('уже есть  ', file);
        continue;
    }
    await writeFile(file, MARK + '\n' + source, 'utf8');
    console.log('добавлено ', file);
}
