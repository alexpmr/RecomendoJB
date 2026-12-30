<?php
// O anunciante responde a uma avaliação pelo link que recebeu. A resposta espera o Alex em /aprovar/.
declare(strict_types=1);
require __DIR__ . '/../envio/lib.php';
require __DIR__ . '/../envio/pagina.php';

const MAX_RESPOSTA = 1000;
$fim = fn(string $t, string $x, int $http = 200) => pagina("<section class=\"caixa estreita\"><h1>$t</h1><p>" . h($x) . '</p><p><a href="/">Ir para o RecomendoJB</a></p></section>', $http, 'Responder avaliação');
try {
  $r = $_GET['r'] ?? '';
  if (!is_string($r) || !preg_match('/^(\d{8}-[0-9a-f]{16})\.([0-9a-f]{32})$/D', $r, $m) || !hash_equals(codigoResposta($m[1]), $m[2])) throw new Recusado('Confira se o link foi copiado inteiro.', 404);
  $id = $m[1]; $a = lerAvaliacao($id); $c = anunciante($a['ad']); $url = enderecoAnuncio($a['ad']);
  if ($a['situacao'] !== 'aprovada' || !$c || !$url) throw new Recusado('Esta avaliação não está mais no site.', 404);
  $aviso = ''; $texto = $a['resposta']['texto'] ?? '';
  if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    soDoSite();
    try {
      $texto = is_string($_POST['texto'] ?? null) ? $_POST['texto'] : '';
      $limpo = limpa('texto', 'Sua resposta', MAX_RESPOSTA, true, true);
      if (!dentroDoLimite('responder', 20, 3600)) throw new Recusado('Muitos envios seguidos. Espere uma hora e tente de novo.', 429);
      $nova = false;
      mudarResposta($id, function (?array $r) use ($limpo, &$nova) {
        if (($r['situacao'] ?? '') === 'aprovada') return $r; // já publicada: não muda mais por aqui
        $nova = ($r['texto'] ?? '') !== $limpo;
        return $nova ? ['texto' => $limpo, 'situacao' => 'pendente', 'criado' => time()] : $r;
      });
      if ($nova) avisar('resposta de anunciante', "{$c['titulo']} respondeu à avaliação de {$a['nome']}:\n\n$limpo");
      header("Location: /responder/?r=$r", true, 303); exit;
    } catch (Recusado $x) { $aviso = $x->getMessage(); http_response_code($x->getCode() ?: 422); }
  }
  $situacao = $a['resposta']['situacao'] ?? '';
  $o = '<section class="caixa estreita"><h1>Responder avaliação</h1><p>Avaliação recebida por <a href="' . h($url) . '#avaliacoes">' . h($c['titulo']) . '</a></p>'
    . '<blockquote><p><strong>' . h($a['nome']) . '</strong> em ' . date('d/m/Y', $a['criado']) . '</p><p><span class="estrelinhas" role="img" aria-label="Nota ' . $a['nota'] . ' de 5">' . str_repeat('★', $a['nota']) . str_repeat('☆', 5 - $a['nota']) . '</span></p>' . ($a['texto'] !== '' ? '<p>' . nl2br(h($a['texto'])) . '</p>' : '') . '</blockquote>';
  if ($situacao === 'aprovada') $o .= '<div class="resposta"><p><strong>Sua resposta</strong></p><p>' . nl2br(h($texto)) . '</p></div><p class="aviso">Sua resposta já está no site. Para mudar ou retirar, fale com o Alex.</p>';
  else $o .= ($situacao === 'pendente' && !$aviso ? '<p class="aviso" role="status"><strong>Resposta recebida.</strong> Ela aparece no site depois que o Alex aprovar. Até lá, você pode mudar o texto abaixo.</p>' : '') . ($aviso ? '<p class="aviso" role="alert">' . h($aviso) . '</p>' : '')
    . '<form method="post" class="comentar"><label>Sua resposta ou agradecimento <textarea name="texto" rows="6" required maxlength="' . MAX_RESPOSTA . '">' . h($texto) . '</textarea></label><small>Todos poderão ler a resposta no seu anúncio, depois que o Alex aprovar. Não inclua dados pessoais do cliente.</small><button class="botao">' . ($situacao ? 'Salvar mudança' : 'Enviar resposta') . '</button></form>';
  pagina($o . '</section>', http_response_code() ?: 200, 'Responder avaliação');
} catch (Recusado $x) {
  $fim('Este link não funciona', $x->getMessage(), $x->getCode() ?: 422);
} catch (Throwable $x) {
  error_log('RecomendoJB responder: ' . $x->getMessage());
  $fim('Não deu certo agora', 'Tente de novo mais tarde.', 500);
}
