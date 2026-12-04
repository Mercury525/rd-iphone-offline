"use strict";

const ids = ['year', 'units', 'year-progress', 'year-bar', 'unit-title', 'unit-meta', 'passage', 'article', 'focus', 'complete',
  'panes', 'practice', 'questions', 'questions-tab', 'notes-tab', 'notes', 'note', 'answered', 'previous', 'next', 'unit-position',
  'grade-bar', 'grade-summary', 'submit', 'away', 'word-tip', 'tip-word', 'tip-meaning'];
const ui = Object.fromEntries(ids.map(id => [id, document.getElementById(id)]));
const years = Object.keys(examLibrary).reverse();
const units = years.flatMap(year => examLibrary[year]);
const storageKey = 'xiaoyue-learning-v1';
const letters = ['A', 'B', 'C', 'D'];
let saved = {};
try { saved = JSON.parse(localStorage.getItem(storageKey)) || {}; } catch {}
const records = saved.records || {};
let year = years.includes(saved.year) ? saved.year : years[0];
const firstReading = item => examLibrary[item].find(unit => unit.kind === 'reading');
let current = examLibrary[year].find(unit => unit.id === saved.unit) || firstReading(year);
let focused = saved.focus === true;
let away = saved.away === true;
let notesOpen = false;
let scrollTimer;
let tipAnchor;

function record() {
  return records[current.id] ??= { choices: {}, note: '', done: false, scroll: 0 };
}

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ year, unit: current.id, focus: focused, away, records }));
  } catch {}
}

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function updateStatus() {
  const yearly = examLibrary[year];
  const done = yearly.filter(unit => records[unit.id]?.done).length;
  ui['year-progress'].textContent = '已学完 ' + done + ' / ' + yearly.length + ' 篇';
  ui['year-bar'].max = yearly.length;
  ui['year-bar'].value = done;
  ui['year-bar'].setAttribute('aria-label', year + '年学习进度');
  ui.answered.textContent = '已选 ' + Object.keys(record().choices).length + ' / ' + current.questions.length;
  ui.complete.setAttribute('aria-pressed', String(record().done));
  ui.complete.textContent = record().done ? '已学完' : '标记学完';
  for (const button of ui.units.querySelectorAll('button')) {
    const progress = records[button.dataset.unit];
    button.querySelector('.unit-state').textContent = progress?.submitted ? '已批改' : progress?.done ? '✓ 已学' :
      Object.keys(progress?.choices || {}).length ? '练习中' : '';
  }
}

function renderNav() {
  ui.year.value = year;
  ui.units.replaceChildren(...examLibrary[year].map(unit => {
    const button = node('button', '', unit.label);
    button.type = 'button';
    button.dataset.unit = unit.id;
    button.setAttribute('aria-pressed', String(unit === current));
    button.append(node('span', 'unit-state'));
    button.addEventListener('click', () => openUnit(unit));
    return button;
  }));
}

function setPracticeTab(showNotes) {
  notesOpen = showNotes;
  ui.notes.hidden = showNotes === false;
  ui.questions.hidden = showNotes;
  ui['grade-bar'].hidden = showNotes;
  ui['notes-tab'].setAttribute('aria-pressed', String(showNotes));
  ui['questions-tab'].setAttribute('aria-pressed', String(!showNotes));
  ui.practice.scrollTop = 0;
}

function applyFocus() {
  ui.panes.classList.toggle('focus-mode', focused);
  ui.practice.hidden = focused;
  ui.focus.setAttribute('aria-pressed', String(focused));
  ui.focus.textContent = focused ? '退出专注' : '专注阅读';
}

function applyAway() {
  ui.away.setAttribute('aria-pressed', String(away));
  window.rdBridge?.postMessage(away ? 'away:on' : 'away:off');
}

function jumpToQuestion(number) {
  if (focused) {
    focused = false;
    applyFocus();
    save();
  }
  if (notesOpen) setPracticeTab(false);
  const target = document.getElementById('question-' + number);
  target.scrollIntoView({ block: 'nearest' });
  const option = target.querySelector('input:checked:not(:disabled)') || target.querySelector('input:not(:disabled)');
  (option || target).focus({ preventScroll: true });
}

function renderParagraph(text, index) {
  const paragraph = node('p');
  paragraph.dataset.paragraph = 'P' + (index + 1);
  let start = 0;
  for (const match of text.matchAll(/__\s*(\d{1,2})\s*__|[a-z]+(?:['’-][a-z]+)*/gi)) {
    const word = match[0];
    const term = normalizeWord(word);
    if (!match[1] && (!tapWords.has(term) || word === word.toUpperCase())) continue;
    paragraph.append(text.slice(start, match.index));
    const button = node('button', match[1] ? 'blank' : 'vocab-word', match[1] || word);
    button.type = 'button';
    if (match[1]) {
      button.setAttribute('aria-label', '前往第 ' + match[1] + ' 题');
      button.addEventListener('click', () => jumpToQuestion(Number(match[1])));
    } else {
      button.setAttribute('aria-controls', 'word-tip');
      button.setAttribute('aria-label', '查看 ' + word + ' 的释义');
      button.addEventListener('click', () => showWord(button, term));
    }
    paragraph.append(button);
    start = match.index + match[0].length;
  }
  paragraph.append(text.slice(start));
  return paragraph;
}

function answerFor(question) {
  return referenceAnswers[year][question.number - 1];
}

function renderQuestion(question) {
  const field = node('fieldset', 'question');
  field.id = 'question-' + question.number;
  field.tabIndex = -1;
  field.append(node('legend', '', (current.kind === 'cloze' ? '第 ' + question.number + ' 空' : '第 ' + question.number + ' 题')));
  const selected = record().choices[question.number];
  const correct = record().submitted ? answerFor(question) : '';
  if (correct) field.dataset.result = selected === correct ? 'correct' : 'wrong';
  if (question.prompt) {
    const prompt = node('p', 'prompt', question.prompt);
    prompt.lang = 'en';
    field.append(prompt);
  }
  const options = node('div', current.kind === 'cloze' ? 'options cloze-options' : 'options');
  question.options.forEach((text, index) => {
    const letter = letters[index];
    const label = node('label', 'choice');
    const input = node('input');
    input.type = 'radio';
    input.name = field.id;
    input.value = letter;
    input.checked = selected === letter;
    input.disabled = Boolean(correct);
    input.addEventListener('change', () => {
      record().choices[question.number] = letter;
      if (ui['grade-summary'].classList.contains('notice')) {
        ui['grade-summary'].textContent = '';
        ui['grade-summary'].classList.remove('notice');
      }
      updateStatus();
      save();
    });
    const option = node('span', '', text);
    option.lang = 'en';
    label.append(input, node('span', 'choice-letter', letter), option);
    if (letter === correct) label.dataset.answer = 'correct';
    else if (correct && letter === selected) label.dataset.answer = 'wrong';
    options.append(label);
  });
  field.append(options);
  if (correct && selected !== correct) field.append(node('p', 'feedback', '参考答案 ' + correct));
  return field;
}

function renderQuestions() {
  const graded = record().submitted === true;
  ui.questions.replaceChildren(...current.questions.map(renderQuestion));
  ui.submit.textContent = graded ? '修改答案' : '提交';
  ui['grade-summary'].classList.remove('notice');
  if (!graded) {
    ui['grade-summary'].textContent = '';
    return;
  }
  const correct = current.questions.filter(question => record().choices[question.number] === answerFor(question)).length;
  const score = correct * (current.kind === 'cloze' ? 0.5 : 2);
  ui['grade-summary'].textContent = score + ' / 10 分 · 答对 ' + correct + ' / ' + current.questions.length;
}

function render() {
  const index = units.indexOf(current);
  ui['unit-meta'].textContent = year + ' 年 ' + (current.kind === 'cloze' ? '英语知识运用' : '阅读理解 Part A');
  ui['unit-title'].textContent = current.label;
  ui.previous.disabled = index === 0;
  ui.next.disabled = index === units.length - 1;
  ui['unit-position'].textContent = (examLibrary[year].indexOf(current) + 1) + ' / ' + examLibrary[year].length;
  const offset = record().scroll;
  renderNav();
  ui.article.replaceChildren(...current.paragraphs.map(renderParagraph));
  renderQuestions();
  ui.note.value = record().note;
  setPracticeTab(false);
  applyFocus();
  ui.passage.scrollTop = offset;
  updateStatus();
  save();
}

function openUnit(unit) {
  if (!unit || unit === current) return;
  closeWord();
  clearTimeout(scrollTimer);
  record().scroll = ui.passage.scrollTop;
  current = unit;
  year = unit.id.slice(0, 4);
  render();
}

for (const item of years) ui.year.add(new Option(item + ' 年', item));
ui.year.addEventListener('change', () => openUnit(firstReading(ui.year.value)));
ui.previous.addEventListener('click', () => openUnit(units[units.indexOf(current) - 1]));
ui.next.addEventListener('click', () => openUnit(units[units.indexOf(current) + 1]));
ui['questions-tab'].addEventListener('click', () => setPracticeTab(false));
ui['notes-tab'].addEventListener('click', () => setPracticeTab(true));
ui.submit.addEventListener('click', () => {
  const progress = record();
  const unanswered = current.questions.filter(question => !letters.includes(progress.choices[question.number]));
  if (!progress.submitted && unanswered.length) {
    ui['grade-summary'].textContent = '还有 ' + unanswered.length + ' 题未作答';
    ui['grade-summary'].classList.add('notice');
    jumpToQuestion(unanswered[0].number);
    return;
  }
  progress.submitted = !progress.submitted;
  renderQuestions();
  updateStatus();
  ui.practice.scrollTop = 0;
  save();
});
ui.note.addEventListener('input', () => { record().note = ui.note.value; save(); });
ui.complete.addEventListener('click', () => { record().done = !record().done; updateStatus(); save(); });
ui.focus.addEventListener('click', () => { focused = !focused; applyFocus(); save(); });
ui.away.addEventListener('click', () => { away = !away; applyAway(); save(); });
ui.passage.addEventListener('scroll', () => {
  closeWord();
  record().scroll = ui.passage.scrollTop;
  clearTimeout(scrollTimer);
  scrollTimer = setTimeout(save, 120);
}, { passive: true });
window.addEventListener('pagehide', save);

function normalizeWord(value) {
  return value.trim().toLowerCase().replaceAll('’', "'").replace(/^[^a-z]+|[^a-z]+$/g, '');
}

function closeWord() {
  if (ui['word-tip'].matches(':popover-open')) ui['word-tip'].hidePopover();
}

function showWord(button, term) {
  const tip = ui['word-tip'];
  const visible = tip.matches(':popover-open');
  if (visible && tipAnchor === button) {
    closeWord();
    return;
  }
  tipAnchor = button;
  ui['tip-word'].textContent = button.textContent;
  window.dispatchEvent(new CustomEvent('rd:word-shown', { detail: { word: term, meaning: definitions[term] } }));
  ui['tip-meaning'].textContent = definitions[term].split('\n').slice(0, 5).join('\n');
  if (!visible) tip.showPopover({ source: button });
  const target = button.getBoundingClientRect();
  const x = Math.max(8, Math.min(target.left, window.innerWidth - tip.offsetWidth - 8));
  const below = target.bottom + 7;
  const y = below + tip.offsetHeight <= window.innerHeight - 8 ? below :
    Math.max(8, target.top - tip.offsetHeight - 7);
  tip.style.left = x + 'px';
  tip.style.top = y + 'px';
}

window.addEventListener('resize', closeWord);

render();
applyAway();
