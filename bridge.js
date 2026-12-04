'use strict';

window.rdBridge = new EventTarget();
window.rdBridge.postMessage = message => {
  if (parent !== window) parent.RD?.receive(window, message);
};
window.rdBridge.deliver = message => window.rdBridge.dispatchEvent(new MessageEvent('message', { data: message }));
function applyRdTheme(theme) {
  document.documentElement.dataset.theme = theme === 'light' ? 'light' : 'dark';
}
applyRdTheme(localStorage.getItem('rd-theme'));
window.rdBridge.addEventListener('message', event => {
  if (typeof event.data === 'string' && event.data.startsWith('rd:theme:')) applyRdTheme(event.data.slice(9));
});
