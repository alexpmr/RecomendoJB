# RecomendoJB

Site de indicações do Jardim Botânico (Brasília). Páginas prontas em HTML, sem WordPress, sem banco de dados e sem plugins para atualizar.

- `content/anuncios/`: um arquivo por anúncio. O nome do arquivo vira o endereço (`doce-capital.html` abre em `/ad/doce-capital/`).
- `content/categorias.json`: categorias e subcategorias.
- `content/paginas/`: páginas avulsas, como "Como anunciar aqui".
- `content/site.json`: endereço, lema e e-mail de contato. Com o e-mail vazio, o formulário de comentário, o link de reportar problema e o aviso de novo pedido ficam desligados.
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

1. **Senha do painel:** depois da primeira publicação, abra `/aprovar/` uma vez para criar a pasta privada. No gerenciador de arquivos da Hostinger, crie nela um arquivo `senha.txt` com a senha (10 caracteres ou mais) e recarregue `/aprovar/`. O arquivo é apagado e só fica o hash. Para trocar a senha, repita.
2. **Decisão:** em `/aprovar/`, "Aprovar" gera uma frase com um link privado, válido por 7 dias, para colar na conversa com o Claude. "Recusar e apagar" elimina dados e arquivos.
3. **Limpeza:** envios abandonados somem em 1 dia e aprovados em 90 dias.

Teste: `node build.mjs && node testes/envio.mjs` (precisa de PHP e `unzip`).
