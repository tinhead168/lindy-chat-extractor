let MODE = null;
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === 'LINDY_SET_MODE') { MODE = msg.mode || null; sendResponse({ ok: true }); return; }
  if (msg?.type === 'LINDY_EXTRACT_RESULT') {
    const { jsonBlob, txtBlob, jsonName, txtName } = msg.payload || {};
    try {
      if (!MODE || MODE === 'json') { if (jsonBlob && jsonName) chrome.downloads.download({ url: jsonBlob, filename: jsonName, saveAs: false }); }
      if (!MODE || MODE === 'txt')  { if (txtBlob && txtName)  chrome.downloads.download({ url: txtBlob,  filename: txtName,  saveAs: false }); }
    } finally { MODE = null; }
    sendResponse({ ok: true });
  }
});