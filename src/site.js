// Busca, galeria, avaliações e copiar link
const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)];
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const q = new URLSearchParams(location.search), lista = $('#lista');
if (lista && ['s', 'location', 'cat'].some(k => q.get(k))) {
  const f = $('.busca');
  for (const k of ['s', 'location', 'cat']) f.elements[k].value = q.get(k) || '';
  const palavras = norm(q.get('s') || '').split(/[\s#]+/).filter(Boolean)
    .map(p => p.length > 5 ? p.replace(/(as|os|a|o|s)$/, '') : p.length > 4 ? p.replace(/s$/, '') : p); // veterinária também acha veterinário; bolos, bolo
  const local = norm(q.get('location') || '').split(/[\s,]+/).filter(Boolean);
  const cat = q.get('cat') || '';
  fetch('/busca.json').then(r => r.json()).then(ads => {
    const ok = new Set(ads.filter(a => palavras.every(p => a.t.includes(p)) && local.every(p => a.l.includes(p))
      && (!cat || a.c.some(c => c === cat || c.startsWith(cat + '/')))).map(a => a.s));
    $$('.card', lista).forEach(c => c.hidden = !ok.has(c.dataset.slug));
    $('h1', lista).textContent = ok.size === 1 ? '1 anúncio encontrado' : `${ok.size} anúncios encontrados`;
    $('.vazio', lista).hidden = ok.size > 0;
    // para /stats/: a categoria escolhida ou, na busca por palavra, a que tem mais resultados. As palavras não são enviadas
    const conta = {};
    if (palavras.length) for (const a of ads) if (ok.has(a.s)) conta[a.c[0]] = (conta[a.c[0]] || 0) + 1;
    window.buscaCat = cat || Object.keys(conta).sort((a, b) => conta[b] - conta[a])[0];
    if (window.buscaCat) dispatchEvent(new Event('buscacat'));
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

// Avaliações: nota média nos cartões e no anúncio, lista das aprovadas e envio
const cria = (tag, classe, texto = '') => Object.assign(document.createElement(tag), { className: classe, textContent: texto });
const virgula = n => n.toFixed(1).replace('.', ',');
const quantas = n => n === 1 ? '1 avaliação' : `${n} avaliações`;
const estrelas = n => { const s = cria('span', 'nota', '★★★★★'); s.style.setProperty('--n', `${n * 20}%`); s.setAttribute('role', 'img'); s.setAttribute('aria-label', `${String(n).replace('.', ',')} de 5 estrelas`); return s; };
const posta = async (url, dados) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(dados)) f.append(k, v);
  const r = await fetch(url, { method: 'POST', body: f });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.erro || 'Não foi possível enviar agora. Tente de novo em alguns minutos.');
  return j;
};
const cartoes = $$('.card'), ordem = $('.ordem');
let notas = {}; // nome do arquivo => [média, quantidade]
// Ordem dos anúncios na categoria. Empate: na pontuação, quem tem mais avaliações e depois mais comentários; no resto, a ordem em que vieram na página
const ordena = () => {
  const por = $('select', ordem).value;
  const dados = new Map(cartoes.map(c => { const [media, n] = notas[c.dataset.slug] || [0, 0]; return [c, { media, n, total: +c.dataset.comentarios + n, nome: $('h3', c).textContent }]; }));
  $('.grade').append(...[...cartoes].sort((x, y) => {
    const a = dados.get(x), b = dados.get(y);
    return por === 'nome' ? a.nome.localeCompare(b.nome, 'pt-BR') : (por === 'nota' && (b.media - a.media || b.n - a.n)) || b.total - a.total;
  }));
};
if (ordem && (!lista || q.get('cat'))) {
  const s = $('select', ordem);
  ordem.hidden = false;
  s.value = q.get('ordem') || 'comentarios';
  if (!s.value) s.value = 'comentarios';
  ordena();
  s.onchange = () => {
    // no endereço, para a escolha continuar valendo ao voltar de um anúncio
    const u = new URL(location.href);
    u.searchParams.set('ordem', s.value); history.replaceState(null, '', u);
    ordena();
  };
}
if (cartoes.length) fetch('/avaliar/').then(r => r.ok ? r.json() : {}).then(m => { notas = m; if (ordem && !ordem.hidden) ordena(); cartoes.forEach(c => {
  const [media, n] = m[c.dataset.slug] || [];
  if (!n) return;
  const p = cria('p', 'media');
  p.append(estrelas(media), ` ${virgula(media)} (${n})`);
  $('h3', c).after(p);
}); }).catch(() => {});

const avs = $('#avaliacoes');
if (avs) {
  // depois do load, para a visita de agora (beacon.js) já estar na conta
  addEventListener('load', () => setTimeout(() => fetch(`/stats/vistos.php?ad=${avs.dataset.ad}`).then(r => r.json()).then(({ n }) => {
    if (n) $('.vistos').textContent = n === 1 ? '1 visitante viu este anúncio' : `${n.toLocaleString('pt-BR')} visitantes viram este anúncio`;
  }).catch(() => {}), 400));
  fetch(`/avaliar/?ad=${avs.dataset.ad}`).then(r => r.ok ? r.json() : []).then(l => {
    if (!l.length) return;
    const media = l.reduce((s, a) => s + a.nota, 0) / l.length, r = $('.resumo', avs), total = cria('div', 'total'), barras = cria('div', 'barras');
    total.append(cria('strong', '', virgula(media)), estrelas(+media.toFixed(1)), cria('span', '', quantas(l.length)));
    for (let n = 5; n; n--) {
      const q = l.filter(a => a.nota === n).length, b = cria('span', 'barra');
      b.style.setProperty('--n', `${100 * q / l.length}%`); b.setAttribute('role', 'img'); b.setAttribute('aria-label', `${n} estrelas: ${q}`);
      barras.append(cria('span', '', n), b, cria('span', '', q));
    }
    r.replaceChildren(barras, total); r.hidden = false; $('.chama strong', avs).textContent = 'Avalie e comente';
    $('#lista-avaliacoes').prepend(...l.map(a => {
      const li = cria('li', ''), quem = cria('p', 'quem'), p = cria('p', 'dada'), t = cria('time', '', a.data.split('-').reverse().join('/'));
      const av = cria('span', `avatar c${[...a.nome].reduce((s, l) => s + l.codePointAt(0), 0) % 6}`, [...a.nome][0].toUpperCase());
      av.setAttribute('aria-hidden', 'true'); t.dateTime = a.data;
      quem.append(av, cria('strong', '', a.nome)); p.append(estrelas(a.nota), t);
      li.append(quem, p, cria('p', 'escrito', a.texto));
      if (a.resposta) {
        const d = cria('div', 'resposta'), q = cria('p', 'quem'), dt = cria('time', '', a.resposta.data.split('-').reverse().join('/'));
        dt.dateTime = a.resposta.data;
        q.append(cria('strong', '', 'Resposta do anunciante'), dt); d.append(q, cria('p', 'escrito', a.resposta.texto)); li.append(d);
      }
      return li;
    }));
    const h = $('.perfil .media a');
    h.href = '#avaliacoes'; h.replaceChildren(estrelas(+media.toFixed(1)), ` ${virgula(media)} · ${quantas(l.length)}`);
  }).catch(() => {});

  const chama = $('#avaliar'), janela = $('.avalia', avs), f = $('form', janela), estado = $('.estado', f), b = $('.botao:not(.claro)', f);
  const palavra = () => { $('.palavra', f).textContent = $('[name=nota]:checked', f)?.dataset.t || ''; };
  $$('button', chama).forEach(e => e.onclick = () => { f.elements.nota.value = e.value; palavra(); janela.showModal(); f.elements.nome.focus(); });
  $('[data-fechar]', f).onclick = () => janela.close();
  f.addEventListener('input', () => { estado.textContent = ''; palavra(); });
  f.addEventListener('submit', async e => {
    e.preventDefault();
    if (b.disabled) return;
    estado.classList.add('erro'); estado.textContent = '';
    if (!f.elements.nota.value) { estado.textContent = 'Escolha de 1 a 5 estrelas.'; f.elements.nota[0].focus(); return; }
    if (!f.reportValidity()) return;
    b.disabled = true;
    try {
      const r = await posta('/avaliar/', { ...Object.fromEntries(new FormData(f)), ad: avs.dataset.ad });
      const ok = cria('div', 'aviso'); ok.tabIndex = -1; ok.setAttribute('role', 'status');
      janela.close();
      ok.append(...r.confirmar
        ? [cria('h3', '', 'Falta confirmar no seu e-mail'), cria('p', '', `Enviamos um link para ${f.elements.email.value.trim()}. Abra o e-mail e confirme em até 7 dias para a avaliação chegar ao Alex. Se não encontrar, olhe a caixa de spam.`)]
        : [cria('h3', '', 'Avaliação recebida'), cria('p', '', 'Obrigado! Ela aparece aqui depois que o Alex aprovar.')]);
      chama.replaceWith(ok); ok.focus();
    } catch (x) {
      estado.textContent = x instanceof TypeError ? 'Sem conexão. Confira a internet e tente de novo.' : x.message;
      b.disabled = false;
    }
  });
}
$$('[data-copiar]').forEach(b => b.onclick = async () => {
  try { await navigator.clipboard.writeText(b.dataset.copiar); b.textContent = 'Link copiado'; } catch { b.textContent = b.dataset.copiar; }
});

// Formulário "Como anunciar aqui": manda os dados e depois um arquivo de cada vez
const pedido = $('#pedido');
if (pedido) {
  const estado = $('.estado', pedido), botao = $('.botao', pedido), MB = 1048576;
  let enviando = false, aberto = null; // aberto: envio já criado, para continuar de onde parou
  addEventListener('beforeunload', e => { if (enviando) e.preventDefault(); });
  pedido.addEventListener('input', () => { if (!enviando) aberto = null; });
  const manda = dados => posta('/envio/', dados);
  pedido.addEventListener('submit', async e => {
    e.preventDefault();
    if (enviando || !pedido.reportValidity()) return;
    const logo = [...pedido.elements.logo.files], midias = [...pedido.elements.midias.files];
    const videos = midias.filter(f => f.type.startsWith('video/')).length;
    const grande = [...logo, ...midias].find(f => f.size > (f.type.startsWith('video/') ? 80 : 15) * MB);
    const erro = videos > 3 ? 'Escolha no máximo 3 vídeos.' : midias.length - videos > 12 ? 'Escolha no máximo 12 fotos.'
      : grande ? `O arquivo "${grande.name}" é grande demais.` : '';
    estado.classList.toggle('erro', !!erro); estado.textContent = erro;
    if (erro) return;
    enviando = true; botao.disabled = true;
    try {
      estado.textContent = 'Enviando os dados…';
      const texto = Object.fromEntries([...new FormData(pedido)].filter(([, v]) => typeof v === 'string'));
      aberto ??= { ...await manda({ ...texto, acao: 'criar' }), feitos: 0 };
      const fila = [...logo.map(f => [f, 'logo']), ...midias.map(f => [f, 'midia'])], { id, chave } = aberto;
      for (; aberto.feitos < fila.length; aberto.feitos++) {
        const [arquivo, tipo] = fila[aberto.feitos];
        estado.textContent = `Enviando arquivo ${aberto.feitos + 1} de ${fila.length}. Não feche esta página.`;
        await manda({ acao: 'arquivo', id, chave, tipo, arquivo }).catch(x => { throw x instanceof TypeError ? x : new Error(`${arquivo.name}: ${x.message}`); });
      }
      await manda({ acao: 'concluir', id, chave });
      const ok = document.createElement('div');
      ok.className = 'aviso'; ok.tabIndex = -1; ok.setAttribute('role', 'status');
      ok.innerHTML = '<h2>Pedido recebido</h2><p>Obrigado! O Alex vai avaliar, levando em conta a opinião dos moradores que já receberam o seu serviço. A publicação depende dessa decisão.</p>';
      pedido.replaceWith(ok); ok.focus();
    } catch (x) {
      estado.classList.add('erro');
      estado.textContent = x instanceof TypeError ? 'Sem conexão. Confira a internet e toque em enviar de novo.' : x.message;
      botao.disabled = false;
    }
    enviando = false;
  });
}
