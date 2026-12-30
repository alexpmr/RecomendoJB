<?php
// Páginas feitas pelo PHP (/aprovar/ e /responder/): sem scripts, fora do Google e sem cópia guardada.
declare(strict_types=1);
header("Content-Security-Policy: default-src 'none'; img-src 'self'; media-src 'self'; style-src 'self'; font-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: same-origin');
header('X-Robots-Tag: noindex, nofollow');
header('Cache-Control: no-store');

function h(?string $s): string { return htmlspecialchars((string) $s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }
function pagina(string $corpo, int $http = 200, string $titulo = 'Área administrativa'): never {
  http_response_code($http);
  header('Content-Type: text/html; charset=utf-8');
  echo '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' . h($titulo) . ' | RecomendoJB</title><link rel="icon" href="/img/icone.png"><link rel="stylesheet" href="/style.css?v=' . (int) @filemtime(__DIR__ . '/../style.css') . '"></head><body><div class="faixa"></div><main class="larg painel">' . $corpo . '</main></body></html>';
  exit;
}
