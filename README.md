# RecomendoJB

Site de indicações do Jardim Botânico (Brasília). Páginas prontas em HTML, sem WordPress, sem banco de dados e sem plugins para atualizar.

- `content/anuncios/`: um arquivo por anúncio. O nome do arquivo vira o endereço (`doce-capital.html` abre em `/ad/doce-capital/`).
- `content/categorias.json`: categorias e subcategorias.
- `content/paginas/`: páginas avulsas, como "Como anunciar aqui".
- `content/site.json`: endereço, lema e e-mail de contato. Com o e-mail vazio, o formulário de comentário e o link de reportar problema não aparecem.
- `public/media/`: fotos, vídeos e PDFs.
- `src/`: visual (`style.css`), busca e galeria (`site.js`) e ícones.

Para gerar o site em `dist/`: `node build.mjs` (Node 22 ou mais novo, nada a instalar). O comando avisa e para se um anúncio tiver categoria, data ou foto errada.
