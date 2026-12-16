import {textStyle} from './pageText.js';

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);

// keep exported text safe even when opened outside the app
const renderText = (text, style) => {
  const s = textStyle(style ?? {});
  return `<span style="font-family:${s.fontFamily};font-size:${s.fontSize}px;color:${s.color};font-weight:${s.bold ? 'bold' : 'normal'};font-style:${s.italic ? 'italic' : 'normal'}">${escapeHtml(text)}</span>`;
};

const renderElement = (element) => {
  if (element.type === 'text') {
    const runs = element.runs;
    const text = Array.isArray(runs) && runs.length && runs.map(r => r.text).join('') === element.content
      ? runs.map(r => renderText(r.text, r)).join('') : renderText(element.content, element.style);
    return `<div class="entry-text">${text}</div>`;
  }
  if (['image', 'drawing'].includes(element.type) && typeof element.content === 'string' &&
      /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(element.content)) {
    return `<img src="${escapeHtml(element.content)}" alt="${escapeHtml(element.alt || (element.type === 'drawing' ? 'Drawing' : 'Journal image'))}">`;
  }
  return '';
};

export const makeJournalBackup = (journal, pages) => ({
  formatVersion: 1,
  exportedAt: new Date().toISOString(),
  journal: {
    title: journal.title,
    description: journal.description,
    createdAt: journal.createdAt,
    tags: (journal.tags ?? []).map(tag => tag.name),
    pages: pages.map(page => ({
      title: page.title, createdAt: page.createdAt, updatedAt: page.updatedAt,
      elements: (page.elements ?? []).map(({type, content, style, runs, alt}) => ({type, content, style, runs, alt}))
    }))
  }
});

export const renderJournalExport = ({journal}) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${escapeHtml(journal.title)}</title>
<style>body{background:#fbf6ef;color:#341f22;font:16px/1.6 system-ui,sans-serif;max-width:55rem;margin:auto;padding:2rem;overflow-wrap:anywhere}h1,h2{font-family:Georgia,serif;color:#6a1025}article{border-top:1px solid #dfcec5;padding:1rem 0}.entry-text,.description{white-space:pre-wrap}img{display:block;max-width:100%;height:auto;margin:1rem 0}</style></head>
<body><main><h1>${escapeHtml(journal.title)}</h1><p class="description">${escapeHtml(journal.description)}</p>
<p>Created: ${escapeHtml(journal.createdAt instanceof Date ? journal.createdAt.toISOString().slice(0,10) : journal.createdAt)}</p>
<p>Tags: ${escapeHtml(journal.tags.join(', '))}</p>
${journal.pages.map(page => `<article><h2>${escapeHtml(page.title)}</h2>${(page.elements ?? []).map(renderElement).join('')}</article>`).join('\n') || '<p>This journal has no pages yet.</p>'}
</main></body></html>`;
