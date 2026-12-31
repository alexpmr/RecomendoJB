# RecomendoJB

Site de indicações do Jardim Botânico (Brasília). Páginas prontas em HTML, sem WordPress, sem banco de dados e sem plugins para atualizar.

- `content/anuncios/`: um arquivo por anúncio. A primeira categoria e o nome do arquivo formam o endereço (`doce-capital-confeitaria.html` em `gastronomia/confeitaria` abre em `/confeitaria/doce-capital-confeitaria/`). O antigo `/ad/doce-capital-confeitaria/` redireciona para ele.
- `content/categorias.json`: categorias e subcategorias.
- `content/paginas/`: páginas avulsas, como "Como anunciar aqui".
- `content/site.json`: endereço, lema e e-mail de contato. Com o e-mail vazio, o link de reportar problema e o aviso de novo pedido ficam desligados.
- `content/categorias.json`: nome e ícone de cada categoria. O campo opcional `busca` tem outras palavras que devem encontrá-la (ex.: "eletricista" em Elétrica).
- Avisos por e-mail: saem pela caixa de e-mail cadastrada no fim de `/aprovar/` (da Hostinger, ou do Gmail com senha de app). Ela só é guardada se o e-mail de teste sair, em `recomendojb-envios/email.txt`, fora do Git.
- `public/media/`: fotos, vídeos e PDFs.
- `src/`: visual (`style.css`), busca e galeria (`site.js`) e ícones.

Para gerar o site em `dist/`: `node build.mjs` (Node 22 ou mais novo, nada a instalar). O comando avisa e para se um anúncio tiver categoria, data ou foto errada.

## Publicação (Hostinger)

1. Cada mudança entra por pull request para o `main`. O GitHub gera o site e avisa se houver erro.
2. Quando o PR é aprovado (merge), o GitHub grava as páginas prontas no branch `publicado`.
3. A Hostinger, conectada ao GitHub, publica o branch **`publicado`** (não o `main`).

No painel da Hostinger: Websites → Manage site → Advanced → Git → Connect with GitHub. Escolha este repositório, Branch `publicado`, Source directory `./` e a pasta de destino.

**Atenção:** a Hostinger apaga da pasta de destino tudo o que não está no branch. Se o destino for o `public_html` do WordPress, o WordPress é apagado. Faça antes um backup completo (arquivos e banco) e teste primeiro em um subdomínio.

## Pedidos de anúncio

O formulário de `/sobre-este-site/` envia para `public/envio/` (PHP). Os pedidos ficam na pasta privada `recomendojb-envios`, criada ao lado de `public_html`: fora da área pública, do Git e do que a Hostinger apaga ao publicar.

1. **Senha do painel:** depois da primeira publicação, abra `/aprovar/` uma vez para criar a pasta privada. No gerenciador de arquivos da Hostinger, crie nela um arquivo `codigo.txt` com um código de 20 letras e números ou mais e abra `/aprovar/?codigo=O-CODIGO`: a página pede a senha nova. O link vale 24 horas e uma vez. Também dá para criar `senha.txt` com a própria senha (10 caracteres ou mais) e recarregar `/aprovar/`. Os dois arquivos são apagados e só fica o hash. Para trocar a senha, repita.
2. **Decisão:** em `/aprovar/`, "Aprovar" gera uma frase com um link privado, válido por 7 dias, para colar na conversa com o Claude. "Recusar e apagar" elimina dados e arquivos.
3. **Limpeza:** envios abandonados somem em 1 dia e aprovados em 90 dias.

## Ordem dos anúncios nas categorias

Quem abre uma categoria escolhe entre "Mais comentados" (padrão: comentários do anúncio, sem as respostas, mais avaliações publicadas), "Melhor pontuação" (média das estrelas; empate: mais avaliações; sem nota, no fim) e "Ordem alfabética". O build já grava as páginas por comentários, e o `site.js` reordena com as avaliações. O mesmo seletor aparece na busca com categoria escolhida; "Todos os anúncios" segue do mais recente ao mais antigo.

## Avaliações

O quadro de avaliação conta só as notas dadas pelos visitantes. Sem nenhuma, mostra o convite "Seja o primeiro a avaliar". Os comentários do site antigo não têm nota: `"positivo": true` marca os elogios, que levam o selo "Comentário positivo" e somam no selo "N recomendações". A página pública não fala em site antigo (pedido do Alex), e comentários e avaliações ficam em uma lista só.

Cada anúncio tem um formulário com nota de 1 a 5 estrelas e comentário (`public/avaliar/`, PHP). Quem avalia informa o e-mail e recebe um link (`public/confirmar/`): a avaliação só chega ao Alex depois que a pessoa toca em "Confirmar minha avaliação". Sem isso, ela é apagada em 7 dias. Se o e-mail do site falhar ou a caixa de "Avisos por e-mail" não estiver cadastrada, a avaliação não se perde: vai direto ao painel, com o aviso de que não foi confirmada. A avaliação fica em `recomendojb-envios/avaliacoes` e só aparece no site depois de publicada na área administrativa (`/aprovar/`), na hora, sem pull request. Por ficar fora de `public_html`, ela sobrevive às publicações, mas não está no Git: conta com o backup da Hostinger. Os comentários do site antigo continuam nos arquivos dos anúncios, sem nota. Depois de publicada, ela não sai pelo painel (pedido do Alex, para evitar clique por engano): se for preciso tirar uma, apague o arquivo dela no gerenciador de arquivos da Hostinger; a lista pública se refaz na próxima aprovação.

**Resposta do anunciante:** quando o Alex publica uma avaliação, o site manda ao e-mail do anúncio (campo `email`) um link próprio para agradecer ou responder (`public/responder/`, PHP). Sem e-mail no anúncio, ou se o envio falhar, `/aprovar/` mostra o botão "Mandar link pelo WhatsApp", com a mensagem pronta. A resposta só aparece no anúncio depois de publicada em `/aprovar/`, e até lá o anunciante pode mudar o texto. Depois de publicada, ela não sai pelo painel, para evitar clique por engano. O e-mail depende da caixa cadastrada em "Avisos por e-mail". Os links nascem do arquivo `respostas.chave`, na pasta privada: se ele for apagado, os links já enviados, inclusive os de confirmação, deixam de funcionar.

O nome do arquivo do anúncio liga as avaliações a ele: mudar a categoria não atrapalha, mas se o arquivo mudar de nome, elas deixam de aparecer.

## Estatísticas (/stats/)

Painel aberto, só de leitura e fora dos buscadores, igual ao do Boas Notícias de Brasília (`public/stats/`, PHP com SQLite, sem cookies).

- **Coleta:** `beacon.js`, em todas as páginas, avisa `hit.php` de cada página aberta e do tempo que ela ficou visível. Robôs não contam.
- **Dados:** ficam em `recomendojb-stats`, ao lado de `public_html`: sobrevivem às publicações e não estão no Git. O IP é guardado sem o último número. A base de localização (DB-IP) é baixada sozinha uma vez por mês.
- **Anunciantes:** o bloco soma os acessos pelo nome do arquivo do anúncio, e os comentários vêm dos arquivos dos anúncios mais as avaliações publicadas em `/aprovar/`. O build grava a lista em `stats/anuncios.php`.
- **Categorias:** "mais procuradas" soma as aberturas da página da categoria e as buscas do site (a categoria escolhida ou, na busca por palavra, a que tem mais resultados; as palavras digitadas não são guardadas). "Mais visitadas" soma as aberturas dos anúncios, pela categoria principal. A lista vem do build, em `stats/categorias.php`.
- **Contador do anúncio:** "N visitantes viram este anúncio" vem de `stats/vistos.php` e é o mesmo número da coluna Visitantes do painel, no período "Tudo". Quem volta em outro dia conta de novo.
- **Não contar os próprios acessos:** em `/stats/`, abra "Sobre estes dados" e clique em "Não contar os acessos deste navegador", em cada aparelho.

Testes: `node build.mjs && node testes/envio.mjs && node testes/stats.mjs` (precisa de PHP e `unzip`).
