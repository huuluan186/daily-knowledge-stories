'use strict';

const fs = require('fs');
const path = require('path');

const ROOT_DIR = __dirname;

function getPaths(baseDir = ROOT_DIR) {
  return {
    dataFile: path.join(baseDir, 'data', 'stories.json'),
    learnedFile: path.join(baseDir, 'learned.md'),
  };
}

function readStore(baseDir = ROOT_DIR) {
  const { dataFile } = getPaths(baseDir);
  if (!fs.existsSync(dataFile)) {
    return { version: 1, stories: [] };
  }
  const raw = fs.readFileSync(dataFile, 'utf8');
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed.stories)) {
    throw new Error('Invalid stories.json format: missing stories array');
  }
  return parsed;
}

function writeStoreAtomic(store, baseDir = ROOT_DIR) {
  const { dataFile } = getPaths(baseDir);
  fs.mkdirSync(path.dirname(dataFile), { recursive: true });
  const tmpFile = `${dataFile}.${process.pid}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(store, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpFile, dataFile);
}

function todayLocalISO() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function normalizeStringArray(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val.map((x) => String(x).trim()).filter(Boolean);
  return [String(val).trim()].filter(Boolean);
}

function normalizeRabbitHoles(val, dayNumber) {
  if (!Array.isArray(val)) return [];
  return val
    .map((item, idx) => {
      if (typeof item === 'string') {
        const text = item.trim();
        return text ? { id: `rh-${dayNumber}-${idx + 1}`, title: text, prompt: `Tìm hiểu sâu hơn nhánh mở rộng từ Ngày #${dayNumber}: ${text}` } : null;
      }
      if (!item || !item.title) return null;
      return {
        id: String(item.id || `rh-${dayNumber}-${idx + 1}`).trim(),
        title: String(item.title).trim(),
        prompt: String(item.prompt || `Tìm hiểu sâu hơn nhánh mở rộng từ Ngày #${dayNumber}: ${item.title}`).trim(),
      };
    })
    .filter(Boolean);
}

function appendLearnedLog(story, baseDir = ROOT_DIR) {
  const { learnedFile } = getPaths(baseDir);
  const safeShort = story.shortTitle.replace(/\|/g, '/').replace(/\r?\n/g, ' ');
  const safeSummary = story.summary.replace(/\|/g, '/').replace(/\r?\n/g, ' ');
  const row = `| ${story.date} | #${story.dayNumber} | ${safeShort} | ${safeSummary} |`;

  if (!fs.existsSync(learnedFile)) {
    const header = [
      '# Nhật ký Kiến thức Hàng ngày (Daily Curiosity Log)',
      '',
      '> Danh sách các kiến thức đã học để tránh trùng lặp giữa các ngày.',
      '',
      '| Ngày | Số thứ tự | Chủ đề / Sự kiện | Tóm tắt ngắn |',
      '| :--- | :--- | :--- | :--- |',
      '',
      row,
      '',
    ].join('\n');
    fs.writeFileSync(learnedFile, header, 'utf8');
    return;
  }

  const current = fs.readFileSync(learnedFile, 'utf8');
  if (current.includes(`| #${story.dayNumber} |`)) return;
  const prefix = current.endsWith('\n') ? '' : '\n';
  fs.writeFileSync(learnedFile, `${current}${prefix}${row}\n`, 'utf8');
}

function addStory(input, baseDir = ROOT_DIR) {
  if (!input || typeof input !== 'object') {
    throw new Error('Story payload must be a JSON object');
  }
  const required = ['title', 'summary', 'domain', 'hook'];
  for (const field of required) {
    if (!input[field] || !String(input[field]).trim()) {
      throw new Error(`Missing required field: ${field}`);
    }
  }
  const body = normalizeStringArray(input.body);
  if (body.length === 0) {
    throw new Error('Missing required field: body (non-empty array of paragraphs)');
  }

  const store = readStore(baseDir);
  const maxDay = store.stories.reduce((m, s) => Math.max(m, Number(s.dayNumber) || 0), 0);
  const dayNumber = input.dayNumber ? Number(input.dayNumber) : maxDay + 1;
  if (!Number.isInteger(dayNumber) || dayNumber <= 0) {
    throw new Error('Invalid dayNumber');
  }

  const id = String(input.id || `day-${dayNumber}`).trim();
  const shortTitle = String(input.shortTitle || input.title).trim();
  const normShort = shortTitle.toLowerCase();

  if (store.stories.some((s) => s.id === id || s.dayNumber === dayNumber)) {
    throw new Error(`Story #${dayNumber} (${id}) already exists`);
  }
  if (store.stories.some((s) => (s.shortTitle || '').trim().toLowerCase() === normShort)) {
    throw new Error(`Duplicate topic already exists: ${shortTitle}`);
  }

  const story = {
    id,
    dayNumber,
    date: String(input.date || todayLocalISO()).trim(),
    title: String(input.title).trim(),
    shortTitle,
    summary: String(input.summary).trim(),
    domain: String(input.domain).trim(),
    subdomains: normalizeStringArray(input.subdomains),
    tags: normalizeStringArray(input.tags),
    era: String(input.era || '').trim(),
    hook: String(input.hook).trim(),
    body,
    twist: normalizeStringArray(input.twist),
    rabbitHoles: normalizeRabbitHoles(input.rabbitHoles, dayNumber),
    parentId: input.parentId ? String(input.parentId).trim() : null,
    parentRabbitHoleId: input.parentRabbitHoleId ? String(input.parentRabbitHoleId).trim() : null,
    relatedIds: normalizeStringArray(input.relatedIds),
    favorite: Boolean(input.favorite),
    note: String(input.note || ''),
  };

  store.stories.push(story);
  store.stories.sort((a, b) => a.dayNumber - b.dayNumber);
  writeStoreAtomic(store, baseDir);
  appendLearnedLog(story, baseDir);
  return story;
}

function updateStoryUserFields(id, patch, baseDir = ROOT_DIR) {
  const store = readStore(baseDir);
  const story = store.stories.find((s) => s.id === id);
  if (!story) return null;

  if (typeof patch.favorite === 'boolean') {
    story.favorite = patch.favorite;
  }
  if (typeof patch.note === 'string') {
    story.note = patch.note.slice(0, 5000);
  }
  writeStoreAtomic(store, baseDir);
  return story;
}

if (require.main === module) {
  (async () => {
    try {
      let raw = '';
      if (process.argv.includes('--stdin')) {
        raw = fs.readFileSync(0, 'utf8');
      } else if (process.argv[2]) {
        raw = fs.readFileSync(path.resolve(process.argv[2]), 'utf8');
      } else {
        console.error('Usage: node add-story.js <story.json> | --stdin');
        process.exit(1);
      }
      const payload = JSON.parse(raw);
      const saved = addStory(payload);
      console.log(`Saved #${saved.dayNumber}: ${saved.shortTitle} (${saved.id})`);
    } catch (err) {
      console.error(`Error: ${err.message}`);
      process.exit(1);
    }
  })();
}

module.exports = {
  readStore,
  writeStoreAtomic,
  addStory,
  updateStoryUserFields,
  appendLearnedLog,
};
