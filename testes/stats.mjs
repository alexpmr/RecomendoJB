// Testa o painel /stats/ com o PHP de verdade. Uso: node build.mjs && node testes/stats.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const T = fs.mkdtempSync(path.join(os.tmpdir(), 'rjb-')), raiz = T + '/public_html', H = 'http://127.0.0.1:8379';
fs.mkdirSync(raiz);
for (const d of ['stats', 'envio']) fs.cpSync('dist/' + d, `${raiz}/${d}`, { recursive: true });
fs.mkdirSync(T + '/recomendojb-stats');
// base de localização vazia e recente: o teste não baixa a de verdade
fs.writeFileSync(T + '/recomendojb-stats/dbip-city-lite.mmdb', 'x');
const php = spawn('php', ['-d', 'display_errors=1', '-S', '127.0.0.1:8379', '-t', raiz], { stdio: 'ignore' });
const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36';
const manda = async (o, ip = '200.1.2.3', ua = UA) => (await fetch(H + '/stats/hit.php', { method: 'POST', body: new URLSearchParams(o), headers: { 'user-agent': ua, 'x-real-ip': ip } })).status;
const painel = async (q = '') => {
  const r = await fetch(H + '/stats/' + q), html = await r.text();
  assert.equal(r.status, 200); assert.doesNotMatch(html, /<b>(Warning|Notice|Deprecated|Fatal error)/);
  return [JSON.parse(html.match(/window\.STATS=(.*?);window\.FKEYS/)[1]), html, r.headers];
};
try {
  for (let i = 0; i < 50; i++) { try { await fetch(H + '/stats/hit.php'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
  const lista = fs.readFileSync('dist/stats/anuncios.php', 'utf8'), ads = [...lista.matchAll(/^(?:<\?php return \[)?'([\w-]+)' => \['((?:[^'\\]|\\.)*)', '([^']+)', \[(.*?)\]\]/gm)];
  const anuncio = ads.find(a => !a[4]), [, slug, , url] = anuncio;
  assert.equal((await painel())[0].tabs.anuncio.length, 0, 'painel vazio abre');

  const pagina = (p, i, t = 'X | RecomendoJB') => ({ p, i, t, r: 'https://www.google.com/', w: 400, l: 'pt-BR' });
  assert.equal(await manda(pagina('/', 'aaaaaaaa1', 'RecomendoJB: empresas')), 204);
  await manda(pagina(url, 'aaaaaaaa2')); await manda({ i: 'aaaaaaaa2', d: 40 });
  await manda(pagina('/outra-categoria/' + slug + '/', 'aaaaaaaa3'), '200.9.9.9'); // endereço de quando estava em outra categoria
  await manda(pagina('/cat/' + slug + '/', 'aaaaaaaa4')); await manda(pagina('/nao-existe/nada/', 'aaaaaaaa5'));
  await manda(pagina(url, 'aaaaaaaa6'), '200.1.2.3', 'Googlebot/2.1');
  await manda(pagina('/img/x.webp', 'aaaaaaaa7')); await manda(pagina('/stats/', 'aaaaaaaa8'));

  let [d, html, cab] = await painel();
  assert.equal(d.tabs.path.reduce((s, r) => s + r.pv, 0), 5, 'robô, arquivo e o próprio painel não contam');
  assert.equal(d.tabs.path.find(r => r.k === '/').title, 'Página inicial');
  assert.deepEqual([d.tabs.anuncio.length, d.tabs.anuncio[0].k, d.tabs.anuncio[0].pv, d.tabs.anuncio[0].v, d.tabs.anuncio[0].dur], [1, url, 2, 2, 40]);
  const vistos = async ad => { const r = await fetch(H + '/stats/vistos.php?ad=' + encodeURIComponent(ad)); return [r.status, (await r.json()).n]; };
  assert.deepEqual(await vistos(slug), [200, d.tabs.anuncio[0].v], 'o contador do anúncio é o mesmo do painel');
  assert.deepEqual(await vistos(ads.find(a => a[1] !== slug)[1]), [200, 0]);
  for (const x of ['%', 'nada', '']) assert.deepEqual(await vistos(x), [404, 0]);
  assert.match(cab.get('x-robots-tag'), /noindex/); assert.doesNotMatch(html, /200\.1\.2/, 'sem IP');
  assert.equal((await painel('?per=ontem'))[0].tabs.anuncio.length, 0);

  // comentários: total dos arquivos, mais as avaliações publicadas
  const total = ads.reduce((s, a) => s + (a[4] ? a[4].split(',').length : 0), 0), soma = l => l.reduce((s, r) => s + r.n, 0);
  assert.ok(total > 0); assert.equal(soma(d.comentados), total);
  assert.ok(d.comentados.every((r, i, l) => !i || l[i - 1].n >= r.n), 'do maior para o menor');
  const hoje = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format();
  fs.mkdirSync(T + '/recomendojb-envios/avaliacoes', { recursive: true });
  fs.writeFileSync(T + '/recomendojb-envios/avaliacoes/publicas.json', JSON.stringify({ [slug]: [{ nome: 'Bia', nota: 5, texto: '', data: hoje }] }));
  d = (await painel('?per=hoje'))[0];
  assert.equal(soma(d.comentados), total + 1); assert.deepEqual(d.comentados.find(r => r.k === url), { k: url, title: d.tabs.anuncio[0].title, n: 1, np: 1, ult: hoje });

  // categorias: página aberta, busca e anúncios vistos
  const [sub] = JSON.parse(fs.readFileSync('content/categorias.json', 'utf8')).filter(c => c.slug.includes('/') && !url.startsWith(`/${c.slug.split('/')[1]}/`));
  await manda(pagina(`/cat/${sub.slug}/`, 'bbbbbbbb1')); await manda(pagina('/ad/', 'bbbbbbbb2'), '200.9.9.9');
  for (const c of ['nao-existe', "' OR 1", sub.slug]) await manda({ i: 'bbbbbbbb2', c });
  d = (await painel())[0];
  const { procura, visita } = d.categorias;
  assert.deepEqual(procura.map(r => [r.k, r.title, r.n, r.pag, r.bus, r.v]), [[`/cat/${sub.slug}/`, sub.nome, 2, 1, 1, 2]]);
  assert.ok(procura[0].pai);
  assert.equal(visita.length, 1); assert.equal(visita[0].k.split('/').at(-2), url.split('/')[1]); assert.deepEqual([visita[0].n, visita[0].v], [2, 2]);

  await manda({ ...pagina('/x/', 'aaaaaaaa9'), t: '</script><script>alert(1)</script>' });
  assert.doesNotMatch((await painel())[1], /<script>alert/);
  await painel('?per=' + encodeURIComponent("'") + '&f[city]=' + encodeURIComponent("' OR 1=1") + '&de=x');
  console.log('Estatísticas: tudo certo.');
} finally { php.kill(); fs.rmSync(T, { recursive: true, force: true }); }
