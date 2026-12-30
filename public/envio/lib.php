<?php
// Funções usadas pelo formulário (/envio/) e pelo painel (/aprovar/).
// Os envios ficam FORA da pasta pública: a Hostinger apaga dela o que não está no repositório.
declare(strict_types=1);
date_default_timezone_set('America/Sao_Paulo');
ini_set('display_errors', '0');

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
const MAX_DISCO_MB = 4000;         // somando todos os envios guardados

class Recusado extends Exception {}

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
function salvar(string $d, array $dados): void {
  $t = "$d/dados.json.tmp";
  if (file_put_contents($t, json_encode($dados, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT | JSON_THROW_ON_ERROR)) === false || !rename($t, "$d/dados.json")) throw new RuntimeException('falha ao gravar');
}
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
/** Conta tentativas por conexão, sem guardar o endereço IP. Devolve false se passou do limite. */
function dentroDoLimite(string $tipo, int $max, int $segundos, bool $soma = true): bool {
  return travado('limites', function () use ($tipo, $max, $segundos, $soma) {
    $arq = base() . '/limites.json';
    $l = is_file($arq) ? (json_decode((string) file_get_contents($arq), true) ?: []) : [];
    $l['sal'] ??= bin2hex(random_bytes(16));
    foreach ($l['n'] ?? [] as $k => $v) if ($v[1] < time()) unset($l['n'][$k]);
    $k = $tipo . ':' . hash_hmac('sha256', $_SERVER['REMOTE_ADDR'] ?? '', $l['sal']);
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
