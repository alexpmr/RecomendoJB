<?php
// Funções usadas pelo formulário (/envio/), pelas avaliações (/avaliar/), pela confirmação do cliente (/confirmar/), pelas respostas (/responder/) e pelo painel (/aprovar/).
// Os envios ficam FORA da pasta pública: a Hostinger apaga dela o que não está no repositório.
declare(strict_types=1);
date_default_timezone_set('America/Sao_Paulo');
ini_set('display_errors', '0');
header_remove('X-Powered-By');

const CAMPOS = [ // nome => [rótulo, tamanho máximo, obrigatório]
  'titulo' => ['Título do anúncio', 100, true],
  'descricao' => ['Descrição', 4000, true],
  'whatsapp' => ['Celular/WhatsApp', 60, true],
  'endereco' => ['Endereço', 200, false],
  'bairro' => ['Bairro', 80, false],
  'cidade' => ['Cidade', 80, false],
  'cep' => ['CEP', 10, false],
  'estado' => ['Estado', 40, false],
  'mapa' => ['Localização (link do mapa)', 500, false],
  'instagram' => ['Instagram', 200, false],
  'facebook' => ['Facebook', 200, false],
  'horario' => ['Horário de funcionamento', 500, false],
];
const TIPOS = [ // tipo real do arquivo => [extensão, tamanho máximo em MB]
  'image/jpeg' => ['jpg', 15], 'image/png' => ['png', 15], 'image/webp' => ['webp', 15],
  'video/mp4' => ['mp4', 80], 'video/quicktime' => ['mov', 80],
];
const MAX_FOTOS = 12;
const MAX_VIDEOS = 3;
const MAX_ENVIOS_POR_DIA = 8;      // por conexão
const MAX_AVALIACOES_POR_DIA = 10; // por conexão
const MAX_AVALIACOES_PENDENTES = 500; // contando as que esperam o cliente confirmar
const MAX_CONFIRMACOES_POR_DIA = 5; // por endereço de e-mail, para ninguém lotar a caixa de outra pessoa
const DIAS_PARA_CONFIRMAR = 7;
const MAX_DISCO_MB = 4000;         // somando todos os envios guardados

class Recusado extends Exception {}
class SemDestino extends RuntimeException {} // o servidor de e-mail diz que o destinatário não existe

function base(): string {
  $raiz = realpath($_SERVER['DOCUMENT_ROOT']) ?: '';
  $p = strpos($raiz . '/', '/public_html/'); // nos subdomínios, a raiz pode ficar dentro do public_html
  $pai = $p !== false ? substr($raiz, 0, $p) : dirname($raiz);
  $d = getenv('RJB_ENVIOS') ?: $pai . '/recomendojb-envios';
  if (!is_dir($d) && !@mkdir($d, 0700, true)) throw new RuntimeException("sem acesso a $d");
  $r = realpath($d);
  if ($r === false || str_starts_with($r . '/', $raiz . '/')) throw new RuntimeException('pasta de envios dentro da área pública');
  return $r;
}
function pasta(string $id): string {
  if (!preg_match('/^\d{8}-[0-9a-f]{16}$/D', $id)) throw new Recusado('Envio não encontrado.', 404);
  $d = base() . "/envios/$id";
  if (!is_file("$d/dados.json")) throw new Recusado('Envio não encontrado.', 404);
  return $d;
}
function ler(string $id): array { return json_decode((string) file_get_contents(pasta($id) . '/dados.json'), true) ?: throw new Recusado('Envio não encontrado.', 404); }
function gravar(string $arq, array $dados): void { // troca o arquivo de uma vez, para ninguém ler pela metade
  $t = "$arq." . bin2hex(random_bytes(4)) . '.tmp';
  if (file_put_contents($t, json_encode($dados, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT | JSON_THROW_ON_ERROR)) === false || !rename($t, $arq)) throw new RuntimeException('falha ao gravar');
}
function salvar(string $d, array $dados): void { gravar("$d/dados.json", $dados); }
/** Executa $f com o envio travado, para dois pedidos ao mesmo tempo não se atropelarem. */
function travado(string $nome, callable $f): mixed {
  $h = fopen(base() . '/' . $nome . '.trava', 'c');
  if (!$h || !flock($h, LOCK_EX)) throw new RuntimeException('sem trava');
  try { return $f(); } finally { flock($h, LOCK_UN); fclose($h); }
}
function apagar(string $id): void {
  $d = pasta($id);
  foreach (glob("$d/*") ?: [] as $f) unlink($f);
  rmdir($d);
}
function todos(): array {
  $r = [];
  foreach (glob(base() . '/envios/*', GLOB_ONLYDIR) ?: [] as $d) {
    try { $r[basename($d)] = ler(basename($d)); } catch (Recusado) {}
  }
  krsort($r);
  return $r;
}
/** Limpa envios abandonados no meio (1 dia) e aprovados já publicados (90 dias). */
function faxina(): void {
  foreach (todos() as $id => $e) {
    $dias = (time() - $e['criado']) / 86400;
    if (($e['situacao'] === 'incompleto' && $dias > 1) || ($e['situacao'] === 'aprovado' && time() - $e['aprovado'] > 90 * 86400)) apagar($id);
  }
}
function ocupadoMB(): float {
  $s = 0;
  foreach (glob(base() . '/envios/*/*') ?: [] as $f) $s += (int) @filesize($f);
  return $s / 1048576;
}
/** Identifica a conexão sem guardar o endereço IP. */
function conexao(): string {
  return travado('limites', function () {
    $arq = base() . '/limites.json';
    $l = is_file($arq) ? (json_decode((string) file_get_contents($arq), true) ?: []) : [];
    if (!isset($l['sal'])) { $l['sal'] = bin2hex(random_bytes(16)); file_put_contents($arq, json_encode($l)); }
    return hash_hmac('sha256', $_SERVER['REMOTE_ADDR'] ?? '', $l['sal']);
  });
}
/** Conta tentativas por conexão (ou por $quem), sem guardar o endereço. Devolve false se passou do limite. */
function dentroDoLimite(string $tipo, int $max, int $segundos, bool $soma = true, ?string $quem = null): bool {
  return travado('limites', function () use ($tipo, $max, $segundos, $soma, $quem) {
    $arq = base() . '/limites.json';
    $l = is_file($arq) ? (json_decode((string) file_get_contents($arq), true) ?: []) : [];
    $l['sal'] ??= bin2hex(random_bytes(16));
    foreach ($l['n'] ?? [] as $k => $v) if ($v[1] < time()) unset($l['n'][$k]);
    $k = $tipo . ':' . hash_hmac('sha256', $quem ?? $_SERVER['REMOTE_ADDR'] ?? '', $l['sal']);
    $n = $l['n'][$k][0] ?? 0;
    if ($n >= $max) return false;
    if ($soma) $l['n'][$k] = [$n + 1, $l['n'][$k][1] ?? time() + $segundos];
    file_put_contents($arq, json_encode($l));
    return true;
  });
}
function mesmaOrigem(): bool {
  $o = $_SERVER['HTTP_ORIGIN'] ?? '';
  return $o !== '' && preg_replace('#^https?://#', '', $o) === ($_SERVER['HTTP_HOST'] ?? '');
}

// ---------- avaliações: um arquivo por avaliação, e publicas.json só com o que o site pode mostrar ----------
function pastaAvaliacoes(): string {
  $d = base() . '/avaliacoes';
  if (!is_dir($d) && !@mkdir($d, 0700) && !is_dir($d)) throw new RuntimeException('sem acesso às avaliações');
  return $d;
}
function arqAvaliacao(string $id): string {
  if (!preg_match('/^\d{8}-[0-9a-f]{16}$/D', $id)) throw new Recusado('Avaliação não encontrada.', 404);
  return pastaAvaliacoes() . "/$id.json";
}
function lerAvaliacao(string $id): array {
  $a = arqAvaliacao($id);
  return is_file($a) && ($r = json_decode((string) file_get_contents($a), true)) ? $r : throw new Recusado('Avaliação não encontrada.', 404);
}
function salvarAvaliacao(string $id, array $a): void { gravar(arqAvaliacao($id), $a); }
/** Todas, das mais novas para as mais antigas. */
function avaliacoes(): array {
  $r = [];
  foreach (glob(pastaAvaliacoes() . '/2*.json') ?: [] as $f) if ($a = json_decode((string) @file_get_contents($f), true)) $r[basename($f, '.json')] = $a;
  uasort($r, fn($a, $b) => $b['criado'] <=> $a['criado']);
  return $r;
}
function publicas(): array {
  $f = pastaAvaliacoes() . '/publicas.json';
  return is_file($f) ? (json_decode((string) file_get_contents($f), true) ?: []) : [];
}
/** Refaz a lista do que o site mostra. Chame com 'avaliacoes' travado. */
function refazPublicas(): void {
  $p = [];
  foreach (avaliacoes() as $x) if ($x['situacao'] === 'aprovada') $p[$x['ad']][] = ['nome' => $x['nome'], 'nota' => $x['nota'], 'texto' => $x['texto'], 'data' => date('Y-m-d', $x['criado'])]
    + (($x['resposta']['situacao'] ?? '') === 'aprovada' ? ['resposta' => ['texto' => $x['resposta']['texto'], 'data' => date('Y-m-d', $x['resposta']['criado'])]] : []);
  gravar(pastaAvaliacoes() . '/publicas.json', $p);
}
/** Aprova ou apaga ($aprova = false) e refaz a lista pública. Devolve true só na primeira aprovação. */
function decidirAvaliacao(string $id, bool $aprova): bool {
  return travado('avaliacoes', function () use ($id, $aprova) {
    $a = lerAvaliacao($id);
    if ($a['situacao'] === 'confirmar') throw new Recusado('O cliente ainda não confirmou esta avaliação.');
    if ($aprova) { unset($a['contato']); salvarAvaliacao($id, ['situacao' => 'aprovada'] + $a); } // o contato só servia para conferir
    elseif (!unlink(arqAvaliacao($id))) throw new RuntimeException('falha ao apagar avaliação');
    refazPublicas();
    return $aprova && $a['situacao'] === 'pendente';
  });
}

// ---------- confirmação do cliente: a avaliação nasce como 'confirmar' e só vira 'pendente' (chega ao Alex) pelo link do e-mail ----------
/** Manda o link ao cliente. Se o e-mail do site falhar, a avaliação vai direto ao Alex, com aviso, para não se perder: devolve false. */
function pedirConfirmacao(string $id): bool {
  $a = lerAvaliacao($id); $c = require __DIR__ . '/config.php';
  // nada do que o visitante escreveu vai no e-mail: ele pode ter digitado o endereço de outra pessoa
  $texto = "Olá! Recebemos uma avaliação de {$c['contatos'][$a['ad']]['titulo']} no RecomendoJB, com nota {$a['nota']} de 5, feita com este e-mail.\n\nPara confirmar que foi você, abra este link:\n{$c['site']}/confirmar/?c=$id." . codigo("confirmar:$id")
    . "\n\nDepois disso, o Alex, do RecomendoJB, confere a avaliação antes de publicar. O link vale " . DIAS_PARA_CONFIRMAR . " dias.\n\nSe não foi você, ignore este e-mail: sem a confirmação, a avaliação é apagada.\n";
  try {
    enviarEmail($a['contato'], 'confirme sua avaliação', $texto, caixaAviso() ?? throw new RuntimeException('falta cadastrar a caixa de e-mail que envia'), $c['email']);
    return true;
  } catch (SemDestino) {
    unlink(arqAvaliacao($id));
    throw new Recusado('Não conseguimos enviar para este e-mail. Confira o endereço.');
  } catch (Throwable $x) {
    error_log('RecomendoJB confirmação: ' . $x->getMessage());
    receberAvaliacao($id, ['sem_confirmacao' => $x->getMessage()]);
    return false;
  }
}
/** Passa a avaliação para a fila do Alex e avisa. Abrir o link de novo não repete o aviso. */
function receberAvaliacao(string $id, array $mais): void {
  $nova = travado('avaliacoes', function () use ($id, $mais) {
    $a = lerAvaliacao($id);
    if ($a['situacao'] !== 'confirmar') return null;
    salvarAvaliacao($id, ['situacao' => 'pendente'] + $mais + $a);
    return $a;
  });
  if ($nova) avisar('nova avaliação', "Chegou uma avaliação de {$nova['nota']} estrela(s) para o anúncio " . enderecoAnuncio($nova['ad']) . (isset($mais['confirmado']) ? "\nO cliente confirmou pelo e-mail." : "\nO cliente não confirmou: o e-mail com o link não saiu."));
}
function venceu(array $a): bool { return $a['situacao'] === 'confirmar' && time() - $a['criado'] > DIAS_PARA_CONFIRMAR * 86400; }
/** Apaga as que o cliente não confirmou a tempo. */
function faxinaAvaliacoes(): void {
  travado('avaliacoes', function () { foreach (avaliacoes() as $id => $a) if (venceu($a)) unlink(arqAvaliacao($id)); });
}

// ---------- resposta do anunciante: fica dentro da própria avaliação e também espera o Alex ----------
/** Código secreto de um link: só quem recebeu o link consegue usar. $de é o id da avaliação (responder) ou "confirmar:id". */
function codigo(string $de): string {
  $segredo = travado('respostas', function () {
    $f = base() . '/respostas.chave';
    if (!is_file($f)) { $m = umask(0077); $ok = file_put_contents("$f.tmp", bin2hex(random_bytes(32))) !== false && rename("$f.tmp", $f); umask($m); if (!$ok) throw new RuntimeException('falha ao criar a chave das respostas'); }
    return trim((string) file_get_contents($f));
  });
  if (strlen($segredo) < 64) throw new RuntimeException('respostas.chave inválida');
  return substr(hash_hmac('sha256', $de, $segredo), 0, 32);
}
function linkResposta(string $id): string { return 'https://' . preg_replace('/[^a-z0-9.:-]/i', '', $_SERVER['HTTP_HOST'] ?? '') . "/responder/?r=$id." . codigo($id); }
/** Título, e-mail e celular do anunciante, ou null se o anúncio saiu do ar (a lista vem do build). */
function anunciante(string $slug): ?array { return (require __DIR__ . '/config.php')['contatos'][$slug] ?? null; }
/** Texto que leva o link ao anunciante, por e-mail ou WhatsApp. */
function convite(string $id, array $a, string $titulo): string {
  return "Olá! $titulo recebeu uma avaliação no RecomendoJB.\n\n{$a['nome']} deu nota {$a['nota']} de 5" . ($a['texto'] !== '' ? " e escreveu:\n\"{$a['texto']}\"" : '.')
    . "\n\nPara agradecer ou responder, abra este link:\n" . linkResposta($id) . "\n\nA resposta aparece no seu anúncio, junto da avaliação, depois que o Alex, do RecomendoJB, conferir. O link é só seu: não repasse.";
}
/** Manda o link de resposta para o e-mail do anúncio e anota o resultado. Devolve true se o e-mail saiu. */
function convidar(string $id): bool {
  $a = lerAvaliacao($id); $c = anunciante($a['ad']);
  if ($a['situacao'] !== 'aprovada' || !$c || !filter_var($c['email'], FILTER_VALIDATE_EMAIL)) return false;
  try {
    $caixa = caixaAviso() ?? throw new RuntimeException('falta cadastrar a caixa de e-mail que envia');
    $dono = (require __DIR__ . '/config.php')['email'];
    enviarEmail($c['email'], 'você recebeu uma avaliação', convite($id, $a, $c['titulo']) . "\n\nSe não quiser receber estes avisos, responda este e-mail.\n", $caixa, $dono);
    $r = ['em' => time(), 'para' => $c['email']];
  } catch (Throwable $x) { error_log('RecomendoJB convite: ' . $x->getMessage()); $r = ['erro' => $x->getMessage()]; }
  travado('avaliacoes', function () use ($id, $r) { salvarAvaliacao($id, ['convite' => $r] + lerAvaliacao($id)); });
  return !isset($r['erro']);
}
/** Muda a resposta guardada na avaliação: $f recebe a atual (ou null) e devolve a nova (ou null, para apagar). */
function mudarResposta(string $id, callable $f): void {
  travado('avaliacoes', function () use ($id, $f) {
    $a = lerAvaliacao($id);
    if ($a['situacao'] !== 'aprovada') throw new Recusado('Avaliação não encontrada.', 404);
    $r = $f($a['resposta'] ?? null);
    unset($a['resposta']);
    salvarAvaliacao($id, $a + ($r ? ['resposta' => $r] : []));
    refazPublicas();
  });
}

// ---------- respostas em JSON (/envio/ e /avaliar/) ----------
/** Lê um campo de texto do formulário, sem caracteres invisíveis e dentro do tamanho. */
function limpa(string $nome, string $rotulo, int $max, bool $obrig, bool $linhas = false): string {
  $v = $_POST[$nome] ?? '';
  if (!is_string($v) || !mb_check_encoding($v, 'UTF-8')) throw new Recusado("Confira o campo $rotulo.");
  $v = trim(str_replace("\r\n", "\n", preg_replace('/[^\P{C}\n\r\t\x{200D}]/u', '', $v)));
  if (!$linhas) $v = preg_replace('/\s+/u', ' ', $v);
  if ($obrig && $v === '') throw new Recusado("Preencha o campo $rotulo.");
  if (mb_strlen($v) > $max) throw new Recusado("O campo $rotulo aceita até $max caracteres.");
  return $v;
}
function soDoSite(): void {
  if (!mesmaOrigem()) throw new Recusado('Envie pelo formulário do site.', 403);
  if (!$_POST) throw new Recusado('Arquivo grande demais.', 413); // o PHP descarta tudo quando passa do limite
}
/** Endereço atual do anúncio no site, ou null se ele não existe (a lista vem do build). */
function enderecoAnuncio(string $slug): ?string { return (require __DIR__ . '/config.php')['anuncios'][$slug] ?? null; }
/** Manda por uma caixa de e-mail da Hostinger ou do Gmail. Lança exceção se o servidor recusar algum passo. */
function smtp(string $caixa, string $senha, string $para, string $msg): void {
  $s = @stream_socket_client(getenv('RJB_SMTP') ?: (str_ends_with(strtolower($caixa), '@gmail.com') ? 'ssl://smtp.gmail.com:465' : 'ssl://smtp.hostinger.com:465'), $n, $erro, 8) ?: throw new RuntimeException("sem conexão com o servidor de e-mail: $erro");
  stream_set_timeout($s, 8);
  $diz = function (?string $cmd, int $espera, string $passo) use ($s): void {
    if ($cmd !== null) fwrite($s, "$cmd\r\n");
    do $l = (string) fgets($s, 1024); while (preg_match('/^\d{3}-/', $l));
    if ((int) $l !== $espera) throw new ($passo === 'destinatário' && in_array((int) $l, [550, 551, 553], true) ? SemDestino::class : RuntimeException::class)("o servidor de e-mail recusou ($passo): " . trim($l));
  };
  $diz(null, 220, 'conexão'); $diz('EHLO recomendojb.com.br', 250, 'apresentação'); $diz('AUTH LOGIN', 334, 'login');
  $diz(base64_encode($caixa), 334, 'login'); $diz(base64_encode($senha), 235, 'endereço ou senha da caixa');
  $diz("MAIL FROM:<$caixa>", 250, 'remetente'); $diz("RCPT TO:<$para>", 250, 'destinatário');
  $diz('DATA', 354, 'mensagem'); $diz("$msg\r\n.", 250, 'mensagem');
  fwrite($s, "QUIT\r\n"); fclose($s);
}
/** Caixa que manda os avisos, cadastrada em /aprovar/: email.txt na pasta privada, com o endereço na 1ª linha e a senha na 2ª. */
function caixaAviso(): ?array {
  $f = base() . '/email.txt';
  if (!is_file($f)) return null;
  $l = array_map('trim', file($f));
  return filter_var($l[0] ?? '', FILTER_VALIDATE_EMAIL) && ($l[1] ?? '') !== '' ? [$l[0], $l[1]] : throw new RuntimeException('email.txt precisa ter o endereço na 1ª linha e a senha na 2ª');
}
/** Manda um e-mail de texto pela caixa cadastrada ou, sem ela, pela hospedagem. Lança exceção se não sair. */
function enviarEmail(string $para, string $assunto, string $texto, ?array $caixa, string $respostaPara = ''): void {
  $assunto = '=?UTF-8?B?' . base64_encode("RecomendoJB: $assunto") . '?=';
  $corpo = chunk_split(base64_encode($texto));
  $host = preg_replace('/^www\.|[^a-z0-9.-]/i', '', $_SERVER['HTTP_HOST'] ?? '');
  $h = ['From' => 'RecomendoJB <' . ($caixa[0] ?? "nao-responda@$host") . '>', 'MIME-Version' => '1.0', 'Content-Type' => 'text/plain; charset=UTF-8', 'Content-Transfer-Encoding' => 'base64'] + ($respostaPara !== '' ? ['Reply-To' => $respostaPara] : []);
  if (!$caixa) { if (!@mail($para, $assunto, $corpo, $h)) throw new RuntimeException('a hospedagem recusou o envio'); return; }
  $h += ['To' => $para, 'Subject' => $assunto, 'Date' => date(DATE_RFC2822), 'Message-ID' => '<' . bin2hex(random_bytes(12)) . strrchr($caixa[0], '@') . '>'];
  smtp($caixa[0], $caixa[1], $para, implode('', array_map(fn($k, $v) => "$k: $v\r\n", array_keys($h), $h)) . "\r\n" . trim($corpo));
}
/** Avisa o Alex por e-mail. Falha no aviso nunca atrapalha quem enviou: devolve o erro, ou null se deu certo. */
function avisar(string $assunto, string $texto, ?array $caixa = null): ?string {
  try {
    $para = (require __DIR__ . '/config.php')['email'];
    if ($para === '') return 'nenhum e-mail configurado no site';
    $host = preg_replace('/[^a-z0-9.-]/i', '', $_SERVER['HTTP_HOST'] ?? '');
    enviarEmail($para, $assunto, "$texto\n\nVeja e decida em https://$host/aprovar/\n", $caixa ?? caixaAviso());
    return null;
  } catch (Throwable $x) { error_log('RecomendoJB aviso: ' . $x->getMessage()); return $x->getMessage(); }
}
function atende(callable $f): never {
  header('Content-Type: application/json; charset=utf-8');
  header('Cache-Control: no-store');
  header('X-Robots-Tag: noindex');
  try { $r = $f(); }
  catch (Recusado $x) { http_response_code($x->getCode() ?: 422); $r = ['erro' => $x->getMessage()]; }
  catch (Throwable $x) {
    error_log('RecomendoJB: ' . $x->getMessage());
    http_response_code(500); $r = ['erro' => 'Não foi possível guardar o envio agora. Tente mais tarde.'];
  }
  echo json_encode($r, JSON_UNESCAPED_UNICODE);
  exit;
}
