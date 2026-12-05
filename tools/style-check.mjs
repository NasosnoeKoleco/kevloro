// Линтер текста: ищет признаки ИИ-текста, нарушения типографики и русского языка.
//
//   node tools/style-check.mjs                 — весь сайт, подробный отчёт
//   node tools/style-check.mjs --summary       — только счётчики по файлам
//   node tools/style-check.mjs --file blog/x/index.html   — один файл
//
// Код возврата 1, если есть жёсткие нарушения (мягкие — только предупреждения).
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const SUMMARY = argv.includes('--summary');
const FILE_FILTER = (() => {
    const index = argv.indexOf('--file');
    return index === -1 ? null : path.resolve(ROOT, argv[index + 1]).toLowerCase();
})();

const SKIP_DIRS = new Set(['.git', 'node_modules', '.github', 'i18n-work']);
const SKIP_FILES = new Set(['ads.txt', 'yandex_572b3cf346002887.html', 'tools/style-ru.md', 'tools/style-en.md', 'tools/style-check.mjs', 'tools/count-i18n.mjs']);
const EXTS = new Set(['.html', '.js', '.mjs', '.css', '.xml', '.json', '.md', '.txt', '.yml', '.webmanifest']);

// ---------- правила ----------
const RU_HARD = [
    [/не просто\s[^.!?<>]{0,70}?,\s*а\s/iu, 'штамп «не просто …, а …»'],
    [/это не\s[^.!?<>]{0,40}?,\s*это\s/iu, 'штамп «это не …, это …»'],
    [/(важно|стоит|следует|необходимо)\s+(отметить|подчеркнуть|понимать)/iu, 'штамп «важно отметить»'],
    [/стоит понимать/iu, 'штамп «стоит понимать»'],
    [/не забывайте/iu, 'штамп «не забывайте»'],
    [/помните,?\s+что/iu, 'штамп «помните, что»'],
    [/в современном мире/iu, 'штамп «в современном мире»'],
    [/в наше время/iu, 'штамп «в наше время»'],
    [/давайте\s+(разбер|посмотр|погруз|начн)/iu, 'штамп «давайте разберёмся»'],
    [/играет\s+(важную|ключевую|большую)\s+роль/iu, 'штамп «играет важную роль»'],
    [/широкий\s+(спектр|ассортимент|выбор)/iu, 'штамп «широкий спектр»'],
    [/ключев(ой|ая|ое|ые|ого|ую)\s+(момент|фактор|роль|элемент)/iu, 'штамп «ключевой момент»'],
    [/в заключени[еи]/iu, 'штамп «в заключение»'],
    [/подводя итог/iu, 'штамп «подводя итог»'],
    [/резюмируя/iu, 'штамп «резюмируя»'],
    [/таким образом,/iu, 'штамп «таким образом»'],
    [/как известно/iu, 'штамп «как известно»'],
    [/ни для кого не секрет/iu, 'штамп «ни для кого не секрет»'],
    [/в\s+(этой|данной)\s+статье/iu, 'штамп «в этой статье»'],
    [/(мы расскажем|вы узнаете|мы рассмотрим)/iu, 'штамп «мы расскажем»'],
    [/всесторонн/iu, 'штамп «всесторонний»'],
    [/оптимальн(ый|ая|ое|ые|ого|ой|ую)/iu, 'штамп «оптимальный»'],
    [/комплексн(ый|ая|ое|ые|ого|ой|ую)/iu, 'штамп «комплексный»'],
    [/инновационн/iu, 'штамп «инновационный»'],
    [/уникальн(ый|ая|ое|ые|ого|ой|ую)/iu, 'штамп «уникальный»'],
    [/высококачественн/iu, 'штамп «высококачественный»'],
    [/(индивидуальный|профессиональный)\s+подход/iu, 'штамп «индивидуальный подход»'],
    [/безусловно/iu, 'штамп «безусловно»'],
    [/несомненно/iu, 'штамп «несомненно»'],
    [/идеальн(ый|ая|ое|ые|ого|ой)\s+(вариант|решение|выбор)/iu, 'штамп «идеальный вариант»']
];

const W = (pattern) => new RegExp(`(?<![а-яё])(?:${pattern})(?![а-яё])`, 'iu');
const RU_SOFT = [
    [W('явля(?:ется|ются)'), 'канцелярит «является»'],
    [W('осуществля(?:ется|ются|ть)'), 'канцелярит «осуществляется»'],
    [W('производится'), 'канцелярит «производится»'],
    [W('данн(?:ый|ая|ое|ые|ого|ой|ых|ым)'), 'канцелярит «данный»'],
    [W('вышеуказанн\\w*'), 'канцелярит «вышеуказанный»'],
    [W('в рамках'), 'канцелярит «в рамках»'],
    [W('в целях'), 'канцелярит «в целях»'],
    [/не только\s[^.!?<>]{0,50}?,\s*но и\s/iu, 'штамп «не только …, но и …»'],
    [/надёжн(ый|ая|ое|ые|ого|ой|ую)/iu, 'частое слово ИИ «надёжный»'],
    [/эффективн(ый|ая|ое|ые|ого|ой|ую)/iu, 'частое слово ИИ «эффективный»']
];

const EN_HARD = [
    [/\bnot just\b/i, 'AI tell «not just»'],
    [/\bit'?s not about\b/i, 'AI tell «it\'s not about»'],
    [/\bdelve\b/i, 'AI tell «delve»'],
    [/\bnavigat(e|ing) the complexit/i, 'AI tell «navigate the complexities»'],
    [/\bseamless/i, 'AI tell «seamless»'],
    [/\bleverag(e|ing)\b/i, 'AI tell «leverage»'],
    [/\brobust\b/i, 'AI tell «robust»'],
    [/\bcomprehensive/i, 'AI tell «comprehensive»'],
    [/\bholistic/i, 'AI tell «holistic»'],
    [/\bgame[- ]changer/i, 'AI tell «game-changer»'],
    [/\bcutting[- ]edge/i, 'AI tell «cutting-edge»'],
    [/\brevolutioniz/i, 'AI tell «revolutionize»'],
    [/\bempower/i, 'AI tell «empower»'],
    [/\bfoster(ing|s)?\b/i, 'AI tell «foster»'],
    [/\bmyriad\b/i, 'AI tell «myriad»'],
    [/\bplethora\b/i, 'AI tell «plethora»'],
    [/\bunlock/i, 'AI tell «unlock»'],
    [/\belevate\b/i, 'AI tell «elevate»'],
    [/in today'?s/i, 'AI tell «in today\'s»'],
    [/ever[- ]evolving/i, 'AI tell «ever-evolving»'],
    [/fast[- ]paced/i, 'AI tell «fast-paced»'],
    [/it'?s important to note/i, 'AI tell «it\'s important to note»'],
    [/worth noting/i, 'AI tell «worth noting»'],
    [/keep in mind that/i, 'AI tell «keep in mind that»'],
    [/let'?s dive/i, 'AI tell «let\'s dive in»'],
    [/in this article/i, 'AI tell «in this article»'],
    [/plays a (crucial|vital|key) role/i, 'AI tell «plays a crucial role»'],
    [/a wide range of/i, 'AI tell «a wide range of»'],
    [/\bfurthermore\b/i, 'AI tell «furthermore»'],
    [/\bmoreover\b/i, 'AI tell «moreover»'],
    [/in conclusion/i, 'AI tell «in conclusion»'],
    [/to sum up/i, 'AI tell «to sum up»'],
    [/when it comes to/i, 'AI tell «when it comes to»'],
    [/whether you'?re a/i, 'AI tell «whether you\'re a …»']
];

// Частые слова без «ё»
const YO_WORDS = [
    'расчет', 'расчеты', 'расчета', 'расчетов', 'расчетный', 'расчетная', 'расчетное', 'расчетные',
    'еще', 'елочка', 'елочки', 'елочкой', 'елочку', 'трех', 'четырех', 'подъем', 'объем', 'прием',
    'учет', 'жесткий', 'тяжелый', 'легкий', 'теплый', 'черный', 'надежный', 'надежная', 'надежное',
    'причем', 'съем', 'съемный', 'включен', 'включена', 'подключен', 'подключена'
];
const YO_RE = new RegExp(`(?<![а-яё])(${YO_WORDS.join('|')})(?![а-яё])`, 'giu');

// ---------- типы файлов ----------
function extOf(file) {
    const base = path.basename(file);
    if (base === 'LICENSE') return '.txt';
    return path.extname(file).toLowerCase();
}

async function* walk(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        const rel = path.relative(ROOT, full).replace(/\\/g, '/');
        if (entry.isDirectory()) {
            if (SKIP_DIRS.has(entry.name)) continue;
            yield* walk(full);
            continue;
        }
        if (SKIP_FILES.has(rel)) continue;
        if (!EXTS.has(extOf(full)) && entry.name !== 'LICENSE') continue;
        yield full;
    }
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»', mdash: '—', ndash: '–', deg: '°', sup2: '²', sup3: '³', times: '×', middot: '·', hellip: '…', copy: '©', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', euro: '€', rub: '₽', bdquo: '„', oelig: 'œ' };

function decodeEntities(text) {
    return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, body) => {
        if (body[0] === '#') {
            const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
            return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
        }
        const value = ENTITIES[body.toLowerCase()];
        return value === undefined ? whole : value;
    });
}

const ATTR_TEXT = /\b(?:content|alt|placeholder|aria-label|title|data-label)="([^"]*)"/g;

function textOfHtmlLine(line) {
    const attrs = [];
    let match;
    while ((match = ATTR_TEXT.exec(line))) attrs.push(match[1]);
    ATTR_TEXT.lastIndex = 0;
    const text = decodeEntities(line.replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
    return { text, attrs: attrs.map((value) => decodeEntities(value).replace(/\s+/g, ' ').trim()) };
}

// ---------- проверки ----------
const issues = [];
function add(level, file, line, rule, fragment) {
    issues.push({ level, file, line, rule, fragment: String(fragment).replace(/\s+/g, ' ').trim().slice(0, 120) });
}

function checkTypography(file, line, text, { english, code = false }) {
    if (text.includes('—')) add('hard', file, line, 'длинное тире', around(text, '—'));
    const enDash = /(?<![0-9IVXivx])–|–(?![0-9IVXivx])/u.exec(text);
    if (enDash) add('hard', file, line, 'короткое тире вне числового диапазона', around(text, '–'));
    if (code) return;
    if (/\S {2,}\S/.test(text)) add('hard', file, line, 'двойной пробел', text.slice(0, 80));
    const beforePunct = /[\p{L}\p{N}][ \u00a0][,.;:!?]/u.exec(text);
    if (beforePunct) add('hard', file, line, 'пробел перед знаком препинания', around(text, beforePunct[0]));
    const insideQuote = /«\s|\s»/u.exec(text);
    if (insideQuote) add('hard', file, line, 'пробел внутри кавычек', around(text, insideQuote[0]));
    if (!english) {
        const noSpaceAfterComma = /\p{L},\p{L}/u.exec(text);
        if (noSpaceAfterComma) add('hard', file, line, 'нет пробела после запятой', around(text, noSpaceAfterComma[0]));
        const noSpaceAfterDot = /[а-яё]\.[А-ЯЁ]/u.exec(text.replace(/Яндекс\.[А-ЯЁ][а-яё]+/g, 'Яндекс Метрика'));
        if (noSpaceAfterDot) add('hard', file, line, 'нет пробела после точки', around(text, noSpaceAfterDot[0]));
        const repeated = /\b([а-яё]{3,})\s+\1\b/iu.exec(text);
        if (repeated) add('hard', file, line, 'повтор слова', around(text, repeated[0]));
        const doubled = /[,;:]{2,}/.exec(text);
        if (doubled) add('hard', file, line, 'двойной знак препинания', around(text, doubled[0]));
        let match;
        YO_RE.lastIndex = 0;
        while ((match = YO_RE.exec(text))) add('hard', file, line, `«ё» вместо «е»: ${match[0]}`, around(text, match[0]));
        if (/\bт\.\s?[ед]\./iu.test(text)) add('soft', file, line, 'сокращение «т.е./т.д.»', text.slice(0, 80));
    }
    if (english && /[А-Яа-яЁё]/.test(text)) add('hard', file, line, 'кириллица на английской странице', around(text, /[А-Яа-яЁё][А-Яа-яЁё ,.]*/.exec(text)?.[0] || ''));
}

function around(text, needle) {
    const index = text.indexOf(needle);
    if (index === -1) return text.slice(0, 80);
    return text.slice(Math.max(0, index - 40), index + 40);
}

function checkPhrases(file, line, text, { english }) {
    const rules = english ? EN_HARD : RU_HARD;
    for (const [re, label] of rules) {
        const match = re.exec(text);
        if (match) add('hard', file, line, label, around(text, match[0]));
    }
    if (!english) {
        for (const [re, label] of RU_SOFT) {
            const match = re.exec(text);
            if (match) add('soft', file, line, label, around(text, match[0]));
        }
    }
}

// ---------- проход по файлу ----------
async function lintHtml(file, rel) {
    const lines = (await readFile(file, 'utf8')).split(/\r?\n/);
    const english = /^en[\\/]/i.test(rel) || /\/en\//i.test(rel);
    let mode = 'text';
    let ldStart = 0;
    let ldBuffer = [];

    for (let index = 0; index < lines.length; index++) {
        const raw = lines[index];
        const lineNo = index + 1;
        if (mode === 'text') {
            if (/<script\b/i.test(raw)) {
                const isLd = /application\/ld\+json/i.test(raw);
                if (isLd && !/<\/script>/i.test(raw)) {
                    mode = 'ld';
                    ldStart = lineNo;
                    ldBuffer = [raw];
                } else if (isLd) {
                    const inner = raw.replace(/[\s\S]*?<script[^>]*>/i, '').replace(/<\/script>[\s\S]*/i, '');
                    checkPhrases(rel, lineNo, decodeEntities(inner), { english });
                    checkTypography(rel, lineNo, decodeEntities(inner), { english });
                } else if (!/<\/script>/i.test(raw)) {
                    mode = 'script';
                }
                continue;
            }
            if (/<style\b/i.test(raw) && !/<\/style>/i.test(raw)) {
                mode = 'style';
                continue;
            }
            const { text, attrs } = textOfHtmlLine(raw);
            if (text) {
                checkTypography(rel, lineNo, text, { english });
                checkPhrases(rel, lineNo, text, { english });
            }
            for (const attr of attrs) {
                if (!attr) continue;
                checkTypography(rel, lineNo, attr, { english });
                checkPhrases(rel, lineNo, attr, { english });
            }
            continue;
        }
        if (mode === 'ld') {
            ldBuffer.push(raw);
            if (/<\/script>/i.test(raw)) {
                const inner = decodeEntities(ldBuffer.join(' ')).replace(/\s+/g, ' ');
                checkTypography(rel, ldStart, inner, { english });
                checkPhrases(rel, ldStart, inner, { english });
                mode = 'text';
            }
            continue;
        }
        if (mode === 'script') {
            if (/<\/script>/i.test(raw)) mode = 'text';
            continue;
        }
        if (mode === 'style') {
            if (/<\/style>/i.test(raw)) mode = 'text';
            continue;
        }
    }
}

async function lintPlain(file, rel) {
    const english = /^en[\\/]/i.test(rel) || /\/en\//i.test(rel);
    const ext = extOf(file);
    const code = ext === '.js' || ext === '.mjs' || ext === '.css';
    const lines = (await readFile(file, 'utf8')).split(/\r?\n/);
    let inFence = false;
    for (let index = 0; index < lines.length; index++) {
        let text = lines[index];
        // Блоки кода в markdown не текст: отступы и символы там свои.
        if (ext === '.md' && /^\s*```/.test(text)) {
            inFence = !inFence;
            continue;
        }
        if (inFence) continue;
        if (ext === '.xml' || ext === '.html') text = decodeEntities(text.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ');
        if (!text.trim()) continue;
        checkTypography(rel, index + 1, text, { english, code });
        checkPhrases(rel, index + 1, text, { english });
    }
}

// ---------- запуск ----------
const files = [];
for await (const file of walk(ROOT)) {
    const rel = path.relative(ROOT, file).replace(/\\/g, '/');
    if (FILE_FILTER && path.resolve(file).toLowerCase() !== FILE_FILTER) continue;
    files.push({ file, rel });
}

if (files.length === 0) {
    console.error(`Файл не найден: ${FILE_FILTER}`);
    process.exit(2);
}

for (const { file, rel } of files) {
    if (extOf(file) === '.html') await lintHtml(file, rel);
    else await lintPlain(file, rel);
}

// ---------- отчёт ----------
const hard = issues.filter((issue) => issue.level === 'hard');
const soft = issues.filter((issue) => issue.level === 'soft');

function group(list) {
    const map = new Map();
    for (const issue of list) {
        const key = `${issue.rule}`;
        map.set(key, (map.get(key) || 0) + 1);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
}

if (SUMMARY) {
    const perFile = new Map();
    for (const issue of hard) perFile.set(issue.file, (perFile.get(issue.file) || 0) + 1);
    for (const [file, count] of [...perFile.entries()].sort((a, b) => b[1] - a[1])) {
        console.log(String(count).padStart(4), file);
    }
    console.log(`\nЖёстких: ${hard.length}, мягких: ${soft.length}, файлов: ${files.length}`);
} else {
    const limit = FILE_FILTER ? Infinity : 12;
    const byFile = new Map();
    for (const issue of hard) {
        if (!byFile.has(issue.file)) byFile.set(issue.file, []);
        byFile.get(issue.file).push(issue);
    }
    for (const [file, list] of [...byFile.entries()].sort((a, b) => b[1].length - a[1].length)) {
        console.log(`\n${file}: ${list.length}`);
        for (const issue of list.slice(0, limit)) {
            console.log(`  ${issue.line}: ${issue.rule} | ${issue.fragment}`);
        }
        if (list.length > limit) console.log(`  … ещё ${list.length - limit}`);
    }
    if (soft.length > 0) {
        console.log(`\nМягкие предупреждения (${soft.length}):`);
        for (const [rule, count] of group(soft)) console.log(`  ${count} × ${rule}`);
    }
    console.log('\nЖёсткие по правилам:');
    for (const [rule, count] of group(hard)) console.log(`  ${count} × ${rule}`);
    console.log(`\nИтог: жёстких нарушений ${hard.length}, мягких ${soft.length}, файлов ${files.length}`);
}

process.exit(hard.length > 0 ? 1 : 0);
