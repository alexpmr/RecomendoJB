// Busca, galeria, comentários por e-mail e copiar link
const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)];
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const q = new URLSearchParams(location.search), lista = $('#lista');
if (lista && ['s', 'location', 'cat'].some(k => q.get(k))) {
  const f = $('.busca');
  for (const k of ['s', 'location', 'cat']) f.elements[k].value = q.get(k) || '';
  const palavras = norm(q.get('s') || '').split(/\s+/).filter(Boolean)
    .map(p => p.length > 5 ? p.replace(/(as|os|a|o|s)$/, '') : p); // veterinária também acha veterinário
  const local = norm(q.get('location') || '').split(/[\s,]+/).filter(Boolean);
  const cat = q.get('cat') || '';
  fetch('/busca.json').then(r => r.json()).then(ads => {
    const ok = new Set(ads.filter(a => palavras.every(p => a.t.includes(p)) && local.every(p => a.l.includes(p))
      && (!cat || a.c.some(c => c === cat || c.startsWith(cat + '/')))).map(a => a.s));
    $$('.card', lista).forEach(c => c.hidden = !ok.has(c.dataset.slug));
    $('h1', lista).textContent = ok.size === 1 ? '1 anúncio encontrado' : `${ok.size} anúncios encontrados`;
    $('.vazio', lista).hidden = ok.size > 0;
  });
}

const fotos = $$('.texto img').filter(f => !f.closest('a'));
if (fotos.length && window.HTMLDialogElement) {
  const d = document.createElement('dialog');
  d.className = 'zoom';
  d.innerHTML = '<img alt=""><button class="ant" aria-label="Foto anterior">‹</button><button class="prox" aria-label="Próxima foto">›</button><button class="fechar" aria-label="Fechar">×</button>';
  document.body.append(d);
  let i = 0;
  const ver = n => { i = (n + fotos.length) % fotos.length; $('img', d).src = fotos[i].src; $('img', d).alt = fotos[i].alt; };
  fotos.forEach((f, n) => {
    f.tabIndex = 0; f.setAttribute('role', 'button');
    if (!f.alt) f.setAttribute('aria-label', `Ampliar foto ${n + 1}`);
    f.onclick = () => { ver(n); d.showModal(); };
    f.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f.onclick(); } };
  });
  $('.ant', d).onclick = () => ver(i - 1);
  $('.prox', d).onclick = () => ver(i + 1);
  $('.fechar', d).onclick = () => d.close();
  d.onclick = e => { if (e.target === d) d.close(); };
  d.onkeydown = e => { if (e.key === 'ArrowLeft') ver(i - 1); if (e.key === 'ArrowRight') ver(i + 1); };
}

$('.comentar')?.addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target, c = encodeURIComponent;
  location.href = `mailto:${f.dataset.para}?subject=${c('Comentário: ' + f.dataset.anuncio)}&body=${c(`Anúncio: ${f.dataset.url}\nNome: ${f.elements.nome.value}\n\n${f.elements.texto.value}`)}`;
});
$$('[data-copiar]').forEach(b => b.onclick = async () => {
  try { await navigator.clipboard.writeText(b.dataset.copiar); b.textContent = 'Link copiado'; } catch { b.textContent = b.dataset.copiar; }
});
