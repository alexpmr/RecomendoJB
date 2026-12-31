<?php
// Avaliações dos visitantes. GET devolve só as aprovadas; POST guarda uma nova, que só chega ao Alex depois de confirmada pelo link enviado ao e-mail do cliente (/confirmar/).
declare(strict_types=1);
require __DIR__ . '/../envio/lib.php';

function avaliar(): array {
  if (($_POST['site'] ?? '') !== '') throw new Recusado('Não foi possível enviar.'); // campo invisível, só robô preenche
  $ad = $_POST['ad'] ?? '';
  $url = is_string($ad) ? enderecoAnuncio($ad) : null;
  if (!$url) throw new Recusado('Anúncio não encontrado.', 404);
  if (!is_string($_POST['nota'] ?? null) || !preg_match('/^[1-5]$/D', $_POST['nota'])) throw new Recusado('Escolha de 1 a 5 estrelas.');
  $r = ['ad' => $ad, 'nota' => (int) $_POST['nota'], 'nome' => limpa('nome', 'Nome', 60, true),
    'texto' => limpa('texto', 'Comentário', 1500, false, true), 'contato' => limpa('email', 'Seu e-mail', 100, true)];
  if (!filter_var($r['contato'], FILTER_VALIDATE_EMAIL)) throw new Recusado('Confira o seu e-mail.');
  faxinaAvaliacoes();
  if (count(array_filter(avaliacoes(), fn($a) => $a['situacao'] !== 'aprovada')) >= MAX_AVALIACOES_PENDENTES) throw new Recusado('Não estamos recebendo avaliações no momento. Tente mais tarde.', 503);
  if (!dentroDoLimite('avaliar', MAX_AVALIACOES_POR_DIA, 86400)) throw new Recusado('Você já fez várias avaliações hoje. Tente de novo amanhã.', 429);
  if (!dentroDoLimite("avaliar-$ad", 3, 30 * 86400)) throw new Recusado('Esta conexão já avaliou este anunciante.', 429);
  if (!dentroDoLimite('confirmar', MAX_CONFIRMACOES_POR_DIA, 86400, true, strtolower($r['contato']))) throw new Recusado('Este e-mail já recebeu vários links hoje. Tente de novo amanhã.', 429);
  $id = date('Ymd') . '-' . bin2hex(random_bytes(8));
  salvarAvaliacao($id, $r + ['situacao' => 'confirmar', 'criado' => time(), 'conexao' => conexao()]);
  return ['ok' => true, 'confirmar' => pedirConfirmacao($id)];
}

atende(function () {
  if ($_SERVER['REQUEST_METHOD'] === 'POST') { soDoSite(); return avaliar(); }
  $p = publicas();
  if (is_string($_GET['ad'] ?? null)) return $p[$_GET['ad']] ?? [];
  return (object) array_map(fn($l) => [round(array_sum(array_column($l, 'nota')) / count($l), 1), count($l)], $p);
});
