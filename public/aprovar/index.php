<?php
// Painel do Alex: ver, aprovar ou recusar pedidos de anúncio, avaliações e respostas de anunciantes.
declare(strict_types=1);
require __DIR__ . '/../envio/lib.php';
require __DIR__ . '/../envio/pagina.php';

const VALIDADE_LINK = 7 * 86400;
function volta(string $para = '/aprovar/'): never { header("Location: $para", true, 303); exit; }
function entrega(string $arq, string $tipo, ?string $baixar = null): never {
  header("Content-Type: $tipo");
  if ($baixar) header("Content-Disposition: attachment; filename=\"$baixar\"");
  $tam = filesize($arq); $ini = 0; $fim = $tam - 1;
  header('Accept-Ranges: bytes');
  if (preg_match('/^bytes=(\d+)-(\d*)$/', $_SERVER['HTTP_RANGE'] ?? '', $m) && (int) $m[1] < $tam) { // o Safari só toca vídeo assim
    $ini = (int) $m[1]; if ($m[2] !== '') $fim = min($fim, (int) $m[2]);
    http_response_code(206); header("Content-Range: bytes $ini-$fim/$tam");
  }
  header('Content-Length: ' . max(0, $fim - $ini + 1));
  while (ob_get_level()) ob_end_clean();
  $f = fopen($arq, 'rb'); fseek($f, $ini);
  for ($r = $fim - $ini + 1; $r > 0 && !feof($f) && !connection_aborted(); $r -= strlen($b)) { $b = fread($f, min(262144, $r)); echo $b; flush(); }
  exit;
}

/** Link privado que o Alex cola na conversa para o Claude baixar o pedido aprovado. */
function pacote(string $id, string $token): never {
  $e = ler($id);
  if ($e['situacao'] !== 'aprovado' || !hash_equals($e['link'] ?? '', hash('sha256', $token)) || time() > ($e['link_ate'] ?? 0)) throw new Recusado('Link vencido ou inválido. Gere outro no painel.', 404);
  $tmp = tempnam(base(), 'zip');
  register_shutdown_function(fn() => @unlink($tmp));
  $z = new ZipArchive();
  if ($z->open($tmp, ZipArchive::OVERWRITE) !== true) throw new RuntimeException('falha no zip');
  $z->addFromString('dados.json', json_encode(['campos' => $e['campos'], 'arquivos' => $e['arquivos'], 'enviado_em' => date('Y-m-d', $e['criado'])], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT));
  foreach ($e['arquivos'] as $a) { $z->addFile(pasta($id) . "/{$a['nome']}", $a['nome']); $z->setCompressionName($a['nome'], ZipArchive::CM_STORE); }
  $z->close();
  entrega($tmp, 'application/zip', "anuncio-$id.zip");
}

/** A senha nasce do arquivo senha.txt, criado pelo Alex na pasta privada, e passa a valer só como hash. */
function senhaHash(): ?string {
  $txt = base() . '/senha.txt'; $hash = base() . '/senha.hash';
  if (is_file($txt)) {
    $s = trim((string) file_get_contents($txt));
    if (mb_strlen($s) < 10) throw new Recusado('A senha em senha.txt precisa ter pelo menos 10 caracteres.');
    guardarSenha($s);
    if (!unlink($txt)) throw new RuntimeException('não foi possível apagar senha.txt');
  }
  return is_file($hash) ? trim((string) file_get_contents($hash)) : null;
}

/** Cadastro ou troca da senha pelo site. Só quem mexe na pasta privada cria o codigo.txt; ele vale 24 horas e uma vez. */
function criarSenha(mixed $codigo, bool $posta): never {
  $f = base() . '/codigo.txt';
  if (!dentroDoLimite('codigo', 20, 900)) throw new Recusado('Muitas tentativas. Espere 15 minutos.', 429);
  $certo = is_file($f) && time() - filemtime($f) < 86400 ? trim((string) file_get_contents($f)) : '';
  if (strlen($certo) < 20 || !is_string($codigo) || !hash_equals($certo, $codigo)) throw new Recusado('Este link de cadastro já foi usado ou venceu.', 404);
  $aviso = '';
  if ($posta) {
    $s = $_POST['nova'] ?? '';
    if (!is_string($s) || mb_strlen(trim($s)) < 10) $aviso = 'Use pelo menos 10 caracteres.';
    elseif ($s !== ($_POST['repete'] ?? '')) $aviso = 'As duas senhas estão diferentes.';
    else {
      if (!unlink($f)) throw new RuntimeException('não foi possível apagar codigo.txt');
      guardarSenha(trim($s));
      volta();
    }
  }
  pagina('<form method="post" class="caixa estreita comentar"><h1>Crie sua senha</h1><p>Ela abre a área administrativa, onde você aprova anúncios e avaliações. Use pelo menos 10 caracteres e não repita a senha de outro site.</p>' . ($aviso ? '<p class="aviso" role="alert">' . h($aviso) . '</p>' : '') . '<label>Senha nova <input type="password" name="nova" required minlength="10" autofocus autocomplete="new-password"></label><label>Repita a senha <input type="password" name="repete" required minlength="10" autocomplete="new-password"></label><button class="botao">Salvar senha</button></form>', $aviso ? 422 : 200);
}
function guardarSenha(string $s): void {
  $hash = base() . '/senha.hash';
  if (file_put_contents($hash, password_hash($s, PASSWORD_DEFAULT)) === false) throw new RuntimeException('falha ao guardar a senha');
  chmod($hash, 0600);
}

try {
  if (isset($_GET['pacote'], $_GET['t']) && is_string($_GET['pacote']) && is_string($_GET['t'])) pacote($_GET['pacote'], $_GET['t']);

  $https = ($_SERVER['HTTPS'] ?? '') === 'on' || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
  session_name('rjb');
  session_set_cookie_params(['lifetime' => 0, 'path' => '/aprovar/', 'httponly' => true, 'secure' => $https, 'samesite' => 'Strict']);
  ini_set('session.use_strict_mode', '1');
  session_start();
  $hash = senhaHash();
  $posta = $_SERVER['REQUEST_METHOD'] === 'POST';
  if ($posta && !mesmaOrigem()) throw new Recusado('Pedido inválido.', 403);
  if (isset($_GET['codigo'])) criarSenha($_GET['codigo'], $posta);
  if (!$hash) pagina('<section class="caixa estreita"><h1>Falta criar a senha</h1><p>Abra o link de cadastro que você recebeu. Sem o link, crie um arquivo <strong>senha.txt</strong> com a senha (10 caracteres ou mais) na pasta <strong>' . h(basename(base())) . '</strong>, que fica ao lado de <strong>public_html</strong> no gerenciador de arquivos da Hostinger, e recarregue esta página. O arquivo é apagado sozinho.</p></section>', 503);

  // trocar a senha encerra as sessões abertas
  $dentro = isset($_SESSION['ok']) && hash_equals($_SESSION['ok'], hash('sha256', $hash)) && time() - $_SESSION['visto'] < 7200;
  if (!$dentro) {
    $aviso = '';
    if ($posta && isset($_POST['senha'])) {
      if (!dentroDoLimite('senha', 5, 900)) $aviso = 'Muitas tentativas. Espere 15 minutos.';
      elseif (password_verify(trim((string) $_POST['senha']), $hash)) {
        session_regenerate_id(true);
        $_SESSION = ['ok' => hash('sha256', $hash), 'visto' => time(), 'csrf' => bin2hex(random_bytes(24))];
        volta();
      } else $aviso = 'Senha incorreta.';
    }
    pagina('<form method="post" class="caixa estreita comentar"><h1>Área administrativa</h1>' . ($aviso ? '<p class="aviso" role="alert">' . h($aviso) . '</p>' : '') . '<label>Senha <input type="password" name="senha" required autofocus autocomplete="current-password"></label><button class="botao">Entrar</button></form>', $aviso ? 403 : 200);
  }
  $_SESSION['visto'] = time();
  $csrf = $_SESSION['csrf'];

  if (isset($_GET['arquivo'], $_GET['id'])) {
    foreach (ler((string) $_GET['id'])['arquivos'] as $a) if ($a['nome'] === $_GET['arquivo']) { session_write_close(); entrega(pasta((string) $_GET['id']) . "/{$a['nome']}", $a['tipo']); }
    throw new Recusado('Arquivo não encontrado.', 404);
  }

  if ($posta) {
    if (!hash_equals($csrf, (string) ($_POST['csrf'] ?? ''))) throw new Recusado('A página expirou. Volte e tente de novo.', 403);
    $id = (string) ($_POST['id'] ?? '');
    switch ($_POST['acao'] ?? '') {
      case 'testar-aviso': // no máximo 10 por hora
        $_SESSION['aviso'] = dentroDoLimite('aviso', 10, 3600) ? (avisar('teste do aviso', 'Se você está lendo isto, os avisos estão funcionando.') ?? '') : 'muitos testes seguidos, espere uma hora';
        volta('/aprovar/#avisos');
      case 'guardar-caixa': // só guarda se o envio de teste funcionar
        $c = trim((string) ($_POST['caixa'] ?? '')); $s = trim((string) ($_POST['senha-caixa'] ?? ''));
        if (!filter_var($c, FILTER_VALIDATE_EMAIL) || $s === '' || preg_match('/[\r\n]/', $c . $s)) throw new Recusado('Confira o endereço e a senha da caixa de e-mail.');
        if (str_ends_with(strtolower($c), '@gmail.com')) $s = str_replace(' ', '', $s); // o Google mostra a senha de app em blocos
        $erro = dentroDoLimite('aviso', 10, 3600) ? avisar('teste do aviso', 'Se você está lendo isto, os avisos estão funcionando.', [$c, $s]) : 'muitos testes seguidos, espere uma hora';
        if ($erro === null) {
          $f = base() . '/email.txt'; $m = umask(0077);
          $ok = file_put_contents("$f.tmp", "$c\n$s\n") !== false && rename("$f.tmp", $f); umask($m);
          if (!$ok) throw new RuntimeException('falha ao guardar a caixa de e-mail');
        }
        $_SESSION['aviso'] = $erro ?? '';
        volta('/aprovar/#avisos');
      case 'sair': $_SESSION = []; session_destroy(); volta();
      case 'aprovar': // também renova o link de um pedido já aprovado
        $token = bin2hex(random_bytes(24));
        travado('envio', function () use ($id, $token) {
          $e = ler($id);
          if (!in_array($e['situacao'], ['pendente', 'aprovado'], true)) throw new Recusado('Este pedido ainda não foi concluído.');
          $e['situacao'] = 'aprovado'; $e['aprovado'] ??= time();
          $e['link'] = hash('sha256', $token); $e['link_ate'] = time() + VALIDADE_LINK;
          salvar(pasta($id), $e);
        });
        $_SESSION['link'] = [$id, "https://{$_SERVER['HTTP_HOST']}/aprovar/?pacote=$id&t=$token"];
        volta("/aprovar/#p-$id");
      case 'apagar':
        if (($_POST['certeza'] ?? '') !== 'sim') throw new Recusado('Marque "tenho certeza" para apagar.');
        travado('envio', fn() => apagar($id)); volta();
      case 'publicar-avaliacao': // na primeira vez, o anunciante recebe o link de resposta; se o e-mail não sair, o painel mostra o cartão com o WhatsApp
        volta(decidirAvaliacao($id, true) && !convidar($id) ? "/aprovar/#a-$id" : '/aprovar/#avaliacoes');
      case 'mandar-convite': convidar($id); volta("/aprovar/#a-$id");
      case 'publicar-resposta':
        mudarResposta($id, function (?array $r) {
          if (!$r || !hash_equals(md5($r['texto']), (string) ($_POST['versao'] ?? ''))) throw new Recusado('O anunciante mudou a resposta. Volte e leia de novo antes de publicar.', 409);
          return ['situacao' => 'aprovada'] + $r;
        });
        volta('/aprovar/#respostas');
      case 'apagar-resposta':
        if (($_POST['certeza'] ?? '') !== 'sim') throw new Recusado('Marque "tenho certeza" para apagar.');
        mudarResposta($id, fn(?array $r) => ($r['situacao'] ?? '') === 'aprovada' ? throw new Recusado('Resposta publicada não sai por aqui.') : null); // evita clique por engano
        volta('/aprovar/#respostas');
      case 'apagar-avaliacao':
        if (($_POST['certeza'] ?? '') !== 'sim') throw new Recusado('Marque "tenho certeza" para apagar.');
        if (lerAvaliacao($id)['situacao'] !== 'pendente') throw new Recusado('Avaliação publicada não sai por aqui.'); // evita clique por engano
        decidirAvaliacao($id, false); volta('/aprovar/#avaliacoes');
    }
    throw new Recusado('Pedido inválido.');
  }

  faxina(); faxinaAvaliacoes();
  $botao = fn($acao, $id, $txt, $cls = '', $extra = '') => "<form method=\"post\"><input type=\"hidden\" name=\"csrf\" value=\"$csrf\"><input type=\"hidden\" name=\"id\" value=\"" . h($id) . "\">$extra<button class=\"botao $cls\" name=\"acao\" value=\"$acao\">$txt</button></form>";
  $certeza = '<label class="marca"><input type="checkbox" name="certeza" value="sim" required> Tenho certeza</label>';
  $cartao = function (string $id, array $e) use ($botao, $certeza): string {
    $o = '<article class="caixa" id="p-' . h($id) . '"><h2>' . h($e['campos']['titulo']) . '</h2><p class="publicado">Enviado em ' . date('d/m/Y \à\s H:i', $e['criado']) . '</p><dl>';
    foreach (CAMPOS as $n => [$rotulo]) if ($n !== 'titulo' && isset($e['campos'][$n])) $o .= '<div><dt>' . h($rotulo) . '</dt><dd>' . nl2br(h($e['campos'][$n])) . '</dd></div>';
    $o .= '</dl><div class="midias">';
    foreach ($e['arquivos'] as $a) {
      $u = h('/aprovar/?id=' . rawurlencode($id) . '&arquivo=' . rawurlencode($a['nome']));
      $o .= $a['grupo'] === 'video' ? "<video controls preload=\"metadata\" src=\"$u\"></video>" : "<a href=\"$u\" target=\"_blank\"><img loading=\"lazy\" src=\"$u\" alt=\"" . h($a['grupo'] === 'logo' ? 'Logo' : 'Foto enviada') . '"></a>';
    }
    $o .= '</div>';
    if (($_SESSION['link'][0] ?? '') === $id) {
      $o .= '<div class="aviso"><p><strong>Aprovado.</strong> Copie a frase abaixo e cole na conversa com o Claude. O link vale 7 dias.</p><textarea readonly rows="3">Publique este anúncio aprovado: ' . h($_SESSION['link'][1]) . '</textarea></div>';
      unset($_SESSION['link']);
    }
    return $o . '<div class="acoes">' . ($e['situacao'] === 'pendente' ? $botao('aprovar', $id, 'Aprovar', 'zap') . $botao('apagar', $id, 'Recusar e apagar', 'claro', $certeza) : $botao('aprovar', $id, 'Gerar novo link', 'claro') . $botao('apagar', $id, 'Já publicado, apagar daqui', 'claro', $certeza)) . '</div></article>';
  };
  $avs = avaliacoes();
  $textoResposta = fn(array $r): string => '<div class="resposta"><p><strong>Resposta do anunciante</strong> em ' . date('d/m/Y \à\s H:i', $r['criado']) . '</p><p>' . nl2br(h($r['texto'])) . '</p></div>';
  // numa avaliação publicada: a resposta que já existe ou como fazer o link chegar ao anunciante
  $contatoAnunciante = function (string $id, array $a) use ($botao, $textoResposta): string {
    if ($r = $a['resposta'] ?? null) return $r['situacao'] === 'pendente' ? '<p><a href="#respostas">O anunciante respondeu e espera sua decisão.</a></p>' : $textoResposta($r);
    if (!$c = anunciante($a['ad'])) return '';
    $v = $a['convite'] ?? [];
    $estado = isset($v['em']) ? 'O link para responder foi enviado para <strong>' . h($v['para']) . '</strong> em ' . date('d/m/Y \à\s H:i', $v['em']) . '.'
      : (isset($v['erro']) ? 'O e-mail com o link para responder não saiu: ' . h($v['erro']) . '.' : ($c['email'] === '' ? 'Este anúncio não tem e-mail. Mande o link para responder pelo WhatsApp.' : 'O link para responder ainda não foi enviado.'));
    $zap = $c['fone'] === '' ? '' : '<a class="botao zap" target="_blank" rel="noopener noreferrer" href="' . h('https://wa.me/55' . $c['fone'] . '?text=' . rawurlencode(convite($id, $a, $c['titulo']))) . '">Mandar link pelo WhatsApp</a>';
    return '<div class="aviso"><p>' . $estado . '</p><div class="acoes">' . $zap . ($c['email'] === '' ? '' : $botao('mandar-convite', $id, isset($v['em']) ? 'Reenviar e-mail' : 'Enviar e-mail', 'claro')) . '</div>'
      . '<details><summary>Ver o link</summary><p>' . h(linkResposta($id)) . '</p></details></div>';
  };
  $avaliacao = function (string $id, array $a) use ($botao, $certeza, $avs, $contatoAnunciante): string {
    $iguais = count(array_filter($avs, fn($x) => $x['ad'] === $a['ad'] && $x['conexao'] === $a['conexao'])) - 1;
    $pendente = $a['situacao'] === 'pendente';
    return '<article class="caixa" id="a-' . h($id) . '"><h3><a href="' . h(enderecoAnuncio($a['ad']) ?? '/ad/') . '" target="_blank">' . h($a['ad']) . '</a></h3><p><strong class="estrelinhas">' . str_repeat('★', $a['nota']) . str_repeat('☆', 5 - $a['nota']) . '</strong> ' . $a['nota'] . ' de 5, por <strong>' . h($a['nome']) . '</strong> em ' . date('d/m/Y \à\s H:i', $a['criado']) . '</p>'
      . ($a['texto'] !== '' ? '<p>' . nl2br(h($a['texto'])) . '</p>' : '') . (($a['contato'] ?? '') !== '' ? '<p>' . (isset($a['confirmado']) ? 'E-mail confirmado pelo cliente' : 'Contato, só para você conferir') . ': ' . h($a['contato']) . '</p>' : '')
      . ($pendente && isset($a['sem_confirmacao']) ? '<p class="aviso">O cliente não confirmou o e-mail, porque o link não saiu: ' . h($a['sem_confirmacao']) . '.</p>' : '') . ($pendente ? '' : $contatoAnunciante($id, $a))
      . ($pendente && $iguais > 0 ? '<p class="aviso">Atenção: há outra avaliação deste anúncio vinda da mesma conexão de internet.</p>' : '')
      . ($pendente ? '<div class="acoes">' . $botao('publicar-avaliacao', $id, 'Publicar', 'zap') . $botao('apagar-avaliacao', $id, 'Recusar e apagar', 'claro', $certeza) . '</div>' : '') . '</article>';
  };
  $resposta = fn(string $id, array $a): string => '<article class="caixa"><h3><a href="' . h(enderecoAnuncio($a['ad']) ?? '/ad/') . '" target="_blank">' . h($a['ad']) . '</a></h3><p><strong class="estrelinhas">' . str_repeat('★', $a['nota']) . str_repeat('☆', 5 - $a['nota']) . '</strong> Avaliação de <strong>' . h($a['nome']) . '</strong></p>' . ($a['texto'] !== '' ? '<p>' . nl2br(h($a['texto'])) . '</p>' : '')
    . $textoResposta($a['resposta']) . '<div class="acoes">' . $botao('publicar-resposta', $id, 'Publicar resposta', 'zap', '<input type="hidden" name="versao" value="' . md5($a['resposta']['texto']) . '">') . $botao('apagar-resposta', $id, 'Recusar e apagar resposta', 'claro', $certeza) . '</div></article>';
  $secao = fn($ancora, $t, $x, $f) => "<h2 id=\"$ancora\" class=\"grupo\">$t (" . count($x) . ')</h2>' . ($x ? implode('', array_map($f, array_keys($x), $x)) : '<p>Nada aqui.</p>');
  $l = todos(); $o = '<div class="acoes cab"><h1>Área administrativa</h1>' . $botao('sair', '', 'Sair', 'claro') . '</div>';
  $so = fn($x, $s) => array_filter($x, fn($e) => $e['situacao'] === $s);
  $partes = [ // âncora => [título, itens, como mostrar]
    'pedidos' => ['Anúncios esperando sua decisão', $so($l, 'pendente'), $cartao],
    'avaliacoes' => ['Avaliações esperando sua decisão', $so($avs, 'pendente'), $avaliacao],
    'respostas' => ['Respostas de anunciantes esperando sua decisão', array_filter($avs, fn($a) => ($a['resposta']['situacao'] ?? '') === 'pendente'), $resposta],
    'aprovados' => ['Anúncios aprovados', $so($l, 'aprovado'), $cartao],
    'publicadas' => ['Avaliações publicadas', $so($avs, 'aprovada'), $avaliacao],
  ];
  $o .= '<nav class="fichas" aria-label="Seções">' . implode('', array_map(fn($a, $p) => "<a href=\"#$a\">$p[0] <b>" . count($p[1]) . '</b></a>', array_keys($partes), $partes)) . '</nav>';
  foreach ($partes as $a => $p) $o .= $secao($a, ...$p);
  if ($n = count($so($avs, 'confirmar'))) $o = str_replace('<h2 id="respostas"', '<p>' . ($n === 1 ? 'Mais 1 avaliação espera' : "Mais $n avaliações esperam") . ' o cliente confirmar pelo e-mail.</p><h2 id="respostas"', $o);
  $temCaixa = is_file(base() . '/email.txt');
  $o .= '<h2 id="avisos" class="grupo">Avisos por e-mail</h2><section class="caixa">';
  if (isset($_SESSION['aviso'])) $o .= '<p class="aviso" role="status">' . ($_SESSION['aviso'] === '' ? 'O teste foi enviado. Confira a caixa de entrada e o spam.' : 'O teste não saiu: ' . h($_SESSION['aviso']) . '.') . '</p>';
  unset($_SESSION['aviso']);
  $o .= '<p>' . ($temCaixa ? 'Os avisos saem por <strong>' . h(caixaAviso()[0]) . '</strong>.' : 'Falta cadastrar a caixa de e-mail que envia os avisos. Sem ela, eles podem não chegar.') . '</p>' . ($temCaixa ? '<div class="acoes">' . $botao('testar-aviso', '', 'Enviar e-mail de teste', 'claro') . '</div>' : '')
    . '<details' . ($temCaixa ? '' : ' open') . '><summary>' . ($temCaixa ? 'Trocar a caixa de e-mail' : 'Cadastrar a caixa de e-mail') . '</summary><form method="post" class="comentar"><input type="hidden" name="csrf" value="' . $csrf . '"><label>Endereço <input type="email" name="caixa" required autocomplete="off"></label><label>Senha <input type="password" name="senha-caixa" required autocomplete="off"></label><p>Use uma caixa criada na Hostinger. Do Gmail, só funciona uma <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener noreferrer">senha de app</a>, nunca a senha normal.</p><button class="botao" name="acao" value="guardar-caixa">Testar e salvar</button></form></details></section>';
  pagina($o);
} catch (Recusado $x) {
  pagina('<section class="caixa estreita"><h1>Não deu certo</h1><p>' . h($x->getMessage()) . '</p><p><a href="/aprovar/">Voltar ao painel</a></p></section>', $x->getCode() ?: 422);
} catch (Throwable $x) {
  error_log('RecomendoJB painel: ' . $x->getMessage());
  pagina('<section class="caixa estreita"><h1>Erro no painel</h1><p>A pasta privada dos envios não pôde ser usada. Confira as permissões na Hostinger.</p></section>', 500);
}
