<?php
// Avaliações dos visitantes. GET devolve só as aprovadas; POST guarda uma nova, à espera do Alex.
declare(strict_types=1);
require __DIR__ . '/../envio/lib.php';

function avaliar(): array {
  if (($_POST['site'] ?? '') !== '') throw new Recusado('Não foi possível enviar.'); // campo invisível, só robô preenche
  $ad = $_POST['ad'] ?? '';
  if (!is_string($ad) || !preg_match('/^[a-z0-9][a-z0-9_-]*$/D', $ad) || !is_file($_SERVER['DOCUMENT_ROOT'] . "/ad/$ad/index.html")) throw new Recusado('Anúncio não encontrado.', 404);
  if (!is_string($_POST['nota'] ?? null) || !preg_match('/^[1-5]$/D', $_POST['nota'])) throw new Recusado('Escolha de 1 a 5 estrelas.');
  $r = ['ad' => $ad, 'nota' => (int) $_POST['nota'], 'nome' => limpa('nome', 'Nome', 60, true),
    'texto' => limpa('texto', 'Comentário', 1500, false, true), 'contato' => limpa('contato', 'WhatsApp ou e-mail', 100, false)];
  if (count(array_filter(avaliacoes(), fn($a) => $a['situacao'] === 'pendente')) >= MAX_AVALIACOES_PENDENTES) throw new Recusado('Não estamos recebendo avaliações no momento. Tente mais tarde.', 503);
  if (!dentroDoLimite('avaliar', MAX_AVALIACOES_POR_DIA, 86400)) throw new Recusado('Você já fez várias avaliações hoje. Tente de novo amanhã.', 429);
  if (!dentroDoLimite("avaliar-$ad", 2, 30 * 86400)) throw new Recusado('Esta conexão já avaliou este anunciante.', 429);
  $id = date('Ymd') . '-' . bin2hex(random_bytes(8));
  salvarAvaliacao($id, $r + ['situacao' => 'pendente', 'criado' => time(), 'conexao' => conexao()]);
  avisar('nova avaliação', "Chegou uma avaliação de {$r['nota']} estrela(s) para o anúncio /ad/$ad/");
  return ['ok' => true];
}

atende(function () {
  if ($_SERVER['REQUEST_METHOD'] === 'POST') { soDoSite(); return avaliar(); }
  $p = publicas();
  if (is_string($_GET['ad'] ?? null)) return $p[$_GET['ad']] ?? [];
  return (object) array_map(fn($l) => [round(array_sum(array_column($l, 'nota')) / count($l), 1), count($l)], $p);
});
