# Central PoE2

**Tudo de Path of Exile 2 num programa só, em português, feito para quem está começando.**

Path of Exile 2 é um jogo enorme: árvore de passivas com mais de mil pontos, gemas que mudam como as skills funcionam, itens com dezenas de atributos e guias quase todos em inglês, espalhados por vários sites. A Central junta tudo isso numa janela, lê o seu jogo para saber onde você está e mostra **só o que importa para o seu personagem agora**.

![Tela inicial da Central](media/inicio.gif)

---

## Para quem é

- **Para quem está começando:** a Central diz o que fazer em cada nível, por que fazer e onde conseguir o que falta.
- **Para quem joga em um monitor só:** os sites de build, mercado e wiki abrem dentro do programa, lado a lado, sem precisar trocar de janela.
- **Para quem não lê bem inglês:** guias, skills, gemas e itens aparecem em português, com um botão **PT / EN** para ver o original quando você seguir um guia em inglês.

---

## O que a Central faz

### 1. Sabe onde você está no jogo

A Central lê o arquivo de registro do próprio jogo (`Client.txt`) e descobre sozinha:

- qual **personagem** você está jogando, a **classe** e o **nível**;
- em que **área** você está e se o nível dela é bom para você. Ela avisa "área fácil demais" (você ganha pouca experiência) ou "área perigosa".

Se você tiver vários personagens, escolhe qual acompanhar num menu. Tudo muda sozinho quando você sobe de nível.

### 2. Leveling: o que usar em cada nível

A tela **Leveling** segue um guia de build recomendado (Maxroll) e mostra a etapa certa para o seu nível:

- **Equipamento:** um boneco com os itens do guia em cada parte do corpo. Passe o mouse para ver os atributos; clique para saber **onde conseguir** (em que ato cai, qual vendedor vende) e abrir a busca no mercado.
- **O que procurar nos itens:** a Central lê os atributos dos itens do guia e diz no que focar: vida, resistências, dano físico, escudo de energia ou evasão.
- **Controle de nível:** arraste a barra ou use **−** e **+** para ver o que vem pela frente. "Voltar ao personagem" volta ao seu nível real.

![Leveling: itens, nível e skills](media/leveling.gif)

### 3. Skills e gemas explicadas

No PoE2, **cada skill é uma gema**. As gemas de suporte entram nas skills e mudam como elas funcionam. A Central separa as duas coisas:

- **Skills:** o que cada uma faz, em português, com os números no seu nível atual. Clique para ver todos os níveis.
- **Gemas de suporte:** em qual skill cada uma entra.
- **Passe o mouse** em qualquer skill ou suporte para ver um quadro com tudo.

### 4. Rotação: em que ordem apertar as skills

Na aba **Rotação** a Central mostra a sequência do guia, passo a passo:

- **Números:** a ordem em que você aperta as skills.
- **"ou":** quando dois passos têm o mesmo número, você escolhe um deles.
- **↻:** volta ao primeiro passo e repete.

Há uma rotação para **chefes e monstros raros** e outra para **limpar grupos de monstros**, separadas entre **começo** e **fim** da campanha. Em **Dicas de cada passo** está o porquê de cada um. Uma skill tracejada quer dizer que você ainda não tem aquela gema.

![Rotação de skills](media/rotacao.gif)

### 5. Árvore de passivas igual à do jogo

O botão **Árvore** abre a árvore com a arte do jogo e o caminho da build marcado:

| Cor | O que quer dizer |
|---|---|
| **Dourado** | pontos que você já deveria ter no seu nível |
| **Verde** | os próximos pontos a pegar, na ordem |
| **Dourado claro** | o resto da build, para depois |

Use a roda do mouse para dar zoom e arraste para andar pela árvore. Passe o mouse num ponto para ver o que ele faz. Ao lado ficam a lista dos próximos pontos e os **pontos importantes** da build, com o nível em que cada um entra.

![Árvore de passivas](media/arvore.gif)

### 6. Janelas que você arruma do seu jeito

Toda tela da Central e todo site (Maxroll, Mobalytics, ranking, mercado, wiki, banco de dados, simulador de craft) abre numa **aba**. As abas funcionam como num navegador, só que mais livres:

- **Arraste uma aba** para a direita, a esquerda, em cima ou embaixo de outra para deixar as duas **lado a lado**.
- **Destaque uma janela** com o botão no canto e ela fica **flutuando** por cima das outras; dá para mover e redimensionar.
- **Maximize** um grupo de abas quando quiser ler com calma.
- **Organizar** fecha tudo e volta ao início. A Central **lembra** a arrumação quando você fecha e abre de novo.

![Abas lado a lado e janela flutuante](media/janelas.gif)

### 7. E mais

- **Preço de item no jogo:** passe o mouse num item e aperte `Ctrl + D`. Um painel abre por cima do jogo com o preço no mercado. Funciona com o jogo em **tela cheia em janela**.
- **Esse item serve?:** cole um item (`Ctrl + C` no jogo) e veja se ele combina com a sua classe.
- **Filtro de loot:** instala o filtro NeverSink, que destaca os itens que valem a pena pegar.
- **Ler da conta:** desligado por enquanto. Ele volta quando a GGG registrar a Central na API oficial (OAuth); só então a Central poderá ler, com a sua autorização, os itens e gemas dos seus personagens do PoE 2.
- **Path of Building:** botão para abrir o planejador de builds mais usado da comunidade.
- **Novidades:** o sininho avisa de notícias do jogo e de versões novas do Path of Building, do filtro e da própria Central, com aviso no Windows se você quiser.
- **Atualiza sozinha.**

---

## Como começar

1. Baixe o instalador `Central PoE2 Setup x.y.z.exe` na página de [Releases](../../releases/latest) e instale.
2. Na primeira vez, **escolha a sua classe**. A Central mostra como ela joga, as ascendências e o guia certo.
3. Abra o jogo e entre com o personagem. A Central encontra o `Client.txt` sozinha; se não achar, ela pede para você escolher o arquivo.
4. Abra **Leveling** e jogue. A tela acompanha você conforme sobe de nível.

> Não instale junto com o Exiled Exchange 2 original: os dois usam o mesmo atalho `Ctrl + D`.

## Regras do jogo

A Central só lê o arquivo de registro que o próprio jogo grava e o item que o jogo copia com `Ctrl + C`. Ela **não lê a memória do jogo, não aperta teclas por você e não joga por você**, por isso segue as regras da Grinding Gear Games para programas de terceiros.

## De onde vêm os dados

- **Builds, itens por nível, árvore e rotação:** guias de leveling da [Maxroll](https://maxroll.gg/poe2).
- **Gemas, itens e atributos:** [poe2wiki.net](https://www.poe2wiki.net) e figuras do [poe2db](https://poe2db.tw).
- **Arte da árvore:** [Path of Building Community](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2).
- **Tradução:** Google Tradutor. Cada frase é traduzida uma vez só e guardada no seu PC. Os nomes das skills ficam em inglês, como no jogo.

## Créditos e licença

Baseado no [Exiled Exchange 2](https://github.com/Kvan7/Exiled-Exchange-2) (Kvan7), que por sua vez vem do
[Awakened PoE Trade](https://github.com/SnosMe/awakened-poe-trade) (SnosMe). Licença MIT: veja [LICENSE](LICENSE).
O README original está em [README.Exiled-Exchange-2.md](README.Exiled-Exchange-2.md).

Path of Exile é marca da Grinding Gear Games. Este é um projeto de fã, sem ligação com a GGG. This product isn't affiliated with or endorsed by Grinding Gear Games in any way.

## Desenvolvimento

```
cd renderer   && npm install && npm run make-index-files && npm run build
cd central-ui && npm install && npm run build
cd main       && npm install && npm run build && npx electron-builder build --win nsis
```

Para publicar uma versão: aumente `version` em `main/package.json` e envie o instalador, o
`latest.yml` e o `.blockmap` de `main/dist` para uma Release com a tag `vX.Y.Z`.
