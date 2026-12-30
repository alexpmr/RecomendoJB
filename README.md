# RecomendoJB

Site de indicações do Jardim Botânico (Brasília). Páginas prontas em HTML, sem WordPress, sem banco de dados e sem plugins para atualizar.

- `content/anuncios/`: um arquivo por anúncio. O nome do arquivo vira o endereço (`doce-capital.html` abre em `/ad/doce-capital/`).
- `content/categorias.json`: categorias e subcategorias.
- `content/paginas/`: páginas avulsas, como "Como anunciar aqui".
- `content/site.json`: endereço, lema e e-mail de contato. Com o e-mail vazio, o formulário de comentário e o link de reportar problema não aparecem.
- `public/media/`: fotos, vídeos e PDFs.
- `src/`: visual (`style.css`), busca e galeria (`site.js`) e ícones.

Para gerar o site em `dist/`: `node build.mjs` (Node 22 ou mais novo, nada a instalar). O comando avisa e para se um anúncio tiver categoria, data ou foto errada.

## Publicação (Hostinger)

1. Cada mudança entra por pull request para o `main`. O GitHub gera o site e avisa se houver erro.
2. Quando o PR é aprovado (merge), o GitHub grava as páginas prontas no branch `publicado`.
3. A Hostinger, conectada ao GitHub, publica o branch **`publicado`** (não o `main`).

No painel da Hostinger: Websites → Manage site → Advanced → Git → Connect with GitHub. Escolha este repositório, Branch `publicado`, Source directory `./` e a pasta de destino.

**Atenção:** a Hostinger apaga da pasta de destino tudo o que não está no branch. Se o destino for o `public_html` do WordPress, o WordPress é apagado. Faça antes um backup completo (arquivos e banco) e teste primeiro em um subdomínio.
