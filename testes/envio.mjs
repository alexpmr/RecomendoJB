// Testa o formulário e o painel de aprovação com o PHP de verdade. Uso: node build.mjs && node testes/envio.mjs
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const T = fs.mkdtempSync(path.join(os.tmpdir(), 'rjb-')), raiz = T + '/public_html', priv = T + '/recomendojb-envios';
fs.mkdirSync(raiz);
for (const d of ['envio', 'aprovar']) fs.cpSync('dist/' + d, `${raiz}/${d}`, { recursive: true });
const H = 'http://127.0.0.1:8377';
const php = spawn('php', ['-d', 'upload_max_filesize=85M', '-d', 'post_max_size=90M', '-d', 'sendmail_path=/bin/true', '-S', '127.0.0.1:8377', '-t', raiz], { stdio: 'ignore' });
const fd = o => { const f = new FormData(); for (const [k, v] of Object.entries(o)) Array.isArray(v) ? f.append(k, new Blob([v[0]]), v[1]) : f.append(k, v); return f; };
const envia = async (o, origin = H) => { const r = await fetch(H + '/envio/', { method: 'POST', body: fd(o), headers: { origin } }); return [r.status, await r.json()]; };
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const bom = { acao: 'criar', titulo: 'Zé & <script>alert(1)</script>', descricao: 'Linha 1\nLinha 2 🍞', whatsapp: '(61) 90000-0000', mapa: 'https://maps.app.goo.gl/x', aceite: 'sim', site: '' };
let ck = '';
const painel = async (url = '/aprovar/', o) => {
  const r = await fetch(H + url, { redirect: 'manual', headers: { cookie: ck, origin: H }, ...(o && { method: 'POST', body: new URLSearchParams(o) }) });
  ck = r.headers.getSetCookie().map(c => c.split(';')[0]).pop() || ck;
  return [r.status, Buffer.from(await r.arrayBuffer()), r.headers];
};
try {
  for (let i = 0; i < 50; i++) { try { await fetch(H + '/envio/'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }

  // recusas
  assert.equal((await envia(bom, 'https://outro.com'))[0], 403);
  assert.equal((await envia({ ...bom, titulo: ' ' }))[0], 422);
  assert.equal((await envia({ ...bom, aceite: '' }))[0], 422);
  assert.equal((await envia({ ...bom, site: 'robô' }))[0], 422);
  assert.equal((await envia({ ...bom, mapa: 'javascript:alert(1)' }))[0], 422);
  assert.equal((await envia({ ...bom, descricao: 'x'.repeat(4001) }))[0], 422);

  // envio completo
  const [s, { id, chave }] = await envia(bom);
  assert.equal(s, 200);
  const arq = (tipo, b, nome, k = chave) => envia({ acao: 'arquivo', id, chave: k, tipo, arquivo: [b, nome] });
  assert.equal((await arq('logo', png, '../../x.php'))[0], 200);
  assert.equal((await arq('logo', png, 'b.png'))[0], 422, 'só uma logo');
  assert.equal((await arq('midia', '<?php echo 1;', 'foto.jpg'))[0], 415, 'php disfarçado');
  assert.equal((await arq('midia', '<svg xmlns="http://www.w3.org/2000/svg"/>', 'a.svg'))[0], 415);
  assert.equal((await arq('midia', png, 'a.png', 'errada'))[0], 404);
  assert.equal((await envia({ acao: 'concluir', id: '../../etc', chave }))[0], 404);
  const juntos = await Promise.all(Array.from({ length: 14 }, () => arq('midia', png, 'f.png')));
  assert.equal(juntos.filter(r => r[0] === 200).length, 12, 'no máximo 12 fotos');
  assert.equal((await envia({ acao: 'concluir', id, chave }))[0], 200);
  assert.equal((await arq('midia', png, 'tarde.png'))[0], 404, 'fechado depois de concluir');
  assert.deepEqual(fs.readdirSync(`${priv}/envios/${id}`).filter(f => !/^(dados\.json|(logo|foto)-\d+\.png)$/.test(f)), []);
  assert.deepEqual(fs.readdirSync(raiz).sort(), ['aprovar', 'envio'], 'nada gravado na área pública');

  // painel
  assert.match((await painel())[1].toString(), /Falta criar a senha/);
  fs.writeFileSync(priv + '/senha.txt', 'senha-de-teste-123\n');
  assert.match((await painel())[1].toString(), /Entrar/);
  assert.ok(!fs.existsSync(priv + '/senha.txt') && !fs.readFileSync(priv + '/senha.hash', 'utf8').includes('teste'));
  assert.doesNotMatch((await painel(`/aprovar/?id=${id}&arquivo=logo-1.png`))[2].get('content-type'), /image/, 'mídia só com senha');
  assert.equal((await painel('/aprovar/', { senha: 'errada' }))[0], 403);
  assert.equal((await painel('/aprovar/', { senha: 'senha-de-teste-123' }))[0], 303);
  let html = (await painel())[1].toString();
  assert.match(html, /Zé &amp; &lt;script&gt;/); assert.doesNotMatch(html, /<script/);
  const csrf = html.match(/name="csrf" value="(\w+)"/)[1];
  const [ms, mb] = await painel(`/aprovar/?id=${id}&arquivo=logo-1.png`);
  assert.ok(ms === 200 && mb.equals(png));
  assert.equal((await painel(`/aprovar/?id=${id}&arquivo=dados.json`))[0], 404);
  assert.equal((await painel('/aprovar/', { acao: 'aprovar', id, csrf: 'x' }))[0], 403);
  assert.equal((await painel('/aprovar/', { acao: 'aprovar', id, csrf }))[0], 303);
  html = (await painel())[1].toString();
  const url = new URL(html.match(/https:\/\/[^<\s]+pacote=[^<\s]+/)[0].replaceAll('&amp;', '&'));

  // pacote para publicar, sem sessão
  const z = await fetch(H + url.pathname + url.search);
  assert.equal(z.headers.get('content-type'), 'application/zip');
  fs.writeFileSync(T + '/p.zip', Buffer.from(await z.arrayBuffer()));
  const dados = JSON.parse(execFileSync('unzip', ['-p', T + '/p.zip', 'dados.json']));
  assert.equal(dados.campos.descricao, bom.descricao); assert.equal(dados.arquivos.length, 13);
  assert.equal((await fetch(H + url.pathname + url.search + 'x')).status, 404);

  // apagar e travas
  assert.equal((await painel('/aprovar/', { acao: 'apagar', id, csrf }))[0], 422, 'pede certeza');
  assert.equal((await painel('/aprovar/', { acao: 'apagar', id, csrf, certeza: 'sim' }))[0], 303);
  assert.ok(!fs.existsSync(`${priv}/envios/${id}`));
  assert.equal((await fetch(H + url.pathname + url.search)).status, 404);
  ck = ''; let r; for (let i = 0; i < 6; i++) r = await painel('/aprovar/', { senha: 'x' });
  assert.match(r[1].toString(), /Muitas tentativas/);
  for (let i = 0; i < 9; i++) r = await envia(bom);
  assert.equal(r[0], 429);
  console.log('Formulário e painel: tudo certo.');
} finally { php.kill(); fs.rmSync(T, { recursive: true, force: true }); }
