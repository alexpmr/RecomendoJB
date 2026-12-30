<?php
// Contador público de cada anúncio: /stats/vistos.php?ad=nome responde {"n": visitantes}.
// É a coluna "Visitantes" do bloco "Anunciantes mais acessados" de /stats/ no período "Tudo".
declare(strict_types=1);
define('MTBB_STATS', 1);
ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Robots-Tag: noindex');
$ad = $_GET['ad'] ?? '';
if (!is_string($ad) || !isset((require __DIR__ . '/anuncios.php')[$ad])) { http_response_code(404); exit('{"n":0}'); }
try {
    require __DIR__ . '/lib.php';
    // qualquer categoria, porque o anúncio pode ter mudado de uma para outra
    $s = db()->prepare("SELECT COUNT(DISTINCT vid) FROM hits WHERE src='js' AND bot=0 AND page=1 AND (path LIKE ? OR path LIKE ?) AND path NOT LIKE '/cat/%'");
    $s->execute(["/%/$ad/", "/%/$ad"]);
    echo json_encode(['n' => (int)$s->fetchColumn()]);
} catch (Throwable $e) { error_log('stats: ' . $e->getMessage()); http_response_code(500); echo '{"n":0}'; }
