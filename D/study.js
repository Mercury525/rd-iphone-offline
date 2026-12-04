"use strict";
const data = vocabularyData;
const ui = Object.fromEntries(['total','easyCount','favoriteCount','all','easy','favorites','favoriteSort','search','frequency','cover','list','page','prev','next','jumpForm','jumpPage','jumpStatus','audioStatus'].map(id => [id, document.getElementById(id)]));
const pageSize = 50;
const columnSize = 25;
const storageKey = 'kaoyan-review-v1';
const viewKey = 'kaoyan-review-last-view-v1';
let saved = {};
try { saved = JSON.parse(localStorage.getItem(storageKey)) || {}; } catch {}
const records = rdVocabulary.makeRecords(data, saved.customWords);
const loadSet = key => new Set((Array.isArray(saved[key]) ? saved[key] : []).filter(i => Number.isInteger(i) && i >= 0 && i < records.length));
const seen = loadSet('seen');
const favorites = loadSet('favorites');
const easy = loadSet('easy');
const open = new Set();
const modes = {
  all: row => !easy.has(row.index),
  easy: row => easy.has(row.index),
  favorites: row => favorites.has(row.index)
};
let page = 0, pageCount = 1, mode = 'all';
let alphabetizeFavorites = false;
const alphabet = new Intl.Collator('en', { sensitivity: 'base' });
let rememberedView = '';
const pronunciation = new Audio();
function rememberView() {
  const view = JSON.stringify({ mode, page, query: ui.search.value, group: ui.frequency.value, alphabetizeFavorites });
  if (view === rememberedView) return;
  try {
    localStorage.setItem(viewKey, view);
    rememberedView = view;
  } catch {}
}
function persist() {
  const snapshot = { seen: [...seen], favorites: [...favorites], easy: [...easy] };
  if (rdVocabulary.additions.length) snapshot.customWords = rdVocabulary.additions;
  try { localStorage.setItem(storageKey, JSON.stringify(snapshot)); return true; } catch { return false; }
}
function updateCounts() {
  ui.total.textContent = records.length.toLocaleString('zh-CN');
  ui.easyCount.textContent = easy.size.toLocaleString('zh-CN');
  ui.favoriteCount.textContent = favorites.size.toLocaleString('zh-CN');
}
function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function drawMeaning(button, row, expanded) {
  button.setAttribute('aria-expanded', String(expanded));
  button.replaceChildren();
  if (expanded) {
    button.textContent = row.meaning;
    button.setAttribute('aria-label', row.word + '：' + row.meaning + '，点击收起');
    return;
  }
  button.setAttribute('aria-label', '显示 ' + row.word + ' 的释义');
  button.textContent = '看释义';
}
function drawStar(button, row) {
  const marked = favorites.has(row.index);
  button.textContent = marked ? '★' : '☆';
  button.setAttribute('aria-pressed', String(marked));
  button.setAttribute('aria-label', (marked ? '移出记忆词：' : '加入记忆词：') + row.word);
}
function drawEasy(button, row) {
  const marked = easy.has(row.index);
  button.setAttribute('aria-pressed', String(marked));
  button.title = marked ? '移出简单词' : '加入简单词';
  button.setAttribute('aria-label', button.title + '：' + row.word);
}
function makeRow(row, updateColumnToggle) {
  const line = element('div', 'row');
  const word = element('div', 'wordbox');
  const english = element('span', 'word', row.word);
  english.lang = 'en';
  const speaker = element('button', 'speaker', '🔊');
  speaker.type = 'button';
  speaker.title = '播放美式发音';
  speaker.setAttribute('aria-label', '播放 ' + row.word + ' 的美式发音');
  speaker.addEventListener('click', () => {
    const source = new URL(`audio/${row.index}.wav`, document.baseURI).href;
    ui.audioStatus.textContent = '';
    if (rdVocabulary.isImported(row)) { rdVocabulary.speak(row.word, ui.audioStatus); return; }
    pronunciation.src = source;
    pronunciation.play().catch(error => {
      if (error.name !== 'AbortError' && pronunciation.src === source) {
        ui.audioStatus.textContent = '暂时无法播放 ' + row.word + ' 的发音';
      }
    });
  });
  word.append(english, speaker);
  const meaning = element('button', 'meaning');
  meaning.type = 'button';
  drawMeaning(meaning, row, open.has(row.index));
  meaning.addEventListener('click', () => {
    const expanded = !open.has(row.index);
    if (expanded) { open.add(row.index); seen.add(row.index); persist(); }
    else open.delete(row.index);
    drawMeaning(meaning, row, expanded);
    updateColumnToggle();
  });
  const star = element('button', 'star');
  star.type = 'button';
  drawStar(star, row);
  star.addEventListener('click', () => {
    if (favorites.has(row.index)) favorites.delete(row.index); else favorites.add(row.index);
    persist(); updateCounts();
    if (mode === 'favorites') { render(); ui.favorites.focus({ preventScroll: true }); } else drawStar(star, row);
  });
  const check = element('button', 'easy-check', '✓');
  check.type = 'button';
  drawEasy(check, row);
  check.addEventListener('click', () => {
    if (easy.has(row.index)) easy.delete(row.index); else easy.add(row.index);
    persist(); updateCounts();
    if (mode === 'favorites') {
      drawEasy(check, row);
    } else {
      render();
      ui[mode].focus({ preventScroll: true });
    }
  });
  line.append(word, meaning, star, check);
  return line;
}
function makeColumn(rows) {
  const column = element('section', 'column');
  const labels = element('div', 'labels');
  const meaningHeader = element('div', 'meaning-header');
  const toggle = element('button', 'column-toggle');
  toggle.type = 'button';
  const allOpen = () => rows.every(row => open.has(row.index));
  const updateToggle = () => {
    const expanded = allOpen();
    toggle.textContent = expanded ? '收起本栏' : '展开本栏';
    toggle.setAttribute('aria-expanded', String(expanded));
  };
  meaningHeader.append(element('span', '', '释义'), toggle);
  const favoriteHeader = element('span', '', '☆');
  favoriteHeader.setAttribute('aria-label', '记忆词');
  const easyHeader = element('span', '', '✓');
  easyHeader.setAttribute('aria-label', '简单词');
  labels.append(element('span', '', '单词'), meaningHeader, favoriteHeader, easyHeader);
  const lines = rows.map(row => makeRow(row, updateToggle));
  toggle.addEventListener('click', () => {
    const expanded = !allOpen();
    rows.forEach((row, index) => {
      if (expanded) { open.add(row.index); seen.add(row.index); }
      else open.delete(row.index);
      drawMeaning(lines[index].querySelector('.meaning'), row, expanded);
    });
    if (expanded) persist();
    updateToggle();
  });
  updateToggle();
  column.append(labels, ...lines);
  return column;
}
function render() {
  const query = ui.search.value.trim().toLowerCase();
  const group = ui.frequency.value;
  const filtered = records.filter(row => modes[mode](row)
    && (group === '' || row.group === Number(group)) && row.word.toLowerCase().includes(query));
  ui.favoriteSort.hidden = mode !== 'favorites';
  ui.favoriteSort.setAttribute('aria-pressed', String(alphabetizeFavorites));
  ui.favoriteSort.title = alphabetizeFavorites ? '恢复记忆词原顺序' : '按字母顺序排列记忆词';
  if (mode === 'favorites' && alphabetizeFavorites) {
    filtered.sort((first, second) => alphabet.compare(first.word, second.word) || first.index - second.index);
  }
  pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  page = Math.max(0, Math.min(page, pageCount - 1));
  const start = page * pageSize;
  const display = filtered.slice(start, start + pageSize);
  if (!display.length) {
    const emptyMessages = {
      favorites: '还没有记忆词。点击单词右侧的 ☆ 即可加入。',
      easy: '还没有简单词。点击单词右侧的 ✓ 即可加入。'
    };
    const emptyLibrary = (mode === 'favorites' && !favorites.size) || (mode === 'easy' && !easy.size);
    ui.list.replaceChildren(element('p', 'empty', emptyLibrary ? emptyMessages[mode] : '没找到符合条件的单词。'));
  } else {
    const columnStarts = display.length > columnSize ? [0, columnSize] : [0];
    ui.list.replaceChildren(...columnStarts.map(offset => makeColumn(display.slice(offset, offset + columnSize))));
  }
  ui.page.textContent = `${page + 1} / ${pageCount}`;
  ui.jumpPage.max = String(pageCount);
  ui.jumpPage.disabled = ui.jumpForm.querySelector('button').disabled = !filtered.length;
  ui.prev.disabled = page === 0;
  ui.next.disabled = page >= pageCount - 1;
  rememberView();
}
function resetPage() {
  page = 0;
  open.clear();
  resetJump();
  render();
}
data.groups.forEach((group, i) => ui.frequency.add(new Option(group, i)));
try {
  rememberedView = localStorage.getItem(viewKey) || '';
  const view = JSON.parse(rememberedView || '{}');
  if (typeof view?.mode === 'string' && Object.hasOwn(modes, view.mode)) mode = view.mode;
  if (Number.isSafeInteger(view?.page) && view.page >= 0) page = view.page;
  if (typeof view?.query === 'string') ui.search.value = view.query;
  alphabetizeFavorites = view?.alphabetizeFavorites === true;
  if (Array.from(ui.frequency.options).some(option => option.value === view?.group)) {
    ui.frequency.value = view.group;
  }
} catch {}
for (const name of Object.keys(modes)) {
  ui[name].setAttribute('aria-pressed', String(name === mode));
  ui[name].addEventListener('click', () => {
    mode = name;
    for (const tab of Object.keys(modes)) ui[tab].setAttribute('aria-pressed', String(tab === mode));
    resetPage();
  });
}
ui.search.addEventListener('input', resetPage);
ui.frequency.addEventListener('change', resetPage);
ui.favoriteSort.addEventListener('click', () => {
  alphabetizeFavorites = !alphabetizeFavorites;
  page = 0;
  resetJump();
  render();
});
ui.cover.addEventListener('click', () => { open.clear(); render(); });
function resetJump() {
  ui.jumpPage.value = '';
  ui.jumpPage.removeAttribute('aria-invalid');
  ui.jumpStatus.textContent = '';
}
function goToPage(index) {
  page = index;
  resetJump();
  open.clear();
  render();
  window.scrollTo({ top: 0 });
}
ui.prev.addEventListener('click', () => goToPage(page - 1));
ui.next.addEventListener('click', () => goToPage(page + 1));
ui.jumpPage.addEventListener('input', () => {
  ui.jumpPage.removeAttribute('aria-invalid');
  ui.jumpStatus.textContent = '';
});
ui.jumpForm.addEventListener('submit', event => {
  event.preventDefault();
  const value = ui.jumpPage.value.trim();
  const number = Number(value);
  if (!/^\d+$/.test(value) || !Number.isInteger(number) || number < 1 || number > pageCount) {
    ui.jumpPage.setAttribute('aria-invalid', 'true');
    ui.jumpStatus.textContent = '请输入 1 至 ' + pageCount + ' 的整数页码';
    ui.jumpPage.focus();
    return;
  }
  goToPage(number - 1);
});
updateCounts();
render();


const backupFormat = 'kaoyan-review';
const vocabularyKey = 'kaoyan-2228-original';
const exportData = document.getElementById('exportData');
const importData = document.getElementById('importData');
const importFile = document.getElementById('importFile');
const transferStatus = document.getElementById('transferStatus');

function snapshot() {
  return Object.fromEntries(Object.entries({ seen, favorites, easy }).map(([key, items]) =>
    [key, [...items].sort((a, b) => a - b)]));
}
function decodeBackup(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('无法识别这份备份文件。');
  if ('format' in value && (value.format !== backupFormat || value.version !== 1 || value.vocabulary !== vocabularyKey))
    throw new Error('备份版本或词表与当前扩展不匹配。');
  const decoded = {};
  for (const key of ['seen', 'favorites', 'easy']) {
    const items = key === 'easy' && !('easy' in value) ? [] : value[key];
    if (!Array.isArray(items) || items.length > records.length ||
        !items.every(i => Number.isInteger(i) && i >= 0 && i < records.length))
      throw new Error('备份中的学习记录格式有误。');
    decoded[key] = new Set(items);
  }
  return decoded;
}
exportData.addEventListener('click', () => {
  transferStatus.textContent = '';
  const timestamp = new Date();
  const backup = { format: backupFormat, version: 1, vocabulary: vocabularyKey,
    exportedAt: timestamp.toISOString(), ...snapshot() };
  const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2) + '\n'], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = '小D-学习记录-' + timestamp.toISOString().slice(0, 19).replaceAll(':', '-') + '.json';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
importData.addEventListener('click', () => importFile.click());
importFile.addEventListener('change', async () => {
  const file = importFile.files[0];
  if (!file) return;
  importFile.value = '';
  transferStatus.textContent = '';
  try {
    if (file.size > 131072) throw new Error('备份文件过大。');
    const next = decodeBackup(JSON.parse(await file.text()));
    const libraries = { seen, favorites, easy };
    const merged = Object.fromEntries(Object.entries(libraries).map(([key, items]) =>
      [key, [...new Set([...items, ...next[key]])]]));
    localStorage.setItem(storageKey, JSON.stringify(merged));
    for (const [key, items] of Object.entries(libraries)) {
      for (const i of next[key]) items.add(i);
    }
    updateCounts();
    resetPage();
  } catch (error) {
    transferStatus.textContent = error instanceof SyntaxError ? '无法读取 JSON 备份。' : '导入失败：' + error.message;
  }
});

rdVocabulary.attach();
