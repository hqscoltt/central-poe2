# Central PoE2

Tudo de Path of Exile 2 num programa só, em português, feito para quem está começando.

- **Escolha sua classe** na primeira vez e receba dicas, ascendências e o guia certo para ela.
- **Sites dentro do programa** (builds, ranking, mercado, filtro de loot, banco de dados, craft, wiki), em janelas que você arrasta, junta lado a lado ou solta flutuando — ótimo para quem tem 1 monitor.
- **Preço de item no jogo**: passe o mouse no item e aperte `Ctrl + D`.
- **Botão do Path of Building** para planejar a build.
- **Sininho de novidades**: avisa quando saem notícias do jogo e versões novas do Path of Building, do filtro NeverSink e do próprio programa (com aviso no Windows, se quiser).
- **Atualiza sozinho** e lembra tudo o que você deixou aberto.

## Baixar

Pegue o instalador `Central PoE2 Setup x.y.z.exe` na página de [Releases](../../releases/latest).

> Não instale junto com o Exiled Exchange 2 original: os dois usam o mesmo atalho `Ctrl + D`.

## Regras do jogo

O programa só lê o item que o próprio jogo copia (`Ctrl + C`). Não lê a memória do jogo e não aperta teclas por você.

## Créditos e licença

Baseado no [Exiled Exchange 2](https://github.com/Kvan7/Exiled-Exchange-2) (Kvan7), que por sua vez vem do
[Awakened PoE Trade](https://github.com/SnosMe/awakened-poe-trade) (SnosMe). Licença MIT — veja [LICENSE](LICENSE).
O README original está em [README.Exiled-Exchange-2.md](README.Exiled-Exchange-2.md).

Path of Exile é marca da Grinding Gear Games. Este é um projeto de fã, sem ligação com a GGG.

## Desenvolvimento

```
cd renderer   && npm install && npm run make-index-files && npm run build
cd central-ui && npm install && npm run build
cd main       && npm install && npm run build && npx electron-builder build --win nsis
```

Para publicar uma versão: aumente `version` em `main/package.json` e envie o instalador, o
`latest.yml` e o `.blockmap` de `main/dist` para uma Release com a tag `vX.Y.Z`.
