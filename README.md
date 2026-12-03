# Portal de Atalhos — FMG

Site com caixas (cards) de departamentos contendo atalhos para os sistemas da empresa, publicado em
https://fmgbrasil-gif.github.io/linksite/.

| Página | Endereço |
| --- | --- |
| Principal | `/linksite/` |
| Extra (não aparece na principal) | `/linksite/extra/` |
| Painel de edição | `/linksite/admin/` (link "Editar portal" no rodapé da principal) |

## Como editar os links

Abra o **painel de edição** e entre com o mesmo e-mail e senha do Hub Central. Só os e-mails cadastrados como
editores conseguem salvar. Lá dá para criar, renomear, mudar a cor, reordenar e excluir cards, subpastas e links
das duas páginas. Ao clicar em **Salvar**, a alteração já aparece no site (quem estiver com o portal aberto vê ao
recarregar).

- **Desfazer:** *Descartar alterações* volta ao que está no ar; *Versões anteriores* guarda as últimas 50 versões de
  cada página — abra uma e clique em Salvar para colocá-la de volta no ar.
- Um card sem nenhum link não aparece no site.
- Endereços precisam começar com `http://` ou `https://` (o painel completa sozinho quando você digita só `site.com.br`).

## Onde ficam os dados

Os links ficam no Supabase, no projeto **Hub Central** (`g-Client-v3`), numa área própria (`linkhub`) separada das
tabelas do Hub Central:

| Tabela | Conteúdo |
| --- | --- |
| `linkhub.paginas` | Cards, subpastas e links de cada página (`principal` e `extra`) |
| `linkhub.historico` | Versão anterior de cada página a cada salvamento (últimas 50) |
| `linkhub.editores` | E-mails que podem editar |

O site lê e grava só pelas funções `public.linkhub_pagina` (leitura pública), `linkhub_salvar`, `linkhub_historico`,
`linkhub_versao` e `linkhub_sou_editor` (estas exigem login de editor). O banco recusa endereços que não sejam
`http(s)://` e cores fora do formato `#rrggbb`.

**Novo editor:** a pessoa precisa ter usuário no Hub Central; depois, no SQL Editor do Supabase:

```sql
insert into linkhub.editores (email) values ('nome@fmgbrasil.com.br');
```

Se o Supabase estiver fora do ar, o site usa a última versão que o navegador já viu ou, na primeira visita, a cópia
de segurança em `dados/principal.json` e `dados/extra.json` (a lista de links do dia em que o painel foi criado).

## Arquivos

| Arquivo | O que é |
| --- | --- |
| `index.html`, `extra/index.html` | Páginas públicas (só a estrutura; os links vêm do banco) |
| `admin/index.html` | Painel de edição |
| `assets/portal.css`, `assets/portal.js` | Visual e funcionamento das páginas públicas (cards, busca, painel "Todos os links") |
| `assets/admin.css`, `assets/admin.js` | Visual e funcionamento do painel |
| `assets/config.js` | Endereço do Supabase e chave pública (só permite ler) |
| `dados/*.json` | Cópia de segurança dos links |
| `img/` | Logos da FMG |

O site é publicado no GitHub Pages pelo workflow `.github/workflows/pages.yml` a cada alteração no repositório.
