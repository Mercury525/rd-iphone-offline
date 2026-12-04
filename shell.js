'use strict';

const element = id => document.getElementById(id);
const frames = { R: element('R'), D: element('D') };
const controls = Array.from(document.querySelectorAll('[data-mode]'));
const recordKey = 'xiaoyue-learning-v1';
const wordKey = 'kaoyan-review-v1';
const positionKey = 'kaoyan-review-last-view-v1';
const baseWords = vocabularyData.rows.map(row => row[0]);
const pending = [];
let mode = localStorage.getItem('rd-mode') === 'D' ? 'D' : 'R';
let theme = localStorage.getItem('rd-theme') === 'light' ? 'light' : 'dark';
let audioJob = false;

function send(target, message) {
  frames[target].contentWindow.rdBridge?.deliver(message);
}

function select(next) {
  mode = next;
  localStorage.setItem('rd-mode', mode);
  for (const [name, frame] of Object.entries(frames)) frame.hidden = name !== mode;
  for (const button of controls) {
    if (button.dataset.mode === mode) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  element('section-name').textContent = mode === 'R' ? '阅读' : '单词';
  if (mode === 'R') send('R', 'rd:memory:refresh');
}

function applyTheme() {
  document.documentElement.dataset.theme = theme;
  element('theme').textContent = theme === 'dark' ? '☾' : '☀';
  element('theme').setAttribute('aria-label', theme === 'dark' ? '切换为浅色模式' : '切换为深色模式');
  document.querySelector('[name="theme-color"]').content = theme === 'dark' ? '#141921' : '#eef2ef';
  for (const name of Object.keys(frames)) send(name, 'rd:theme:' + theme);
}

window.RD = {
  receive(source, message) {
    if (typeof message !== 'string') return;
    if (source === frames.R.contentWindow && message.startsWith('rd:word:')) {
      if (frames.D.contentDocument.readyState === 'complete' && frames.D.contentWindow.rdBridge) send('D', message);
      else pending.push(message);
    } else if (source === frames.D.contentWindow && message.startsWith('rd:word-result:')) {
      send('R', message);
    }
  }
};

for (const [name, frame] of Object.entries(frames)) {
  frame.addEventListener('load', () => {
    send(name, 'rd:theme:' + theme);
    if (name === 'D' && frame.contentWindow.rdBridge) while (pending.length) send('D', pending.shift());
  });
}
for (const button of controls) button.addEventListener('click', () => select(button.dataset.mode));
element('theme').addEventListener('click', () => {
  theme = theme === 'dark' ? 'light' : 'dark';
  localStorage.setItem('rd-theme', theme);
  applyTheme();
});

function loadStudy() {
  frames[mode].src = './' + mode + '/index.html';
  const other = mode === 'R' ? 'D' : 'R';
  frames[other].src = './' + other + '/index.html';
}
function saved(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}
function snapshot() {
  return {
    format: 'rd-study', version: 1, exportedAt: new Date().toISOString(),
    reading: saved(recordKey, { records: {} }),
    vocabulary: saved(wordKey, { seen: [], favorites: [], easy: [], customWords: [] }),
    wordPage: saved(positionKey, null)
  };
}
function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function validate(backup) {
  if (!isObject(backup) || backup.format !== 'rd-study' || backup.version !== 1 ||
      !isObject(backup.reading?.records) || !isObject(backup.vocabulary)) throw Error('请选择 RD 完整备份。');
  for (const [key, record] of Object.entries(backup.reading.records)) {
    if (!/^\d{4}-[a-z0-9-]+$/i.test(key) || !isObject(record) ||
        (record.note != null && typeof record.note !== 'string') ||
        (record.choices != null && !isObject(record.choices))) throw Error('阅读记录的格式有误。');
  }
  const words = backup.vocabulary.customWords ?? [];
  if (!Array.isArray(words) || words.some(pair => !Array.isArray(pair) ||
      typeof pair[0] !== 'string' || typeof pair[1] !== 'string' ||
      !/^[a-z]+(?:[-'][a-z]+)*$/.test(pair[0]) || !pair[1].trim())) throw Error('自定义词条的格式有误。');
  const limit = baseWords.length + words.length;
  for (const key of ['seen', 'favorites', 'easy']) {
    if (!Array.isArray(backup.vocabulary[key]) ||
        backup.vocabulary[key].some(index => !Number.isInteger(index) || index < 0 || index >= limit)) {
      throw Error('词汇进度的格式有误。');
    }
  }
}
function mergeWords(current, imported) {
  const customWords = new Map();
  const base = new Set(baseWords);
  for (const entry of [...(current.customWords ?? []), ...(imported.customWords ?? [])]) {
    if (!base.has(entry[0]) && !customWords.has(entry[0])) customWords.set(entry[0], entry[1]);
  }
  const index = new Map([...baseWords, ...customWords.keys()].map((word, number) => [word, number]));
  const result = { seen: [], favorites: [], easy: [], customWords: [...customWords] };
  for (const key of ['seen', 'favorites', 'easy']) {
    const words = new Set();
    for (const items of [current, imported]) {
      for (const position of items[key]) {
        const word = position < baseWords.length ? baseWords[position] : items.customWords?.[position - baseWords.length]?.[0];
        if (index.has(word)) words.add(index.get(word));
      }
    }
    result[key] = [...words];
  }
  return result;
}
function mergeReading(current, incoming) {
  const records = { ...incoming.records };
  for (const [id, local] of Object.entries(current.records)) {
    if (!records[id]) { records[id] = local; continue; }
    const other = records[id];
    records[id] = {
      ...other, ...local,
      choices: { ...other.choices, ...local.choices },
      note: local.note || other.note || '',
      done: Boolean(local.done || other.done),
      submitted: Boolean(local.submitted || other.submitted)
    };
  }
  return { ...current, ...incoming, records };
}
element('open-panel').addEventListener('click', () => element('panel').showModal());
element('export').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(snapshot(), null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'RD-学习记录-' + new Date().toISOString().slice(0, 10) + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
element('import').addEventListener('click', () => element('backup-file').click());
element('backup-file').addEventListener('change', async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  try {
    if (file.size > 4 * 1024 * 1024) throw Error('备份超过 4 MB。');
    const imported = JSON.parse(await file.text());
    validate(imported);
    const current = snapshot();
    const nextWords = mergeWords(current.vocabulary, imported.vocabulary);
    const nextReading = mergeReading(current.reading, imported.reading);
    // Unload the reader first so its pagehide handler saves only the pre-import data.
    const frame = frames.R;
    await new Promise(resolve => {
      frame.addEventListener('load', resolve, { once: true });
      frame.src = 'about:blank';
    });
    const entries = [[recordKey, nextReading], [wordKey, nextWords]];
    const page = imported.wordPage ?? current.wordPage;
    if (isObject(page)) entries.push([positionKey, page]);
    const previous = entries.map(([key]) => [key, localStorage.getItem(key)]);
    try {
      for (const [key, value] of entries) localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
      for (const [key, value] of previous) {
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
      }
      throw error;
    } finally {
      loadStudy();
    }
    element('record-status').textContent = '已导入。记忆词 ' + nextWords.favorites.length +
      ' 个，阅读记录 ' + Object.keys(nextReading.records).length + ' 篇。';
  } catch (error) {
    element('record-status').textContent = error instanceof SyntaxError ? '无法读取这份 JSON 备份。' : error.message;
  }
});

const offlineStatus = element('offline-status');
const audioButton = element('audio-download');
function askWorker(action) {
  const worker = navigator.serviceWorker.controller;
  if (!worker) return;
  const channel = new MessageChannel();
  channel.port1.onmessage = ({ data: result }) => {
    if (result.error) {
      audioJob = false;
      audioButton.disabled = false;
      offlineStatus.textContent = '题库和词库可离线使用。发音下载中断，联网后可继续。';
    } else if (result.count === result.total) {
      audioJob = false;
      audioButton.disabled = true;
      audioButton.textContent = '发音已下载';
      offlineStatus.textContent = '题库、词库和发音均可离线使用。';
    } else {
      offlineStatus.textContent = audioJob ? '正在下载发音 ' + result.count + ' / ' + result.total :
        '题库和词库可离线使用。全部发音约 81 MB。';
      audioButton.disabled = audioJob;
    }
    if (result.error || action === 'status' || result.count === result.total) channel.port1.close();
  };
  worker.postMessage(action, [channel.port2]);
}
audioButton.addEventListener('click', () => {
  audioJob = true;
  audioButton.disabled = true;
  askWorker('download-audio');
});
select(mode);
applyTheme();
loadStudy();
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('controllerchange', () => askWorker('status'));
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(() => askWorker('status')).catch(() => {
    offlineStatus.textContent = '离线资源准备失败。请联网刷新后重试。';
  });
} else {
  offlineStatus.textContent = '请用 Safari 通过 HTTPS 打开，才能准备离线资源。';
}
