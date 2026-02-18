// Content script: extract rendered chat from proven Lindy container and send blobs to background for download.
(() => {
  if (window.__LINDY_EXTRACTOR_INSTALLED__) return;
  window.__LINDY_EXTRACTOR_INSTALLED__ = true;

  const clean = s => String(s || "").replace(/\u00A0/g, " ").trim();
  const isBullet = l => l === "•" || l === "·" || /^•\s*$/.test(l);
  const dtHeader =
    /^(?:rendered\s+)?(?:Today|Yesterday|\w{3,9}(?:,)?\s+\w{3,9}\s+\d{1,2}(?:st|nd|rd|th)?|\w{3,9}\s+\d{1,2}(?:st|nd|rd|th)?(?:,\s*\d{4})?|\d{4}-\d{2}-\d{2})(?:\s+at)?\s+\d{1,2}:\d{2}\s*(AM|PM)?$/i;
  const isBlockHeader = l => /^(Make phone call|Lindy Phone|Call Summary:?|Call Ended|Full Transcript|Transcript)$/i.test(l);
  const isNoise = l => /^0:\d{2}\s*\/\s*0:\d{2}$/.test(l); // audio scrubber UI
  const isClock = l => /^\d{1,2}:\d{2}:\d{2}$/.test(l);
  const isAuthor = l => /^(User|Lindy)$/i.test(l);

  function getContainer() {
    const r = document.querySelector('#lindy-root');
    if (r) {
      let el = r.querySelector('div.h-full');
      el = el?.querySelector('div.relative.size-full') || el;
      el = el?.querySelector('div.relative.flex') || el;
      el = el?.querySelector('div.size-full') || el;
      if (el) return el;
    }
    // Fall back to main region or body
    return document.querySelector('[role="main"], main') || document.body;
  }

  function slugify(s, limit=60) {
    const x = clean(s).toLowerCase()
      .replace(/[\s\|/\\]+/g, '-')
      .replace(/[^a-z0-9\-_.]+/g, '')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
    return x.slice(0, limit) || 'chat';
  }

  function nowStamp() { return new Date().toISOString().replace(/[:.]/g, '-'); }

  function segment(raw) {
    const lines = raw.split(/\r?\n/).map(clean).filter(Boolean);
    const messages = [];
    let pendingHeaderTs = "";
    let current = { timestamp: "", text: [], turns: [] };
    let firstHeaderSeen = "";

    const flush = () => {
      const bodyLines = current.text.filter(l => !isNoise(l));
      const body = clean(bodyLines.join("\n").replace(/\n{3,}/g, "\n\n"));
      const out = {};
      if (current.timestamp) out.timestamp = current.timestamp;
      if (body) out.text = body;
      if (current.turns.length) out.turns = current.turns;
      if (out.text || out.turns) messages.push(out);
      current = { timestamp: "", text: [], turns: [] };
    };

    for (let i = 0; i < lines.length; i++) {
      const L = lines[i];

      if (dtHeader.test(L)) {
        if (!firstHeaderSeen) firstHeaderSeen = L;
        if (current.text.length || current.turns.length) flush();
        pendingHeaderTs = L;
        continue;
      }

      if (isBullet(L) || isBlockHeader(L)) { flush(); continue; }

      if (/^Condition$/i.test(L)) {
        if (current.text.length || current.turns.length) flush();
        const nxt = lines[i + 1] || "";
        messages.push({ timestamp: pendingHeaderTs || current.timestamp || "", text: `Condition\n${clean(nxt)}` });
        i += nxt ? 1 : 0;
        continue;
      }

      if (isClock(L) && isAuthor(lines[i + 1] || "")) {
        if (current.text.length) flush();
        if (!current.timestamp && pendingHeaderTs) { current.timestamp = pendingHeaderTs; pendingHeaderTs = ""; }
        let j = i;
        while (j < lines.length && isClock(lines[j]) && isAuthor(lines[j + 1] || "")) {
          const time = lines[j];
          const author = lines[j + 1];
          j += 2;
          const chunk = [];
          while (
            j < lines.length &&
            !isBullet(lines[j]) &&
            !isBlockHeader(lines[j]) &&
            !/^Condition$/i.test(lines[j]) &&
            !dtHeader.test(lines[j]) &&
            !(isClock(lines[j]) && isAuthor(lines[j + 1] || ""))
          ) {
            if (!isNoise(lines[j])) chunk.push(lines[j]);
            j++;
          }
          const text = clean(chunk.join("\n"));
          if (text) current.turns.push({ time, author, text });
        }
        i = j - 1;
        flush();
        continue;
      }

      if (!current.timestamp && pendingHeaderTs) { current.timestamp = pendingHeaderTs; pendingHeaderTs = ""; }
      current.text.push(L);
    }
    if (current.text.length || current.turns.length) flush();

    return { messages, firstHeaderSeen };
  }

  // Expose a trigger so background/popup can call it
  window.__LINDY_EXTRACTOR_RUN__ = () => {
    try {
      const container = getContainer();
      const raw = clean(container?.innerText || "");
      const { messages, firstHeaderSeen } = segment(raw);
      const title = document.title || "Lindy Chat";
      const slug = slugify(title);
      const msgCount = messages.length;
      const tsPart = firstHeaderSeen ? slugify(firstHeaderSeen, 40) : nowStamp();

      const convo = {
        title,
        url: location.href,
        exported_at: new Date().toISOString(),
        message_count: msgCount,
        messages
      };

      // filenames: include title slug, first header/timestamp, and message count
      const base = `lindy-chat_${slug}_${tsPart}_m${msgCount}`;
      const jsonName = `${base}.json`;
      const txtName = `${base}_raw.txt`;

      const jsonBlobUrl = URL.createObjectURL(new Blob([JSON.stringify(convo, null, 2)], { type: 'application/json' }));
      const txtBlobUrl = URL.createObjectURL(new Blob([raw], { type: 'text/plain' }));

      chrome.runtime.sendMessage({
        type: 'LINDY_EXTRACT_RESULT',
        payload: { jsonBlob: jsonBlobUrl, txtBlob: txtBlobUrl, jsonName, txtName }
      }, () => {
        // Revoke later; Chrome downloads will grab them immediately.
        setTimeout(() => { URL.revokeObjectURL(jsonBlobUrl); URL.revokeObjectURL(txtBlobUrl); }, 5000);
      });
    } catch (e) {
      console.error('Extractor error:', e);
      alert('Lindy Chat Extractor error: ' + (e?.message || e));
    }
  };
})();