<?php
// Recebe o formulário "Como anunciar aqui": cria o envio, recebe os arquivos um a um e conclui.
declare(strict_types=1);
require __DIR__ . '/lib.php';

function criar(): array {
  if (($_POST['site'] ?? '') !== '') throw new Recusado('Não foi possível enviar.'); // campo invisível, só robô preenche
  $c = [];
  foreach (CAMPOS as $n => [$rotulo, $max, $obrig]) {
    $v = limpa($n, $rotulo, $max, $obrig, in_array($n, ['descricao', 'horario'], true));
    if ($v !== '') $c[$n] = $v;
  }
  if (strlen(preg_replace('/\D/', '', $c['whatsapp'])) < 8) throw new Recusado('Confira o número de celular/WhatsApp, com DDD.');
  if (isset($c['mapa']) && !preg_match('#^https?://\S+$#i', $c['mapa'])) throw new Recusado('Em Localização, cole um link que comece com https://');
  if (($_POST['aceite'] ?? '') !== 'sim') throw new Recusado('Marque a autorização no fim do formulário.');
  if (!dentroDoLimite('envio', MAX_ENVIOS_POR_DIA, 86400)) throw new Recusado('Você já fez vários envios hoje. Tente de novo amanhã.', 429);
  faxina();
  if (ocupadoMB() > MAX_DISCO_MB) throw new Recusado('Não estamos recebendo envios no momento. Tente mais tarde.', 503);

  $id = date('Ymd') . '-' . bin2hex(random_bytes(8));
  $chave = bin2hex(random_bytes(24));
  $d = base() . "/envios/$id";
  if (!mkdir($d, 0700, true)) throw new RuntimeException('falha ao criar envio');
  salvar($d, ['situacao' => 'incompleto', 'criado' => time(), 'chave' => hash('sha256', $chave), 'campos' => $c, 'arquivos' => []]);
  return ['id' => $id, 'chave' => $chave];
}

/** Só quem criou o envio, e só enquanto ele não foi concluído, pode mexer nele. */
function doVisitante(string $id): array {
  $e = ler($id);
  if ($e['situacao'] !== 'incompleto' || !hash_equals($e['chave'], hash('sha256', (string) ($_POST['chave'] ?? '')))) throw new Recusado('Envio não encontrado.', 404);
  return $e;
}

function arquivo(string $id): array {
  $f = $_FILES['arquivo'] ?? null;
  if (!is_array($f) || !is_int($f['error'])) throw new Recusado('Arquivo não recebido.');
  if (in_array($f['error'], [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true)) throw new Recusado('Arquivo grande demais.', 413);
  if ($f['error'] !== UPLOAD_ERR_OK || !is_uploaded_file($f['tmp_name'])) throw new Recusado('O arquivo não chegou inteiro. Tente de novo.');
  $mime = (new finfo(FILEINFO_MIME_TYPE))->file($f['tmp_name']); // tipo verdadeiro, não o que o navegador diz
  if (!isset(TIPOS[$mime])) throw new Recusado('Use fotos JPG, PNG ou WebP e vídeos MP4 ou MOV.', 415);
  [$ext, $mb] = TIPOS[$mime];
  if ($f['size'] > $mb * 1048576) throw new Recusado("Arquivo grande demais: o limite é $mb MB.", 413);
  $foto = str_starts_with($mime, 'image/');
  if ($foto && !@getimagesize($f['tmp_name'])) throw new Recusado('Esta foto não pôde ser lida.', 415);
  $logo = ($_POST['tipo'] ?? '') === 'logo';
  if ($logo && !$foto) throw new Recusado('A logo precisa ser uma imagem.', 415);

  return travado('envio', function () use ($id, $f, $mime, $ext, $foto, $logo) {
    $e = doVisitante($id);
    $grupo = $logo ? 'logo' : ($foto ? 'foto' : 'video');
    $n = count(array_filter($e['arquivos'], fn($a) => $a['grupo'] === $grupo));
    if ($n >= ['logo' => 1, 'foto' => MAX_FOTOS, 'video' => MAX_VIDEOS][$grupo]) throw new Recusado('Limite de arquivos atingido.');
    if (ocupadoMB() > MAX_DISCO_MB) throw new Recusado('Não estamos recebendo arquivos no momento.', 503);
    $nome = "$grupo-" . ($n + 1) . ".$ext";
    if (!move_uploaded_file($f['tmp_name'], pasta($id) . "/$nome")) throw new RuntimeException('falha ao guardar arquivo');
    $e['arquivos'][] = ['nome' => $nome, 'grupo' => $grupo, 'tipo' => $mime];
    salvar(pasta($id), $e);
    return ['ok' => true];
  });
}

function concluir(string $id): array {
  $e = travado('envio', function () use ($id) {
    $e = doVisitante($id);
    $e['situacao'] = 'pendente';
    unset($e['chave']);
    salvar(pasta($id), $e);
    return $e;
  });
  avisar('novo pedido de anúncio', "Chegou um pedido de anúncio: {$e['campos']['titulo']}");
  return ['ok' => true];
}

atende(function () {
  if ($_SERVER['REQUEST_METHOD'] !== 'POST') throw new Recusado('Use o formulário em /sobre-este-site/.', 405);
  soDoSite();
  $id = is_string($_POST['id'] ?? null) ? $_POST['id'] : '';
  return match ($_POST['acao'] ?? '') {
    'criar' => criar(),
    'arquivo' => arquivo($id),
    'concluir' => concluir($id),
    default => throw new Recusado('Pedido inválido.'),
  };
});
