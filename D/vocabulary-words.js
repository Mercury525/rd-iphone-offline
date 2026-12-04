"use strict";
const rdVocabulary = (() => {
  const groupLabel = '小R生词';
  const additions = [];
  const index = new Map();
  let originalSize = 0;

  function normalize(value) {
    return value.normalize('NFKC').trim().toLowerCase().replace(/[‘’]/g, "'").replace(/[‐‑–—]/g, '-');
  }

  function isWord(value) {
    return /^[a-z]+(?:[-'][a-z]+)*$/.test(value);
  }

  function makeRecords(vocabulary, stored) {
    originalSize = vocabulary.rows.length;
    const rows = vocabulary.rows.map(([word, meaning, group], index) => ({ word, meaning, group, index }));
    for (const row of rows) index.set(normalize(row.word), row);
    if (Array.isArray(stored)) {
      for (const entry of stored) {
        if (!Array.isArray(entry) || typeof entry[0] !== 'string' || typeof entry[1] !== 'string') continue;
        const word = normalize(entry[0]);
        if (!isWord(word) || index.has(word) || !entry[1].trim()) continue;
        const row = { word, meaning: entry[1], group: vocabulary.groups.length, index: rows.length };
        additions.push([row.word, row.meaning]);
        rows.push(row);
        index.set(word, row);
      }
    }
    if (additions.length) vocabulary.groups.push(groupLabel);
    return rows;
  }

  function add(word, meaning) {
    let row = index.get(word);
    if (row && favorites.has(row.index)) return true;
    const created = !row;
    if (created) {
      const group = data.groups.indexOf(groupLabel);
      row = { word, meaning, group: group < 0 ? data.groups.length : group, index: records.length };
      additions.push([row.word, row.meaning]);
      records.push(row);
      index.set(word, row);
    }
    favorites.add(row.index);
    if (!persist()) {
      favorites.delete(row.index);
      if (created) {
        additions.pop();
        records.pop();
        index.delete(word);
      }
      return false;
    }
    if (created && row.group === data.groups.length) {
      data.groups.push(groupLabel);
      ui.frequency.add(new Option(groupLabel, row.group));
    }
    updateCounts();
    if (mode === 'favorites' || created || mode === 'all') render();
    return true;
  }

  function attach() {
    const bridge = window.rdBridge;
    const prefix = 'rd:word:';
    bridge.addEventListener('message', event => {
      if (typeof event.data !== 'string' || !event.data.startsWith(prefix)) return;
      const item = JSON.parse(event.data.slice(prefix.length));
      const word = typeof item.word === 'string' ? normalize(item.word) : '';
      const meaning = typeof item.meaning === 'string' ? item.meaning.trim().slice(0, 1600) : '';
      if (!isWord(word) || word.length > 80) return;
      const existing = index.get(word);
      const result = { request: item.request, saved: Boolean(existing && favorites.has(existing.index)) };
      if (item.action === 'add' && !result.saved) {
        result.saved = Boolean((existing || meaning) && add(word, meaning));
        result.failed = !result.saved;
      }
      bridge.postMessage('rd:word-result:' + JSON.stringify(result));
    });
  }

  function speak(word, status) {
    const voice = speechSynthesis.getVoices().find(candidate => candidate.localService && candidate.lang === 'en-US');
    if (!voice) {
      status.textContent = '此设备暂无可用的离线美式语音。';
      return;
    }
    const utterance = new SpeechSynthesisUtterance(word);
    utterance.voice = voice;
    utterance.lang = 'en-US';
    utterance.onerror = event => { if (event.error !== 'interrupted' && event.error !== 'canceled') status.textContent = '暂时无法播放 ' + word + ' 的发音'; };
    speechSynthesis.cancel();
    speechSynthesis.speak(utterance);
  }

  return { makeRecords, attach, speak, additions, isImported: row => row.index >= originalSize };
})();
