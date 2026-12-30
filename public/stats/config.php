<?php
// Configuração do painel /stats deste site.
return [
    'nome'        => 'RecomendoJB',           // aparece no topo do painel; também é tirado do fim dos títulos das páginas
    'dominio'     => 'recomendojb.com.br',    // sem www; visitas vindas do próprio site não contam como origem
    'pasta_dados' => 'recomendojb-stats',     // pasta criada ao lado do public_html para o banco e a base de localização
    'chave_local' => 'stats_nostats',         // localStorage que marca "não contar este navegador" (igual ao de beacon.js)
    'cor'         => '#ff8736',               // laranja do site (barra do topo, período escolhido)
    'cor_borda'   => '#b84a00',
    'cor_escura'  => '#07305c',               // azul do site (topo e botão)
    'cor_link'    => '#b84a00',
    'icone'       => '/img/icone.png',        // ícone da aba do painel
];
