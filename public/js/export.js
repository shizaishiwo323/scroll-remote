// The "PowerPoint" button: saves the deck as a .pptx file, as it is shown now (language and web edits included). See pptx.js.
const TX = {zh: {go: '导出 PPT', busy: '导出中', bad: '导出失败，请重试'}, en: {go: 'PowerPoint', busy: 'Exporting', bad: 'Export failed, try again'}};
export function initExport(deck) {
  if (deck.MODE !== 'normal') return;
  const bar = document.querySelector('.topbar'), before = document.getElementById('bLang'); if (!bar) return;
  const b = Object.assign(document.createElement('button'), {id: 'bPptx', type: 'button', className: 'tbtn'}), t = () => TX[deck.lang] || TX.en; let busy = false;
  const label = () => { if (!busy) b.textContent = t().go; }; bar.insertBefore(b, before); deck.onLang(label); label();
  b.onclick = async () => {
    if (busy) return; busy = b.disabled = true; let failed = false;
    try {
      const {exportPptx} = await import('./pptx.js'), r = await exportPptx(deck, {onProgress: (k, n) => { b.textContent = `${t().busy} ${k} / ${n}`; }});
      const a = Object.assign(document.createElement('a'), {href: URL.createObjectURL(r.blob), download: r.name}); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    } catch (e) { console.error('export', e); failed = true; }
    busy = b.disabled = false; label(); if (failed) { b.textContent = t().bad; setTimeout(label, 4000); }
  };
}
