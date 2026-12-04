"use strict";
(() => {
  const bridge = window.rdBridge;
  const star = document.getElementById('rd-save-word');
  const feedback = document.getElementById('rd-word-feedback');
  let selected;
  let request = 0;
  let busy = false;
  let saved = false;

  function showState() {
    star.textContent = saved ? '★' : '☆';
    star.disabled = saved || busy || !selected;
    star.classList.toggle('saved', saved);
    star.title = saved ? '已在小D记忆词中' : '加入小D记忆词';
    star.setAttribute('aria-label', star.title);
  }

  function send(action) {
    request += 1;
    bridge.postMessage('rd:word:' + JSON.stringify({ ...selected, action, request }));
  }

  function checkWord() {
    if (!selected) return;
    busy = true;
    saved = false;
    feedback.textContent = '';
    showState();
    send('check');
  }

  window.addEventListener('rd:word-shown', event => { selected = event.detail; checkWord(); });
  star.addEventListener('click', () => {
    if (!selected || saved || busy) return;
    busy = true;
    feedback.textContent = '';
    showState();
    send('add');
  });

  bridge.addEventListener('message', event => {
    if (event.data === 'rd:memory:refresh') {
      if (document.getElementById('word-tip').matches(':popover-open')) checkWord();
      return;
    }
    if (event.data === 'rd:word:unavailable') {
      busy = false;
      feedback.textContent = '暂时无法连接小D。';
      showState();
      return;
    }
    const prefix = 'rd:word-result:';
    if (typeof event.data !== 'string' || !event.data.startsWith(prefix)) return;
    const result = JSON.parse(event.data.slice(prefix.length));
    if (result.request !== request) return;
    busy = false;
    saved = result.saved;
    if (result.failed) feedback.textContent = '暂时无法保存，请再点一次。';
    showState();
  });

  showState();
})();
