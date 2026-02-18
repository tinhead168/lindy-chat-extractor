const run = async (mode) => {
  await chrome.runtime.sendMessage({ type: 'LINDY_SET_MODE', mode });
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;
  await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content/extractor.js'] });
  await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => { window.__LINDY_EXTRACTOR_RUN__ && window.__LINDY_EXTRACTOR_RUN__(); } });
  window.close();
};
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('marvin').addEventListener('click', () => run('json'));
  document.getElementById('ethan').addEventListener('click', () => run('txt'));
});