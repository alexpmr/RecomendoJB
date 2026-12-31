// Testa o formulário, as avaliações e a área administrativa com o PHP de verdade. Uso: node build.mjs && node testes/envio.mjs
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const T = fs.mkdtempSync(path.join(os.tmpdir(), 'rjb-')), raiz = T + '/public_html', priv = T + '/recomendojb-envios';
fs.mkdirSync(raiz);
for (const d of ['envio', 'aprovar', 'avaliar', 'confirmar', 'responder']) fs.cpSync('dist/' + d, `${raiz}/${d}`, { recursive: true });
const H = 'http://127.0.0.1:8377';
const php = spawn('php', ['-d', 'upload_max_filesize=85M', '-d', 'post_max_size=90M', '-d', 'sendmail_path=/bin/true', '-S', '127.0.0.1:8377', '-t', raiz], { stdio: 'ignore', env: { ...process.env, RJB_SMTP: 'tcp://127.0.0.1:8378' } });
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
  assert.deepEqual(fs.readdirSync(raiz).sort(), ['aprovar', 'avaliar', 'confirmar', 'envio', 'responder'], 'nada gravado na área pública');

  // painel
  assert.match((await painel())[1].toString(), /Falta criar a senha/);
  // cadastro da senha pelo link de uso único
  const cod = 'c'.repeat(32), cadastro = (o, c = cod) => painel('/aprovar/?codigo=' + c, o), nova = s => ({ nova: s, repete: s });
  assert.equal((await cadastro())[0], 404, 'sem codigo.txt não há cadastro');
  fs.writeFileSync(priv + '/codigo.txt', cod + '\n');
  assert.equal((await cadastro(nova('senha-do-invasor'), 'x'.repeat(32)))[0], 404);
  assert.match((await cadastro())[1].toString(), /Crie sua senha/);
  assert.equal((await cadastro(nova('curta')))[0], 422);
  assert.equal((await cadastro({ nova: 'senha-do-link-1', repete: 'outra-senha-22' }))[0], 422);
  assert.equal((await cadastro(nova('senha-do-link-1')))[0], 303);
  assert.ok(!fs.existsSync(priv + '/codigo.txt'));
  assert.equal((await cadastro(nova('senha-do-invasor')))[0], 404, 'o link vale uma vez');
  assert.equal((await painel('/aprovar/', { senha: 'senha-do-link-1' }))[0], 303); ck = '';
  fs.writeFileSync(priv + '/codigo.txt', cod); fs.utimesSync(priv + '/codigo.txt', 1, 1);
  assert.equal((await cadastro())[0], 404, 'link vencido'); fs.rmSync(priv + '/codigo.txt');
  // troca pelo arquivo senha.txt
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

  // avaliações
  const [slug, outro] = JSON.parse(fs.readFileSync('dist/busca.json', 'utf8')).map(a => a.s);
  const nota = { ad: slug, nota: '5', nome: 'Bia <b>', texto: '<img src=x onerror=alert(1)>\nÓtimo', email: 'bia@exemplo.com', site: '' };
  const avalia = async (o, origin = H) => { const r = await fetch(H + '/avaliar/', { method: 'POST', body: fd({ ...nota, ...o }), headers: { origin } }); return [r.status, await r.json()]; };
  const vePublicas = async (q = '') => (await fetch(H + '/avaliar/' + q)).json();
  assert.deepEqual(await vePublicas(), {});
  assert.equal((await avalia({}, 'https://outro.com'))[0], 403);
  for (const o of [{ nota: '6' }, { nota: '0' }, { nota: '5.5' }, { nome: ' ' }, { email: '' }, { email: 'bia' }, { email: 'a@b.com\nRCPT TO:<x@y.com>' }, { site: 'robô' }, { texto: 'x'.repeat(1501) }]) assert.equal((await avalia(o))[0], 422, JSON.stringify(o).slice(0, 40));
  for (const ad of ['nao-existe', '../aprovar', '']) assert.equal((await avalia({ ad }))[0], 404);
  // aqui o e-mail do site ainda não funciona: a avaliação não se perde, vai direto ao Alex com aviso
  assert.deepEqual(await avalia(), [200, { ok: true, confirmar: false }]);
  assert.equal((await avalia({ nota: '4', texto: '' }))[0], 200);
  const n = () => JSON.parse(fs.readFileSync(priv + '/limites.json')), zeraLimites = () => fs.writeFileSync(priv + '/limites.json', JSON.stringify({ sal: n().sal }));
  assert.equal((await avalia({ nota: '9' }))[0], 422);
  { const l = n(), k = Object.keys(l.n).find(k => k.startsWith(`avaliar-${slug}:`)); assert.equal(l.n[k][0], 2); l.n[k][0] = 3; fs.writeFileSync(priv + '/limites.json', JSON.stringify(l)); }
  assert.equal((await avalia())[0], 429, 'a mesma conexão não repete sem fim');
  assert.equal((await avalia({ ad: outro, nota: '1' }))[0], 200);
  assert.deepEqual([await vePublicas(), await vePublicas('?ad=' + slug)], [{}, []], 'nada aparece sem aprovação');
  const decide = (acao, id, mais) => painel('/aprovar/', { acao, id, csrf, ...mais });
  const guardadas = () => fs.readdirSync(priv + '/avaliacoes').filter(f => f !== 'publicas.json').map(f => ({ id: f.slice(0, -5), ...JSON.parse(fs.readFileSync(`${priv}/avaliacoes/${f}`)) }));
  html = (await painel())[1].toString();
  assert.match(html, /mesma conexão/); assert.match(html, /O cliente não confirmou o e-mail/); assert.doesNotMatch(html, /<img src=x|Bia <b>/);
  for (const a of guardadas().filter(a => a.ad === slug)) assert.equal((await decide('publicar-avaliacao', a.id))[0], 303);
  assert.equal((await painel('/aprovar/', { acao: 'publicar-avaliacao', id: guardadas()[0].id, csrf: 'x' }))[0], 403);
  assert.equal((await decide('publicar-avaliacao', '../../senha'))[0], 404);
  assert.deepEqual(await vePublicas(), { [slug]: [4.5, 2] });
  const lista = await vePublicas('?ad=' + slug);
  assert.deepEqual(Object.keys(lista[0]).sort(), ['data', 'nome', 'nota', 'texto'], 'contato e conexão não saem');
  assert.ok(guardadas().filter(a => a.ad === slug).every(a => !a.contato), 'contato apagado ao publicar');
  const cinco = guardadas().find(a => a.nota === 5);
  assert.equal((await decide('apagar-avaliacao', cinco.id, { certeza: 'sim' }))[0], 422, 'publicada não sai pelo painel');
  assert.doesNotMatch((await painel())[1].toString().split('id="publicadas"')[1].split('id="avisos"')[0], /apagar-avaliacao/);
  assert.deepEqual(await vePublicas(), { [slug]: [4.5, 2] });
  const espera = guardadas().find(a => a.ad === outro);
  assert.equal((await decide('apagar-avaliacao', espera.id))[0], 422, 'pede certeza');
  assert.equal((await decide('apagar-avaliacao', espera.id, { certeza: 'sim' }))[0], 303);
  const semSessao = ck; ck = '';
  assert.equal((await decide('apagar-avaliacao', guardadas()[0].id, { certeza: 'sim' }))[0], 200, 'sem senha só vê a entrada');
  assert.equal(guardadas().length, 2); ck = semSessao;

  // aviso por e-mail pela caixa do domínio (servidor de mentira)
  const caixa = []; let recusa = false;
  const smtp = net.createServer(c => { let dados = false, buf = ''; c.write('220 oi\r\n'); c.on('error', () => {}); c.on('data', b => {
    for (buf += b; buf.includes('\r\n');) { const l = buf.slice(0, buf.indexOf('\r\n')); buf = buf.slice(l.length + 2); caixa.push(l);
      if (dados) { if (l === '.') { dados = false; c.write('250 ok\r\n'); } continue; }
      if (l === 'DATA') { dados = true; c.write('354 manda\r\n'); }
      else c.write(/^EHLO/.test(l) ? '250-x\r\n250 AUTH LOGIN\r\n' : l === 'AUTH LOGIN' || l === Buffer.from('site@exemplo.com').toString('base64') ? '334 x\r\n' : l === Buffer.from('segredo 1').toString('base64') ? (recusa ? '535 não\r\n' : '235 ok\r\n') : /^RCPT TO:<nao-existe/.test(l) ? '550 não existe\r\n' : '250 ok\r\n'); } }); });
  await new Promise(r => smtp.listen(8378, '127.0.0.1', r));
  const guarda = () => decide('guardar-caixa', '', { caixa: 'site@exemplo.com', 'senha-caixa': 'segredo 1' });
  recusa = true; await guarda();
  assert.match((await painel())[1].toString(), /O teste não saiu/);
  assert.ok(!fs.existsSync(priv + '/email.txt'), 'senha errada não fica guardada');
  recusa = false; assert.equal((await guarda())[0], 303);
  assert.equal(fs.statSync(priv + '/email.txt').mode & 0o77, 0);
  assert.equal((await decide('testar-aviso', ''))[0], 303);
  assert.match((await painel())[1].toString(), /O teste foi enviado/);
  assert.ok(caixa.includes('MAIL FROM:<site@exemplo.com>') && caixa.includes('From: RecomendoJB <site@exemplo.com>'));
  assert.match(Buffer.from(caixa.slice(caixa.lastIndexOf('') + 1, caixa.lastIndexOf('.')).join(''), 'base64').toString(), /estão funcionando/);
  recusa = true; await decide('testar-aviso', '');
  html = (await painel())[1].toString();
  assert.match(html, /O teste não saiu: .*senha da caixa/); assert.doesNotMatch(html, /segredo/);
  assert.equal((await avalia({ ad: outro, nota: '2' }))[0], 200, 'aviso com erro não impede a avaliação');

  recusa = false; zeraLimites();
  const comEmail = fs.readdirSync('content/anuncios').map(f => [f.slice(0, -5), JSON.parse(fs.readFileSync('content/anuncios/' + f, 'utf8').split(/^---$/m)[1])]).find(([, a]) => a.email && !a.inativo);
  const doAd = ad => guardadas().filter(a => a.ad === ad), ultima = () => Buffer.from(caixa.slice(caixa.lastIndexOf('') + 1, caixa.lastIndexOf('.')).join(''), 'base64').toString();

  // confirmação do cliente: só chega ao Alex depois do botão no link do e-mail
  const pega = async (u, o) => { const r = await fetch(H + u, { redirect: 'manual', ...o }); return [r.status, await r.text()]; };
  const linkDe = () => { const l = ultima().match(/https:\/\/www\.recomendojb\.com\.br(\/confirmar\/\?c=\S+)/); return l[1]; };
  const confirma = (u, origin = H) => pega(u, { method: 'POST', body: new URLSearchParams({ ok: '1' }), headers: { origin } });
  const antes = guardadas().length;
  assert.equal((await avalia({ ad: comEmail[0], email: 'nao-existe@exemplo.com' }))[0], 422, 'endereço recusado pelo servidor');
  assert.equal(guardadas().length, antes, 'e nada fica guardado');
  assert.deepEqual(await avalia({ ad: comEmail[0], nota: '3', texto: 'Bom & rápido' }), [200, { ok: true, confirmar: true }]);
  assert.ok(caixa.includes('RCPT TO:<bia@exemplo.com>')); assert.doesNotMatch(ultima(), /Bom & rápido|Bia/, 'o texto do visitante não vai no e-mail');
  const linkC = linkDe(), idC = linkC.match(/c=([^.]+)/)[1], situacao = () => guardadas().find(a => a.id === idC).situacao;
  html = (await painel())[1].toString();
  assert.doesNotMatch(html, /Bom &amp; rápido/); assert.match(html, /Mais 1 avaliação espera o cliente/);
  assert.equal((await decide('publicar-avaliacao', idC))[0], 422, 'o painel não publica sem confirmação');
  assert.match((await pega(linkC))[1], /Bom &amp; rápido[\s\S]*Confirmar minha avaliação/);
  assert.equal(situacao(), 'confirmar', 'abrir o link não confirma');
  assert.equal((await confirma(linkC, 'https://outro.com'))[0], 403);
  const erradoC = linkC.slice(0, -1) + (linkC.endsWith('0') ? '1' : '0');
  for (const u of [erradoC, '/confirmar/', '/confirmar/?c[]=x']) assert.equal((await confirma(u))[0], 404, u);
  assert.equal((await pega('/responder/?r=' + linkC.split('c=')[1]))[0], 404, 'o código do cliente não abre a resposta do anunciante');
  assert.equal(situacao(), 'confirmar');
  const arqC = `${priv}/avaliacoes/${idC}.json`, novo = JSON.parse(fs.readFileSync(arqC));
  fs.writeFileSync(arqC, JSON.stringify({ ...novo, criado: novo.criado - 8 * 86400 }));
  assert.equal((await confirma(linkC))[0], 404, 'link vencido');
  await painel(); assert.ok(!fs.existsSync(arqC), 'vencida é apagada'); fs.writeFileSync(arqC, JSON.stringify(novo));
  const avisos = () => caixa.filter(l => l === `RCPT TO:<${JSON.parse(fs.readFileSync('content/site.json')).email}>`).length, na = avisos();
  assert.equal((await confirma(linkC))[0], 303); assert.equal(situacao(), 'pendente');
  await confirma(linkC); assert.equal(avisos(), na + 1, 'o Alex é avisado uma vez');
  assert.match((await pega(linkC))[1], /Avaliação confirmada/);
  assert.match((await painel())[1].toString(), /E-mail confirmado pelo cliente: bia@exemplo\.com/);
  for (let i = 0; i < 6; i++) { const l = n(); for (const k in l.n) if (!k.startsWith('confirmar:')) delete l.n[k]; fs.writeFileSync(priv + '/limites.json', JSON.stringify(l)); assert.equal((await avalia({ ad: slug, email: i % 2 ? 'Alvo@exemplo.com' : 'alvo@exemplo.com' }))[0], i < 5 ? 200 : 429, 'no máximo 5 links por dia para o mesmo e-mail'); }
  zeraLimites(); for (const a of guardadas()) if (a.situacao === 'confirmar') fs.rmSync(`${priv}/avaliacoes/${a.id}.json`);

  // resposta do anunciante: link por e-mail na aprovação, ou por WhatsApp quando não há e-mail
  const av = doAd(comEmail[0])[0], enviados = () => caixa.filter(l => l === `RCPT TO:<${comEmail[1].email}>`).length;
  assert.equal(enviados(), 0, 'nada vai ao anunciante antes da aprovação');
  assert.equal((await decide('publicar-avaliacao', av.id))[2].get('location'), '/aprovar/#avaliacoes');
  assert.equal(enviados(), 1);
  const elo = ultima().match(/https:\/\/\S+\/responder\/\?r=\S+/)[0], alvo = elo.slice(elo.indexOf('/responder/'));
  assert.match(ultima(), /Bom & rápido/); assert.doesNotMatch(ultima(), /bia@exemplo/, 'o contato do cliente não vai');
  await decide('publicar-avaliacao', av.id); assert.equal(enviados(), 1, 'aprovar de novo não repete o e-mail');
  const ve = async (u = alvo) => { const r = await fetch(H + u); return [r.status, await r.text()]; };
  const responde = async (texto, u = alvo, origin = H) => { const r = await fetch(H + u, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ texto }), headers: { origin } }); return [r.status, await r.text()]; };
  assert.match((await ve())[1], /Bom &amp; rápido/);
  const daAv = async () => (await vePublicas('?ad=' + comEmail[0]))[0];
  const trocado = alvo.slice(0, -1) + (alvo.endsWith('0') ? '1' : '0'), outraAv = alvo.replace(av.id, doAd(slug)[0].id);
  for (const u of [trocado, outraAv, '/responder/', '/responder/?r[]=x']) { assert.equal((await ve(u))[0], 404, u); assert.equal((await responde('oi', u))[0], 404); }
  assert.equal((await responde('oi', alvo, 'https://outro.com'))[0], 403);
  assert.equal((await responde(' '))[0], 422); assert.equal((await responde('x'.repeat(1001)))[0], 422);
  await responde('Recusada'); assert.equal((await decide('apagar-resposta', av.id))[0], 422, 'pede certeza');
  assert.equal((await decide('apagar-resposta', av.id, { certeza: 'sim' }))[0], 303);
  assert.ok(!doAd(comEmail[0])[0].resposta && (await daAv()).nota === 3, 'só a resposta sai, e o link continua valendo');
  assert.equal((await responde('Obrigado <b>!'))[0], 303);
  assert.match((await ve())[1], /Resposta recebida[\s\S]*Obrigado &lt;b&gt;!/);
  assert.match(ultima(), /Obrigado <b>![\s\S]*\/aprovar\//, 'o Alex é avisado');
  assert.ok(!(await daAv()).resposta, 'a resposta espera o Alex');
  const versao = async () => (await painel())[1].toString().match(/name="versao" value="(\w+)"/)[1], velha = await versao();
  assert.equal((await responde('Obrigado, volte sempre!'))[0], 303);
  assert.equal((await decide('publicar-resposta', av.id, { versao: velha }))[0], 409, 'não publica texto que o Alex não leu');
  assert.equal((await decide('publicar-resposta', av.id, { versao: await versao() }))[0], 303);
  assert.equal((await daAv()).resposta.texto, 'Obrigado, volte sempre!');
  await responde('Texto trocado depois'); assert.equal((await daAv()).resposta.texto, 'Obrigado, volte sempre!', 'publicada não muda pelo link');
  assert.equal((await decide('apagar-resposta', av.id, { certeza: 'sim' }))[0], 422, 'publicada não sai pelo painel');
  assert.ok((await daAv()).resposta); assert.doesNotMatch((await painel())[1].toString(), /apagar-resposta/);
  assert.match((await painel())[1].toString(), /Resposta do anunciante/);
  recusa = true; await decide('mandar-convite', doAd(slug)[0].id); await decide('mandar-convite', av.id);
  const arqAv = `${priv}/avaliacoes/${av.id}.json`, { resposta: _, ...semResposta } = JSON.parse(fs.readFileSync(arqAv)); fs.writeFileSync(arqAv, JSON.stringify(semResposta));
  assert.match((await painel())[1].toString(), /link para responder não saiu/);
  const semEmail = doAd(outro)[0];
  assert.equal((await decide('publicar-avaliacao', semEmail.id))[2].get('location'), `/aprovar/#a-${semEmail.id}`);
  html = (await painel())[1].toString();
  assert.match(html.slice(html.indexOf(`id="a-${semEmail.id}"`)), /não tem e-mail[\s\S]*?https:\/\/wa\.me\/55\d{11}\?text=\S*%2Fresponder%2F%3Fr%3D/);
  fs.rmSync(arqAv);
  assert.equal((await ve())[0], 404, 'avaliação apagada, link morto');
  smtp.close();

  // apagar e travas
  assert.equal((await painel('/aprovar/', { acao: 'apagar', id, csrf }))[0], 422, 'pede certeza');
  assert.equal((await painel('/aprovar/', { acao: 'apagar', id, csrf, certeza: 'sim' }))[0], 303);
  assert.ok(!fs.existsSync(`${priv}/envios/${id}`));
  assert.equal((await fetch(H + url.pathname + url.search)).status, 404);
  ck = ''; let r; for (let i = 0; i < 6; i++) r = await painel('/aprovar/', { senha: 'x' });
  assert.match(r[1].toString(), /Muitas tentativas/);
  for (let i = 0; i < 9; i++) r = await envia(bom);
  assert.equal(r[0], 429);
  console.log('Formulário, avaliações e área administrativa: tudo certo.');
} finally { php.kill(); fs.rmSync(T, { recursive: true, force: true }); }
