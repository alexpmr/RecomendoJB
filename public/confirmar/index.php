<?php
// O cliente confirma a avaliação pelo link que recebeu por e-mail; só então ela chega ao Alex em /aprovar/.
// Abrir o link não basta, é preciso tocar no botão: antivírus e provedores abrem os links dos e-mails sozinhos.
declare(strict_types=1);
require __DIR__ . '/../envio/lib.php';
require __DIR__ . '/../envio/pagina.php';

$mostra = fn(string $t, string $x, int $http = 200) => pagina("<section class=\"caixa estreita\"><h1>$t</h1>$x</section>", $http, 'Confirmar avaliação');
$inicio = '<p><a href="/">Ir para o RecomendoJB</a></p>';
try {
  $c = $_GET['c'] ?? '';
  if (!is_string($c) || !preg_match('/^(\d{8}-[0-9a-f]{16})\.([0-9a-f]{32})$/D', $c, $m) || !hash_equals(codigo("confirmar:$m[1]"), $m[2])) throw new Recusado('Confira se o link foi copiado inteiro.', 404);
  $id = $m[1];
  try { $a = lerAvaliacao($id); } catch (Recusado) { $a = null; }
  if (!$a || venceu($a)) throw new Recusado('Esta avaliação não está mais guardada. Se o prazo de ' . DIAS_PARA_CONFIRMAR . ' dias passou, avalie de novo no site.', 404);
  if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    soDoSite();
    receberAvaliacao($id, ['confirmado' => time()]);
    header("Location: /confirmar/?c=$c", true, 303); exit;
  }
  $url = enderecoAnuncio($a['ad']); $nome = h(anunciante($a['ad'])['titulo'] ?? $a['ad']);
  $volta = $url ? '<p><a href="' . h($url) . '">Voltar ao anúncio</a></p>' : $inicio;
  if ($a['situacao'] === 'aprovada') $mostra('Avaliação publicada', "<p>Sua avaliação de $nome já está no site. Obrigado!</p>$volta");
  if ($a['situacao'] !== 'confirmar') $mostra('Avaliação confirmada', "<p>Obrigado! Sua avaliação de $nome chegou ao Alex e aparece no site depois que ele aprovar.</p>$volta");
  $mostra('Confirme sua avaliação', "<p>Sua avaliação de <strong>$nome</strong>:</p><blockquote><p><strong>" . h($a['nome']) . '</strong></p><p><span class="estrelinhas" role="img" aria-label="Nota ' . $a['nota'] . ' de 5">' . str_repeat('★', $a['nota']) . str_repeat('☆', 5 - $a['nota']) . '</span></p>' . ($a['texto'] !== '' ? '<p>' . nl2br(h($a['texto'])) . '</p>' : '') . '</blockquote>'
    . '<form method="post" class="comentar"><input type="hidden" name="ok" value="1"><button class="botao">Confirmar minha avaliação</button></form><p>Se não foi você que escreveu, feche esta página: sem a confirmação, a avaliação é apagada.</p>');
} catch (Recusado $x) {
  $mostra('Este link não funciona', '<p>' . h($x->getMessage()) . "</p>$inicio", $x->getCode() ?: 422);
} catch (Throwable $x) {
  error_log('RecomendoJB confirmar: ' . $x->getMessage());
  $mostra('Não deu certo agora', "<p>Tente de novo mais tarde.</p>$inicio", 500);
}
