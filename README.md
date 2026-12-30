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

## Avaliações

Os comentários do site antigo não têm nota. O campo `estimativa` (1 a 5) de cada um é a leitura que o RecomendoJB fez do texto, com o mesmo critério para todos: 5, elogio forte ou recomendação clara; 4, elogio contido; 3, equilíbrio; 2, insatisfação com ressalva a favor; 1, só reclamação. Repetidos, perguntas e respostas do anunciante ficam sem o campo.
Cada anúncio tem um quadro só. Sem avaliação de visitante, ele mostra a média das estimativas, com a linha "Nota do RecomendoJB, com base em N comentários". Quando a primeira avaliação é aprovada, passa a mostrar só as notas dos visitantes; as duas nunca se somam. A estimativa nunca aparece ao lado do nome de quem escreveu nem nos dados estruturados. A página pública não fala em site antigo (pedido do Alex), e comentários e avaliações ficam em uma lista só. Comentários com 4 ou 5 somam no selo "N recomendações" e levam o selo "Comentário positivo", sem estrelas.

Cada anúncio tem um formulário com nota de 1 a 5 estrelas e comentário (`public/avaliar/`, PHP). A avaliação fica em `recomendojb-envios/avaliacoes` e só aparece no site depois de publicada na área administrativa (`/aprovar/`), na hora, sem pull request. Por ficar fora de `public_html`, ela sobrevive às publicações, mas não está no Git: conta com o backup da Hostinger. Os comentários do site antigo continuam nos arquivos dos anúncios, sem nota.

O nome do arquivo do anúncio liga as avaliações a ele: mudar a categoria não atrapalha, mas se o arquivo mudar de nome, elas deixam de aparecer.

Teste: `node build.mjs && node testes/envio.mjs` (precisa de PHP e `unzip`).
