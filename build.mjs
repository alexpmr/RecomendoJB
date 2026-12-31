// Gera o site inteiro em dist/. Uso: node build.mjs   (não precisa instalar nada além do Node)
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const { endereco: SITE, lema: LEMA, email: EMAIL } = JSON.parse(fs.readFileSync('content/site.json', 'utf8'));
const OUT = 'dist';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const texto = h => h.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const corta = (s, n) => s.length <= n ? s : s.slice(0, n).replace(/\s+\S*$/, '') + '…';
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const dataBR = d => d.split('-').reverse().join('/');
const enc = encodeURIComponent;

// ---------- leitura e conferência do conteúdo ----------
const erros = [];
function ler(dir) {
  return fs.readdirSync(dir).filter(f => f.endsWith('.html')).map(f => {
    const m = fs.readFileSync(path.join(dir, f), 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
    if (!m) { erros.push(`${f}: falta o bloco de dados entre ---`); return null; }
    try { return { ...JSON.parse(m[1]), slug: f.slice(0, -5), corpo: m[2].trim().replace(/R\$ (?=\d)/g, 'R$\u00a0') }; }
    catch (e) { erros.push(`${f}: dados inválidos (${e.message})`); return null; }
  }).filter(Boolean);
}
const planos = l => (l || []).flatMap(c => [c, ...planos(c.respostas)]); // comentários e respostas numa lista só
const cats = JSON.parse(fs.readFileSync('content/categorias.json', 'utf8'));
const catPor = Object.fromEntries(cats.map(c => [c.slug, c]));
const todos = ler('content/anuncios');
// "inativo": true tira o anúncio do ar sem apagar os dados; o endereço dele leva à categoria
const ads = todos.filter(a => !a.inativo);
const paginas = ler('content/paginas');

for (const a of todos) {
  if (!a.titulo) erros.push(`${a.slug}: falta o título`);
  if (!/^\d{4}-\d\d-\d\d$/.test(a.data)) erros.push(`${a.slug}: data deve ser AAAA-MM-DD`);
  if (!a.categorias?.length) erros.push(`${a.slug}: falta a categoria`);
  for (const c of a.categorias ?? []) if (!catPor[c]) erros.push(`${a.slug}: categoria inexistente "${c}"`);
  for (const [, u] of `src="${a.capa || ''}" ${a.corpo}`.matchAll(/(?:src|href)="(\/media\/[^"]+)"/g))
    if (!fs.existsSync('public' + decodeURI(u))) erros.push(`${a.slug}: arquivo não encontrado ${u}`);
}
const pastas = cats.map(c => c.slug.split('/').pop());
pastas.forEach((p, i) => {
  if (pastas.indexOf(p) !== i) erros.push(`categorias.json: "${p}" aparece em duas categorias, e o endereço dos anúncios ficaria ambíguo`);
  if (fs.existsSync('public/' + p) || ['ad', 'cat', 'tag', 'author', 'sobre-este-site', 'anuncios-mais-recentes', 'categories', 'blog', 'create-listing', 'chatbot'].includes(p)) erros.push(`categorias.json: "${p}" é um nome reservado do site`);
});
for (const a of todos) if (!/^[a-z0-9-]+$/.test(a.slug)) erros.push(`${a.slug}: use só letras minúsculas sem acento, números e hífen no nome do arquivo`);
if (erros.length) { console.error('Corrija antes de publicar:\n- ' + erros.join('\n- ')); process.exit(1); }
ads.sort((a, b) => b.data.localeCompare(a.data) || (b.id ?? 1e9) - (a.id ?? 1e9) || a.slug.localeCompare(b.slug));

// endereço do anúncio: /categoria-principal/nome/, só com a última parte da categoria
const pastaCat = c => c.split('/').pop();
const urlAd = a => `/${pastaCat(a.categorias[0])}/${a.slug}/`;
const naCat = s => ads.filter(a => a.categorias.some(c => c === s || c.startsWith(s + '/')));
// categoria sem anúncio no ar sai dos menus e das contagens até ter um
const vivas = cats.filter(c => naCat(c.slug).length);
const pais = vivas.filter(c => !c.slug.includes('/'));
const filhas = p => vivas.filter(c => c.slug.startsWith(p + '/'));

// ---------- contatos ----------
function telefones(s = '') {
  const r = [];
  if (s.replace(/\D/g, '').length > 13) s = s.replace(/\s-\s/g, '/');
  for (const parte of s.split(/[\/,;|a-zA-ZÀ-ÿ]+/)) {
    const d = parte.replace(/\D/g, '');
    for (let n of d.length >= 20 && d.length % 2 === 0 ? [d.slice(0, d.length / 2), d.slice(d.length / 2)] : [d]) {
      n = n.replace(/^0+/, '');
      if (n.length >= 12 && n.startsWith('55')) n = n.slice(2);
      if (n.length === 8 || n.length === 9) n = '61' + n;
      if (n.length === 10 && /[6-9]/.test(n[2])) n = n.slice(0, 2) + '9' + n.slice(2); // celular antigo, sem o 9
      if (n.length === 10 || n.length === 11) r.push(n);
    }
  }
  return [...new Set(r)].sort((a, b) => b.length - a.length); // celulares antes dos fixos
}
const fone = n => `(${n.slice(0, 2)}) ${n.slice(2, -4)}-${n.slice(-4)}`;
function instagram(v) {
  if (/^https?:/.test(v)) { const h = v.match(/instagram\.com\/([\w.]+)/); return { url: v, nome: h ? '@' + h[1] : 'Instagram' }; }
  const h = v.replace(/^@\s*/, '').trim();
  return /^[\w.]+$/.test(h) ? { url: `https://www.instagram.com/${h}`, nome: '@' + h } : { nome: v };
}
function link(v) {
  if (/^https?:/.test(v)) return `<a href="${esc(v)}" target="_blank" rel="noopener">${esc(v.replace(/^https?:\/\/(www\.)?/, '').split('?')[0].replace(/\/$/, ''))}</a>`;
  if (/^[\w-]+(\.[\w-]+)*\.(com|br|net|org)(\/\S*)?$/i.test(v)) return `<a href="https://${esc(v)}" target="_blank" rel="noopener">${esc(v)}</a>`;
  return esc(v);
}

// ---------- layout ----------
// o endereço muda junto com o arquivo, para o navegador de quem já visitou o site não usar a versão antiga
const versao = f => `/${f}?v=${createHash('sha256').update(fs.readFileSync('src/' + f)).digest('hex').slice(0, 10)}`;
const CSS = versao('style.css'), JS = versao('site.js');
function tamanho(f) { // largura e altura de um .webp
  const b = fs.readFileSync(f), k = b.toString('latin1', 12, 16);
  if (k === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  if (k === 'VP8L') { const n = b.readUInt32LE(21); return [1 + (n & 0x3fff), 1 + ((n >> 14) & 0x3fff)]; }
  return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
}
const LOGO = tamanho('public/img/topo.webp'), LOGO_CEL = tamanho('public/img/topo-celular.webp');
// prévia do link no WhatsApp: com o logo inteiro no centro, nenhum recorte corta o nome
function imagemSocial(img) {
  const [l, a] = img ? tamanho('public' + decodeURI(img)) : [1200, 630];
  return `<meta property="og:image" content="${SITE}${esc(img || '/img/compartilhar-2.jpg')}"><meta property="og:image:width" content="${l}"><meta property="og:image:height" content="${a}">`;
}
const NAV = [['/#categorias', 'Categorias'], ['/ad/', 'Todos os anúncios'], ['/sobre-este-site/', 'Como anunciar aqui']];
const opcoes = sel => '<option value="">Todas as categorias</option>' + vivas.map(c =>
  `<option value="${c.slug}"${c.slug === sel ? ' selected' : ''}>${c.slug.includes('/') ? '&nbsp;&nbsp;&nbsp;' : ''}${esc(c.nome)}</option>`).join('');

function layout({ antes = '', titulo, aba = titulo ? `${titulo} | RecomendoJB` : 'RecomendoJB: empresas indicadas no Jardim Botânico', descricao = LEMA, url, corpo, img, cat, ld, noindex }) {
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(aba)}</title>
<meta name="description" content="${esc(descricao)}">
${noindex ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${SITE}${url}">`}
<meta property="og:site_name" content="RecomendoJB"><meta property="og:locale" content="pt_BR">
<meta property="og:title" content="${esc(titulo || 'RecomendoJB')}"><meta property="og:description" content="${esc(descricao)}">
<meta property="og:url" content="${SITE}${url}">${imagemSocial(img)}
<meta name="theme-color" content="#ff8736">
<link rel="icon" href="/img/icone.png"><link rel="preload" href="/img/figtree.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${CSS}">
${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>` : ''}
</head>
<body>
<a class="pular" href="#conteudo">Ir para o conteúdo</a>
<header class="topo">
<a class="logo larg" href="/"><picture><source media="(max-width:640px)" srcset="/img/topo-celular.webp" width="${LOGO_CEL[0]}" height="${LOGO_CEL[1]}"><img src="/img/topo.webp" fetchpriority="high" width="${LOGO[0]}" height="${LOGO[1]}" alt="RecomendoJB. ${LEMA}"></picture></a>
<nav aria-label="Principal"><div class="larg">${NAV.map(([h, n]) => `<a href="${h}"${h === url ? ' aria-current="page"' : ''}>${n}</a>`).join('')}</div></nav>
</header>
${antes}
<main id="conteudo" class="larg">
<form class="busca" action="/ad/" role="search">
<input type="search" name="s" placeholder="O que você está procurando?" aria-label="O que você está procurando?">
<input type="text" name="location" placeholder="Localização" aria-label="Localização">
<select name="cat" aria-label="Categoria">${opcoes(cat)}</select>
<button class="botao">Procurar</button>
</form>
${corpo}
</main>
<footer class="rodape"><div class="larg"><p>${LEMA}</p>
<p>© ${new Date().getFullYear()} www.RecomendoJB.com.br | Todos os direitos reservados</p></div></footer>
<script src="${JS}" defer></script>
<script src="/stats/beacon.js" defer></script>
</body>
</html>
`;
}

// título sem quebra no hífen ("ar-condicionado" não vira "ar-" numa linha e "condicionado" na outra)
const tit = s => esc(s).replace(/ – /g, '&nbsp;– ').replace(/[^\s-]+(?:-[^\s-]+)+/g, '<span class="junto">$&</span>');
// para listagens e buscadores: o primeiro parágrafo do anúncio
const resumo = a => texto((a.corpo.match(/<p>(?!\s*<img)[\s\S]*?<\/p>/) || [a.corpo])[0]);
// foto principal: com "capa_fundo" (logos e artes) aparece inteira sobre essa cor; sem ela (fotos) preenche o espaço.
// Quem não tem foto própria ganha a arte da categoria, com as cores do RecomendoJB
function capa(a, alt = '') {
  if (a.capa) return `<div class="capa${a.capa_fundo ? ' inteira' : ''}"${a.capa_fundo ? ` style="background:${esc(a.capa_fundo)}"` : ''}><img src="${esc(a.capa)}" alt="${esc(alt)}"${alt ? '' : ' loading="lazy"'}></div>`;
  const c = catPor[a.categorias[0]];
  return `<div class="capa arte" aria-hidden="true">${icone(c.icone ? c : catPor[c.slug.split('/')[0]])}<span>${esc(c.nome)}</span></div>`;
}
// "positivo": true marca comentário com elogio: vira selo e soma nas recomendações, sem estrelas nem nota
const selo = a => { const n = planos(a.comentarios).filter(c => c.positivo).length; return n ? `${n} ${n === 1 ? 'recomendação' : 'recomendações'}` : ''; };
const comentarios = a => (a.comentarios || []).length; // sem as respostas, como em /stats/
const card = a => `<article class="card" data-slug="${a.slug}" data-comentarios="${comentarios(a)}"><a href="${urlAd(a)}">
${capa(a)}
<div class="txt"><p class="cat">${esc(catPor[a.categorias[0]].nome)}</p><h3>${tit(a.titulo)}</h3>${selo(a) ? `<p class="selo">${selo(a)}</p>` : ''}<p>${esc(corta(resumo(a), 110))}</p></div></a></article>`;
const grade = l => `<div class="grade">${l.map(card).join('\n')}</div>`;
// o site.js reordena os cartões e soma as avaliações dos visitantes, que não passam pelo build
const ordem = (escondida = '') => `<label class="ordem"${escondida}>Ordenar por <select autocomplete="off"><option value="comentarios">Mais comentados</option><option value="nota">Melhor pontuação</option><option value="nome">Ordem alfabética</option></select></label>`;
const trilha = l => `<nav class="trilha" aria-label="Você está em"><a href="/">Início</a>${l.map(([n, h]) => h ? `<a href="${h}">${esc(n)}</a>` : `<span aria-current="page">${esc(n)}</span>`).join('')}</nav>`;
const icone = c => c.icone ? fs.readFileSync(`src/icones/${c.icone}.svg`, 'utf8').replace('<svg', '<svg aria-hidden="true"') : '';
// ordem que deixa as colunas da página inicial com alturas parecidas; categoria nova entra no fim
const ORDEM = ['animais', 'assistencia', 'automoveis', 'grafica-e-identidade-visual', 'lazer-e-festa', 'casa-e-jardim', 'educacao', 'transporte', 'gastronomia', 'vestuario', 'liberais', 'beleza', 'presentes'];
const lugar = p => (ORDEM.indexOf(p.slug) + 1) || 99;
const blocoCats = () => `<div class="cats">${pais.toSorted((a, b) => lugar(a) - lugar(b)).map(p => {
  const li = c => `<li><a href="/cat/${c.slug}/">${esc(c.nome).replaceAll('/', '/<wbr>')}</a> <b>${naCat(c.slug).length}</b></li>`, f = filhas(p.slug).map(li);
  return `<section class="catg"><h3><a href="/cat/${p.slug}/">${icone(p)}<span>${esc(p.nome)}</span></a> <b>${naCat(p.slug).length}</b></h3>${f.length ? `<div class="subs"><ul>${f.join('')}</ul></div>` : ''}</section>`;
}).join('\n')}</div>`;

function corpoAnuncio(h, titulo) {
  // fotos seguidas viram uma galeria
  h = h.replace(/(?:<p>(?:\s|&nbsp;|<br\/?>|<img[^>]*>)+<\/p>\s*)+/g, b => {
    const imgs = b.match(/<img[^>]*>/g) || [];
    return imgs.length > 1 ? `<div class="galeria">${imgs.join('')}</div>\n` : b;
  });
  // cardápios e tabelas aparecem inteiros; vídeos ficam lado a lado
  h = h.replace(/(<h2>(?:Cardápio|Opções) e preços<\/h2>\s*)(?:<div class="galeria">|<p>(?=<img))([\s\S]*?)<\/(?:div|p)>/g, '$1<div class="galeria folhas">$2</div>');
  h = h.replace(/(?:<video[^>]*><\/video>\s*)+/g, b => `<div class="videos">${b.trim()}</div>\n`);
  let foto = 0;
  h = h.replace(/<img (?![^>]*alt=)/g, () => `<img alt="${esc(titulo)}, foto ${++foto}" `);
  return h.replace(/<img /g, '<img loading="lazy" ')
    .replace(/<video /g, '<video controls preload="metadata" playsinline ')
    .replace(/<a href="https?:/g, m => m.replace('<a ', '<a target="_blank" rel="noopener" '));
}
// a mesma conta está em src/site.js
const avatar = n => `<span class="avatar c${[...n].reduce((s, l) => s + l.codePointAt(0), 0) % 6}" aria-hidden="true">${esc([...n.trim()][0].toUpperCase())}</span>`;
const comentario = c => `<li><p class="quem">${avatar(c.autor)}<strong>${esc(c.autor)}</strong><time datetime="${c.data}">${dataBR(c.data)}</time>${c.positivo ? '<span class="selo">Comentário positivo</span>' : ''}</p><p>${esc(c.texto).replace(/\n/g, '<br>')}</p>${c.respostas ? `<ol>${c.respostas.map(comentario).join('')}</ol>` : ''}</li>`;

// "hambúrguer artesanal" vira HambúrguerArtesanal
const hashtag = t => t.split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(p => p[0].toUpperCase() + p.slice(1)).join('');

function paginaAnuncio(a) {
  const url = urlAd(a), tels = telefones(a.whatsapp), c0 = a.categorias[0], pai = c0.split('/')[0];
  const ender = [a.endereco, a.bairro, a.cidade, a.estado, a.cep].filter(Boolean).join(', ');
  const local = [...new Set([a.bairro, a.cidade].filter(Boolean))].join(', ');
  const ig = a.instagram && instagram(a.instagram), com = (a.comentarios || []).toSorted((x, y) => y.data.localeCompare(x.data));
  const linhas = [
    ['Celular/WhatsApp', tels.length ? tels.map(t => `<a href="tel:+55${t}">${fone(t)}</a>`).join('<br>') + (/[a-zà-ÿ]{3}/i.test(a.whatsapp) ? `<br><small>${esc(a.whatsapp)}</small>` : '') : esc(a.whatsapp)],
    ['Horário de funcionamento', esc(a.horario).replace(/\n/g, '<br>')], ['Endereço', esc(a.endereco)], ['Bairro', esc(a.bairro)],
    ['Cidade', esc([a.cidade, a.estado].filter(Boolean).join(', '))], ['CEP', esc(a.cep)],
    ['Instagram', ig && (ig.url ? `<a href="${esc(ig.url)}" target="_blank" rel="noopener">${esc(ig.nome)}</a>` : esc(ig.nome))],
    ['Facebook/Website', a.facebook && link(a.facebook)], ['E-mail', a.email && `<a href="mailto:${esc(a.email)}">${esc(a.email)}</a>`], ['Formas de pagamento', esc(a.pagamento)], ['Indicado por', esc(a.indicado_por)],
  ].filter(l => l[1]);
  // "Veja também" começa por quem vem depois deste na categoria, para todos aparecerem e não só os primeiros da lista
  const irmaos = naCat(c0), i = irmaos.indexOf(a);
  const outros = [...new Set([...irmaos.slice(i + 1), ...irmaos.slice(0, i), ...naCat(pai)])].filter(x => x !== a).slice(0, 3);
  const oi = enc(`Olá! Vi seu anúncio no RecomendoJB (${SITE}${url}).`), aqui = enc(SITE + url);
  const zap = tels.map((t, i) => t.length === 10 ? `<a class="botao zap" href="tel:+55${t}">Ligar para ${fone(t)}</a>` : `<a class="botao zap" href="https://wa.me/55${t}?text=${oi}" target="_blank" rel="noopener">${i ? `WhatsApp ${fone(t)}` : 'Chamar no WhatsApp'}</a>`);
  const mapa = /^https?:/.test(a.mapa) ? a.mapa : a.endereco ? `https://www.google.com/maps/search/?api=1&query=${enc(ender)}` : '';
  const corpo = `${trilha([[catPor[pai].nome, `/cat/${pai}/`], ...(c0 !== pai ? [[catPor[c0].nome, `/cat/${c0}/`]] : []), [a.titulo]])}
<div class="duas"><article>
<header class="perfil">${capa(a, `Foto principal de ${a.titulo}`)}<div class="quem-e"><p class="fichas">${a.categorias.map(c => `<a href="/cat/${c}/">${esc(catPor[c].nome)}</a>`).join('')}</p><h1>${tit(a.titulo)}</h1>${local ? `<p class="local">${esc(local)}</p>` : ''}${selo(a) ? `<p class="selo"><a href="#avaliacoes">${selo(a)}</a></p>` : ''}<p class="media"><a href="#avaliar">Avaliar este anunciante</a></p><p class="vistos">&nbsp;</p></div></header>
<section class="caixa texto">${corpoAnuncio(a.corpo, a.titulo) || '<p>Entre em contato para saber mais.</p>'}
<p class="publicado">Publicado em ${dataBR(a.data)}</p>${a.tags ? `
<ul class="hashtags" aria-label="Buscar anúncios parecidos">${a.tags.map(t => `<li><a href="/ad/?s=${enc(t)}">#${esc(hashtag(t))}</a></li>`).join('')}</ul>` : ''}</section>
<section class="caixa"><h2>Informações adicionais</h2><dl>${linhas.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl></section>
<section class="caixa" id="avaliacoes" data-ad="${a.slug}"><h2>Avaliações</h2>
<div class="resumo" hidden></div>
${avaliar(a)}
<ol class="coments" id="lista-avaliacoes">${com.map(comentario).join('')}</ol></section>
</article>
<aside>
<section class="caixa contato"><h2>Contato</h2>${zap.join('') || '<p>Veja os contatos nas informações do anúncio.</p>'}
${ig?.url ? `<a class="botao claro" href="${esc(ig.url)}" target="_blank" rel="noopener">Ver no Instagram</a>` : ''}${a.indicado_por ? `<p class="indicado">Indicado por <strong>${esc(a.indicado_por)}</strong></p>` : ''}</section>
${ender || mapa ? `<section class="caixa"><h2>Localização</h2>${a.endereco ? `<iframe class="mapa" loading="lazy" title="Mapa de ${esc(a.titulo)}" src="https://www.google.com/maps?q=${enc(ender)}&amp;hl=pt-BR&amp;output=embed"></iframe>` : ''}<p>${esc(ender)}</p>
${mapa ? `<a class="botao claro" href="${esc(mapa)}" target="_blank" rel="noopener">Abrir no mapa</a>` : ''}</section>` : ''}
<section class="caixa"><h2>Compartilhar</h2><div class="comp"><a href="https://wa.me/?text=${enc(a.titulo + ' ')}${aqui}" target="_blank" rel="noopener">WhatsApp</a><a href="https://www.facebook.com/sharer/sharer.php?u=${aqui}" target="_blank" rel="noopener">Facebook</a><button type="button" data-copiar="${SITE}${url}">Copiar link</button></div>
${EMAIL ? `<p class="problema"><a href="mailto:${esc(EMAIL)}?subject=${enc('Problema no anúncio ' + a.titulo)}&amp;body=${aqui}">Reportar problema neste anúncio</a></p>` : ''}</section>
</aside></div>
${outros.length ? `<section class="bloco"><h2>Veja também</h2>${grade(outros)}</section>` : ''}
${zap[0] ? `<div class="fixo">${zap[0]}</div>` : ''}`;
  const ld = { '@context': 'https://schema.org', '@type': 'LocalBusiness', name: a.titulo, url: SITE + url, ...(a.capa && { image: SITE + a.capa }), ...(tels[0] && { telephone: '+55' + tels[0] }),
    address: { '@type': 'PostalAddress', streetAddress: a.endereco, addressLocality: a.cidade, addressRegion: a.estado, postalCode: a.cep, addressCountry: 'BR' } };
  // na aba e no Google: a categoria distingue nomes iguais, e resumo curto demais ganha contexto
  const r = resumo(a), cat = catPor[c0].nome, aba = `${a.titulo} | ${cat} | RecomendoJB`;
  return layout({ titulo: a.titulo, aba: aba.length > 70 ? undefined : aba, descricao: r.length < 70 ? corta(`${a.titulo}, ${cat}. ${r} Contato e avaliações no RecomendoJB.`.replace(/\s+/g, ' '), 155) : corta(r, 155), url, corpo, img: a.capa || undefined, cat: c0, ld });
}

const NOTAS = ['Péssimo', 'Ruim', 'Regular', 'Bom', 'Ótimo'];
const avaliar = a => `<div class="chama" id="avaliar"><p><strong>Seja o primeiro a avaliar</strong><br>Toque nas estrelas para dar sua nota</p>
<div class="estrelas">${NOTAS.map((t, i) => `<button type="button" value="${i + 1}" aria-label="Dar ${i + 1} de 5: ${t}">★</button>`).join('')}</div><noscript><p class="aviso">Ative o JavaScript do navegador para avaliar.</p></noscript></div>
<dialog class="avalia" aria-labelledby="avalia-t"><form class="comentar" novalidate>
<h3 id="avalia-t">${esc(a.titulo)}</h3>
<fieldset class="estrelas"><legend class="oculto">Sua nota</legend>${NOTAS.map((t, i) => `<label title="${t}"><input type="radio" name="nota" value="${i + 1}" data-t="${t}" aria-label="${i + 1} de 5: ${t}"><span aria-hidden="true">★</span></label>`).join('')}</fieldset>
<p class="palavra" aria-hidden="true"></p>
<label>Seu nome <input name="nome" required maxlength="60" autocomplete="name"></label>
<label>Comentário <small>(opcional)</small><textarea name="texto" rows="4" maxlength="1500" placeholder="Conte como foi a sua experiência"></textarea></label>
<label>Seu e-mail <small>(só o Alex vê)</small><input name="email" type="email" required maxlength="100" autocomplete="email"></label>
<div class="armadilha" aria-hidden="true"><label>Não preencha <input name="site" tabindex="-1" autocomplete="off"></label></div>
<small>Você vai receber um e-mail com um link para confirmar a avaliação. Depois de confirmada, seu nome, a nota e o comentário aparecem no site quando o Alex aprovar.</small>
<p class="estado" role="status"></p>
<div class="acoes"><button type="button" class="botao claro" data-fechar>Cancelar</button><button class="botao">Enviar</button></div></form></dialog>`;

// ---------- formulário "Como anunciar aqui" ----------
const campo = (nome, rotulo, attrs = '', dica = '') => `<label>${rotulo}${/required/.test(attrs) ? '' : ' <small>(opcional)</small>'}${dica ? `<small class="dica">${dica}</small>` : ''}<input name="${nome}" ${attrs}></label>`;
const formulario = () => `<form class="pedido" id="pedido" novalidate>
<h2>Peça a divulgação do seu serviço</h2>
<p class="aviso"><strong>O pedido é gratuito, mas o envio não garante a publicação.</strong> A decisão é do Alex, que administra o site e leva em conta a opinião dos moradores que já receberam o seu serviço.</p>
<fieldset><legend>Seu anúncio</legend>
${campo('titulo', 'Título do anúncio', 'required maxlength="100"', 'Seu nome ou o nome da empresa')}
<label>Descrição<small class="dica">O que você faz, há quanto tempo e o que oferece</small><textarea name="descricao" rows="6" required maxlength="4000"></textarea></label>
${campo('whatsapp', 'Celular/WhatsApp', 'required maxlength="60" type="tel" autocomplete="tel" placeholder="(61) 90000-0000"')}
<label>Horário de funcionamento <small>(opcional)</small><textarea name="horario" rows="2" maxlength="500"></textarea></label></fieldset>
<fieldset><legend>Onde fica</legend>
${campo('endereco', 'Endereço', 'maxlength="200" autocomplete="street-address"', 'Será público no anúncio. Deixe em branco se não quiser mostrar')}
<div class="par">${campo('bairro', 'Bairro', 'maxlength="80"')}${campo('cidade', 'Cidade', 'maxlength="80" value="Brasília"')}${campo('cep', 'CEP', 'maxlength="10" inputmode="numeric" autocomplete="postal-code"')}${campo('estado', 'Estado', 'maxlength="40" value="Distrito Federal"')}</div>
${campo('mapa', 'Localização', 'maxlength="500" type="url" placeholder="https://maps.app.goo.gl/..."', 'Link do Google Maps, por exemplo')}</fieldset>
<fieldset><legend>Redes sociais</legend><div class="par">${campo('instagram', 'Instagram', 'maxlength="200" placeholder="@seuperfil"')}${campo('facebook', 'Facebook', 'maxlength="200"')}</div></fieldset>
<fieldset><legend>Imagens</legend>
<label>Logo ou foto principal <small>(opcional)</small><input type="file" name="logo" accept="image/jpeg,image/png,image/webp"></label>
<label>Fotos e vídeos dos produtos e serviços <small>(opcional)</small><small class="dica">Até 12 fotos de 15 MB e 3 vídeos de 80 MB</small><input type="file" name="midias" multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime"></label></fieldset>
<label class="marca"><input type="checkbox" name="aceite" value="sim" required> <span>Autorizo a publicação destes dados e imagens no RecomendoJB, se o pedido for aprovado, e confirmo que posso usá-los.</span></label>
<p><small>Só o Alex vê o pedido antes da publicação. Pedidos recusados são apagados.${EMAIL ? ` Para corrigir ou remover seus dados, escreva para ${esc(EMAIL)}.` : ''}</small></p>
<div class="armadilha" aria-hidden="true"><label>Não preencha <input name="site" tabindex="-1" autocomplete="off"></label></div>
<button class="botao">Enviar para avaliação</button>
<p class="estado" role="status"></p><noscript><p class="aviso">Ative o JavaScript do navegador para enviar o formulário.</p></noscript>
</form>`;

// ---------- gravação ----------
const urls = [];
function grava(url, html, mapa = true) {
  const f = path.join(OUT, url.endsWith('/') ? url + 'index.html' : url);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, html);
  if (mapa) urls.push(url);
}
fs.rmSync(OUT, { recursive: true, force: true });
fs.cpSync('public', OUT, { recursive: true });
if (EMAIL && !/^[\w.+-]+@[\w.-]+$/.test(EMAIL)) throw new Error('E-mail inválido em content/site.json');
// contatos: para mandar ao anunciante o link de resposta às avaliações
const php = s => `'${String(s).replace(/[\\']/g, '\\$&')}'`;
fs.writeFileSync(`${OUT}/envio/config.php`, `<?php return ['email' => '${EMAIL}', 'site' => ${php(SITE)}, 'anuncios' => [${ads.map(a => `'${a.slug}' => '${urlAd(a)}'`).join(', ')}],\n'contatos' => [${ads.map(a => `'${a.slug}' => ['titulo' => ${php(a.titulo)}, 'email' => ${php((a.email || '').trim())}, 'fone' => '${telefones(a.whatsapp).find(t => t.length === 11) || ''}']`).join(',\n')}]];\n`);
fs.writeFileSync(`${OUT}/stats/categorias.php`, `<?php return [${cats.map(c => `'${c.slug}' => [${php(c.nome)}, ${php(c.slug.includes('/') ? catPor[c.slug.split('/')[0]].nome : '')}]`).join(',\n')}];\n`);
// títulos e datas dos comentários (sem as respostas) para o painel /stats/
fs.writeFileSync(`${OUT}/stats/anuncios.php`, `<?php return [${ads.map(a => `'${a.slug}' => [${php(a.titulo)}, '${urlAd(a)}', [${(a.comentarios || []).map(c => php(c.data)).join(', ')}]]`).join(',\n')}];\n`);
for (const f of ['style.css', 'site.js']) fs.copyFileSync('src/' + f, `${OUT}/${f}`);

// no máximo 2 de cada categoria, para uma leva de anúncios parecidos não ocupar toda a página inicial
const porCat = {}, ultimos = ads.filter(a => (porCat[a.categorias[0]] = (porCat[a.categorias[0]] || 0) + 1) <= 2).slice(0, 12);
grava('/', layout({ url: '/', descricao: `${ads.length} empresas e profissionais do Jardim Botânico, em Brasília, indicados por moradores: gastronomia, casa, saúde, animais, festas e mais.`, antes: `<div class="abre"><div class="larg"><h1>Encontre quem seus vizinhos já recomendam</h1><p>${ads.length} empresas e profissionais indicados por moradores do Jardim Botânico.</p></div></div>`, corpo: `<section class="bloco" id="categorias"><h2>Categorias</h2>${blocoCats()}</section>
<section class="bloco"><h2>Últimos anunciantes</h2>${grade(ultimos)}<p class="mais"><a class="botao" href="/ad/">Ver todos os ${ads.length} anúncios</a></p></section>` }));
grava('/ad/', layout({ titulo: 'Todos os anúncios', descricao: `Lista completa com ${ads.length} empresas e profissionais indicados por moradores do Jardim Botânico, em Brasília. Busque por nome, serviço ou bairro.`, url: '/ad/', corpo: `${trilha([['Todos os anúncios']])}<section class="bloco" id="lista"><h1 aria-live="polite">Todos os anúncios (${ads.length})</h1>${ordem(' hidden')}${grade(ads)}<p class="vazio" hidden>Nenhum anúncio encontrado. Tente outra palavra ou <a href="/#categorias">escolha uma categoria</a>.</p></section>` }));
for (const c of cats) {
  const l = naCat(c.slug).sort((a, b) => comentarios(b) - comentarios(a)), pai = c.slug.split('/')[0], f = filhas(c.slug);
  grava(`/cat/${c.slug}/`, layout({ titulo: c.nome, noindex: !l.length, descricao: `${c.nome} no Jardim Botânico, em Brasília: ${l.length} ${l.length === 1 ? 'indicação' : 'indicações'} de moradores.`, url: `/cat/${c.slug}/`, cat: c.slug,
    corpo: `${trilha([...(pai !== c.slug ? [[catPor[pai].nome, `/cat/${pai}/`]] : []), [c.nome]])}<section class="bloco"><h1>${esc(c.nome)}${l.length ? ` (${l.length})` : ''}</h1>${l.length ? '' : `<p class="vazio">No momento, não há anúncios nesta categoria. Veja outros em <a href="/cat/${pai}/">${esc(catPor[pai].nome)}</a> ou <a href="/ad/">todos os anúncios</a>.</p>`}${f.length ? `<p class="fichas">${f.map(x => `<a href="/cat/${x.slug}/">${esc(x.nome)} <b>${naCat(x.slug).length}</b></a>`).join('')}</p>` : ''}${l.length > 1 ? ordem() : ''}${grade(l)}</section>` }), l.length > 0);
}
for (const a of ads) grava(urlAd(a), paginaAnuncio(a));
for (const p of paginas) grava(`/${p.slug}/`, layout({ titulo: p.titulo, descricao: p.descricao, url: `/${p.slug}/`,
  corpo: `${trilha([[p.titulo]])}<article class="caixa texto estreita"><h1>${esc(p.titulo)}</h1>${p.corpo.replace('{{email}}', EMAIL ? `, no e-mail <a href="mailto:${esc(EMAIL)}">${esc(EMAIL)}</a>` : '').replace('{{formulario}}', formulario)}</article>` }));

// /ad/nome/ (endereço antigo) ou outra categoria no lugar da atual levam ao endereço novo; /categoria/ sozinha leva à lista dela
fs.appendFileSync(`${OUT}/.htaccess`, `<IfModule mod_rewrite.c>
${ads.map(a => `RewriteRule ^(?!${pastaCat(a.categorias[0])}/|cat/)[a-z0-9-]+/${a.slug}/?$ ${urlAd(a)} [R=301,L]`).join('\n')}
${todos.filter(a => a.inativo).map(a => `RewriteRule ^(?!cat/)[a-z0-9-]+/${a.slug}/?$ /cat/${a.categorias[0]}/ [R=302,L]`).join('\n')}
${cats.map(c => `RewriteRule ^${pastaCat(c.slug)}/?$ /cat/${c.slug}/ [R=301,L]`).join('\n')}
</IfModule>
`);
// endereços antigos do WordPress
const redir = { '/anuncios-mais-recentes/': '/ad/', '/categories/': '/#categorias', '/blog/': '/', '/create-listing/': '/sobre-este-site/', '/chatbot/': '/' };
for (const [de, para] of Object.entries(redir)) grava(de, `<!doctype html><meta charset="utf-8"><title>RecomendoJB</title><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0;url=${para}"><a href="${para}">Continuar</a>`, false);
grava('/404.html', layout({ titulo: 'Página não encontrada', url: '/404.html', noindex: true, corpo: `<article class="caixa texto estreita"><h1>Página não encontrada</h1><p>O anúncio pode ter saído do ar. Use a busca acima ou <a href="/ad/">veja todos os anúncios</a>.</p></article>` }), false);
grava('/busca.json', JSON.stringify(ads.map(a => ({ s: a.slug, c: a.categorias,
  t: norm([a.titulo, ...a.categorias.flatMap(c => [catPor[c].nome, catPor[c].busca || '', catPor[c.split('/')[0]].nome]), ...(a.tags || []).flatMap(t => [t, hashtag(t)]), texto(a.corpo)].join(' ')),
  l: norm([a.endereco, a.bairro, a.cidade, a.estado, a.cep].filter(Boolean).join(' ')) }))), false);
grava('/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(u => `<url><loc>${SITE}${u}</loc></url>`).join('\n')}</urlset>\n`, false);
grava('/robots.txt', `User-agent: *\nDisallow: /aprovar/\nDisallow: /envio/\nDisallow: /stats/\nSitemap: ${SITE}/sitemap.xml\n`, false);
console.log(`Pronto: ${ads.length} anúncios, ${vivas.length} categorias, ${urls.length} páginas em ${OUT}/`);
