import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs';
const blocks = Array.from(document.querySelectorAll('pre.mermaid'));
blocks.forEach((b) => { b.dataset.src = b.textContent; });
async function render() {
  const dark = window.Academy.theme() === 'dark';
  mermaid.initialize({ startOnLoad: false, theme: dark ? 'dark' : 'default', securityLevel: 'strict', fontFamily: 'system-ui, Segoe UI, sans-serif', flowchart: { curve: 'basis' } });
  blocks.forEach((b) => { b.removeAttribute('data-processed'); b.innerHTML = ''; b.textContent = b.dataset.src; });
  try { await mermaid.run({ nodes: blocks }); } catch (e) { console.warn('Mermaid', e); }
}
render();
window.Academy.onTheme(render);
