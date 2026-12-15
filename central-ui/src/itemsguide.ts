/**
 * The game's currency and runes, explained for a beginner: icon, what it is used
 * on and what it does. Icons come from poe2db's image CDN (through the Central's
 * own image cache); names stay in English, as the game shows them.
 */

const IMG = "https://cdn.poe2db.tw/image/Art/2DItems/Currency/";

export interface GuideItem {
  name: string;
  /** short Portuguese name */
  pt: string;
  icon: string;
  /** what it works on */
  on: string;
  does: string;
  tip?: string;
  /** rune effects: in a weapon, in an armour piece */
  weapon?: string;
  armour?: string;
}

export interface GuideGroup {
  id: string;
  title: string;
  intro: string;
  items: GuideItem[];
}

const R = (f: string) => `${IMG}Runes/${f}.webp`;

export const ITEM_GUIDE: GuideGroup[] = [
  {
    id: "rarity",
    title: "Mudar e melhorar itens",
    intro:
      "Branco (normal) não tem atributos. Azul (mágico) tem até 2. Amarelo (raro) tem até 6. Os atributos que entram são sempre aleatórios.",
    items: [
      {
        name: "Orb of Transmutation", pt: "Transmutação", icon: IMG + "CurrencyUpgradeToMagic.webp",
        on: "Item branco",
        does: "Transforma o item branco em azul (mágico), com 1 atributo.",
        tip: "Use em uma base boa que você achou branca (adaga, botas). As versões Greater e Perfect dão atributos mais fortes.",
      },
      {
        name: "Orb of Augmentation", pt: "Aumento", icon: IMG + "CurrencyAddModToMagic.webp",
        on: "Item azul com só 1 atributo",
        does: "Adiciona o 2º atributo ao item azul.",
        tip: "Use logo depois da Transmutação.",
      },
      {
        name: "Regal Orb", pt: "Régio", icon: IMG + "CurrencyUpgradeMagicToRare.webp",
        on: "Item azul",
        does: "Transforma o azul em amarelo (raro), adicionando mais 1 atributo.",
        tip: "Ótimo em um azul que já tem 2 atributos bons: você mantém os dois e ganha um terceiro.",
      },
      {
        name: "Orb of Alchemy", pt: "Alquimia", icon: IMG + "CurrencyUpgradeToRare.webp",
        on: "Item branco",
        does: "Transforma o branco direto em amarelo (raro), com 4 atributos.",
        tip: "Atalho para ter um raro rápido numa base boa.",
      },
      {
        name: "Exalted Orb", pt: "Exaltado", icon: IMG + "CurrencyAddModToRare.webp",
        on: "Item amarelo com espaço (menos de 6 atributos)",
        does: "Adiciona 1 atributo ao item amarelo.",
        tip: "Use na sua arma ou num item que você vai usar por bastante tempo. Também é muito usado como moeda de troca.",
      },
      {
        name: "Chaos Orb", pt: "Caos", icon: IMG + "CurrencyRerollRare.webp",
        on: "Item amarelo",
        does: "Tira 1 atributo aleatório e coloca outro aleatório no lugar.",
        tip: "Guarde para depois: serve para tentar trocar um atributo ruim de um item já bom. Também vale como moeda de troca.",
      },
      {
        name: "Orb of Annulment", pt: "Anulação", icon: IMG + "AnnullOrb.webp",
        on: "Item azul ou amarelo",
        does: "Remove 1 atributo aleatório do item.",
        tip: "Arriscado: pode tirar justamente o atributo bom. Raro e caro.",
      },
      {
        name: "Divine Orb", pt: "Divino", icon: IMG + "CurrencyModValues.webp",
        on: "Item com atributos",
        does: "Sorteia de novo os números dos atributos (ex.: +20 de vida pode virar +29), sem trocar quais são.",
        tip: "É a moeda mais valiosa do dia a dia. Não gaste no começo: use para trocar com outros jogadores.",
      },
      {
        name: "Vaal Orb", pt: "Vaal", icon: IMG + "CurrencyVaal.webp",
        on: "Item ou gema",
        does: "Corrompe: o resultado é imprevisível (pode melhorar, piorar ou não mudar nada). Item corrompido não pode mais ser alterado.",
        tip: "Só use em algo que você aceita perder.",
      },
      {
        name: "Orb of Chance", pt: "Chance", icon: IMG + "CurrencyUpgradeToUnique.webp",
        on: "Item branco",
        does: "Tem uma pequena chance de transformar o item num único (laranja). Se falhar, o item pode ser destruído.",
        tip: "Só vale numa base de um único que você quer muito.",
      },
      {
        name: "Fracturing Orb", pt: "Fratura", icon: IMG + "FracturingOrb.webp",
        on: "Item amarelo com 4 ou mais atributos",
        does: "Trava 1 atributo aleatório: ele nunca mais muda.",
        tip: "Coisa de fim de jogo. Pode ignorar por enquanto.",
      },
      {
        name: "Mirror of Kalandra", pt: "Espelho", icon: IMG + "CurrencyDuplicate.webp",
        on: "Qualquer item",
        does: "Faz uma cópia do item.",
        tip: "O item mais raro do jogo. Se cair, venda: vale uma fortuna.",
      },
      {
        name: "Scroll of Wisdom", pt: "Pergaminho", icon: IMG + "CurrencyIdentification.webp",
        on: "Item não identificado",
        does: "Identifica o item, mostrando os atributos dele.",
      },
    ],
  },
  {
    id: "quality",
    title: "Qualidade",
    intro: "Qualidade vai até 20% e aumenta o atributo principal do item. Você também ganha estes desmontando itens com qualidade na Salvage Bench.",
    items: [
      {
        name: "Blacksmith's Whetstone", pt: "Pedra de afiar", icon: IMG + "CurrencyWeaponQuality.webp",
        on: "Armas de ataque (adaga, espada, arco…)",
        does: "Aumenta a qualidade da arma, o que dá mais dano físico.",
        tip: "Use na sua arma até chegar a 20%.",
      },
      {
        name: "Armourer's Scrap", pt: "Sucata de armeiro", icon: IMG + "CurrencyArmourQuality.webp",
        on: "Armaduras (peito, elmo, luvas, botas, escudo)",
        does: "Aumenta a qualidade, o que dá mais armadura, evasão ou escudo de energia.",
      },
      {
        name: "Arcanist's Etcher", pt: "Gravador arcano", icon: IMG + "CurrencyWeaponMagicQuality.webp",
        on: "Varinhas, cajados e cetros",
        does: "Aumenta a qualidade das armas de magia.",
      },
      {
        name: "Glassblower's Bauble", pt: "Bolha de vidro", icon: IMG + "CurrencyFlaskQuality.webp",
        on: "Frascos e amuletos de frasco (charms)",
        does: "Aumenta a qualidade, o que deixa o frasco mais forte.",
      },
      {
        name: "Gemcutter's Prism", pt: "Prisma", icon: IMG + "CurrencyGemQuality.webp",
        on: "Gemas",
        does: "Aumenta a qualidade da gema, que dá um bônus extra dela.",
        tip: "Use nas gemas principais, como a sua habilidade de dano.",
      },
    ],
  },
  {
    id: "sockets",
    title: "Soquetes",
    intro: "Soquetes nos equipamentos recebem runas. Soquetes nas gemas recebem gemas de suporte.",
    items: [
      {
        name: "Artificer's Orb", pt: "Orbe do artífice", icon: IMG + "CurrencyAddEquipmentSocket.webp",
        on: "Arma ou armadura sem soquete livre",
        does: "Adiciona 1 soquete ao equipamento, onde você encaixa uma runa.",
        tip: "Use primeiro na arma e no peitoral.",
      },
      {
        name: "Artificer's Shard", pt: "Fragmento do artífice", icon: IMG + "CurrencyAddEquipmentSocketShard.webp",
        on: "—",
        does: "Fragmento: completando a pilha, vira um Artificer's Orb.",
        tip: "Vem da Salvage Bench, desmontando itens com soquete.",
      },
      {
        name: "Lesser Jeweller's Orb", pt: "Joalheiro menor", icon: IMG + "CurrencyRerollSocketNumbers01.webp",
        on: "Gema de habilidade",
        does: "Adiciona 1 soquete de suporte à gema (até 3).",
        tip: "Use na sua habilidade principal para ela ter mais suportes.",
      },
      {
        name: "Greater Jeweller's Orb", pt: "Joalheiro maior", icon: IMG + "CurrencyRerollSocketNumbers02.webp",
        on: "Gema de habilidade",
        does: "Adiciona 1 soquete de suporte à gema (até 4).",
      },
      {
        name: "Perfect Jeweller's Orb", pt: "Joalheiro perfeito", icon: IMG + "CurrencyRerollSocketNumbers03.webp",
        on: "Gema de habilidade",
        does: "Adiciona 1 soquete de suporte à gema (até 5).",
      },
    ],
  },
  {
    id: "shards",
    title: "Fragmentos",
    intro: "Pedaços de um orb. Quando a pilha enche, eles viram o orb inteiro sozinhos.",
    items: [
      {
        name: "Transmutation Shard", pt: "Fragmento de transmutação", icon: IMG + "CurrencyUpgradeToMagicShard.webp",
        on: "—", does: "Completando a pilha, vira um Orb of Transmutation.",
      },
      {
        name: "Regal Shard", pt: "Fragmento régio", icon: IMG + "CurrencyUpgradeMagicToRareShard.webp",
        on: "—", does: "Completando a pilha, vira um Regal Orb.",
      },
      {
        name: "Chance Shard", pt: "Fragmento de chance", icon: IMG + "CurrencyUpgradeToUniqueShard.webp",
        on: "—", does: "Completando a pilha, vira um Orb of Chance.",
      },
    ],
  },
  {
    id: "runes",
    title: "Runas",
    intro:
      "Vão nos soquetes dos equipamentos. O efeito muda se o soquete é de arma ou de armadura. Valores da versão Lesser; as Greater e Perfect são mais fortes. Não dá para tirar uma runa depois de encaixar.",
    items: [
      { name: "Desert Rune", pt: "Runa do deserto (fogo)", icon: R("FireRune"), on: "Soquete", does: "Fogo.", weapon: "Adiciona dano de fogo (4 a 6)", armour: "+10% de resistência a fogo" },
      { name: "Glacial Rune", pt: "Runa glacial (gelo)", icon: R("ColdRune"), on: "Soquete", does: "Gelo.", weapon: "Adiciona dano de gelo (3 a 5)", armour: "+10% de resistência a gelo" },
      { name: "Storm Rune", pt: "Runa da tempestade (raio)", icon: R("LightningRune"), on: "Soquete", does: "Raio.", weapon: "Adiciona dano de raio (1 a 10)", armour: "+10% de resistência a raio" },
      { name: "Iron Rune", pt: "Runa de ferro", icon: R("EnhanceRune"), on: "Soquete", does: "Dano físico ou defesa.", weapon: "+14% de dano físico", armour: "+14% de armadura, evasão e escudo de energia" },
      { name: "Body Rune", pt: "Runa do corpo (vida)", icon: R("LifeRune"), on: "Soquete", does: "Vida.", weapon: "Rouba 5% do dano físico como vida", armour: "+30 de vida máxima" },
      { name: "Mind Rune", pt: "Runa da mente (mana)", icon: R("ManaRune"), on: "Soquete", does: "Mana.", weapon: "Rouba 5% do dano físico como mana", armour: "+20 de mana máxima" },
      { name: "Rebirth Rune", pt: "Runa do renascimento", icon: R("LifeRecoveryRune"), on: "Soquete", does: "Recuperar vida.", weapon: "+15 de vida por inimigo morto", armour: "Regenera 0,35% da vida por segundo" },
      { name: "Inspiration Rune", pt: "Runa da inspiração", icon: R("ManaRecoveryRune"), on: "Soquete", does: "Recuperar mana.", weapon: "+10 de mana por inimigo morto", armour: "+12% de regeneração de mana" },
      { name: "Stone Rune", pt: "Runa de pedra", icon: R("StunRune"), on: "Soquete", does: "Atordoamento.", weapon: "+20% de acúmulo de atordoamento nos inimigos", armour: "+50 de resistência a atordoamento e efeitos" },
      { name: "Vision Rune", pt: "Runa da visão", icon: R("AccuracyRune"), on: "Soquete", does: "Precisão.", weapon: "+60 de precisão", armour: "+8% de recuperação dos frascos" },
    ],
  },
];
