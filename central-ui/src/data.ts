import type { LucideIcon } from "lucide-react";
import {
  Bomb,
  BookOpen,
  Coins,
  Compass,
  Crosshair,
  Database,
  Funnel,
  Hammer,
  Hand,
  Library,
  Moon,
  PawPrint,
  ScrollText,
  Skull,
  Swords,
  Target,
  Trophy,
  WandSparkles,
} from "lucide-react";

export interface Ascendancy {
  id: string;
  name: string;
  summary: string;
  later?: boolean;
}

export type Stat = "str" | "dex" | "int";
export type Def = "armour" | "evasion" | "es";

export interface ClassInfo {
  id: string;
  name: string;
  namePt: string;
  icon: LucideIcon;
  tagline: string;
  weapons: string;
  attributes: string;
  defense: string;
  difficulty: 1 | 2 | 3;
  style: string;
  tips: string[];
  ascendancies: Ascendancy[];
  /** attributes and defences the class wants on items (used by "Esse item serve?") */
  wants: { stats: Stat[]; defs: Def[] };
  /** official GGG video on YouTube, when one is known */
  trailer?: string;
  /** best beginner guide for the class, when one is known */
  guide?: { title: string; url: string };
}

const maxrollClass = (id: string) => `https://maxroll.gg/poe2/build-guides/${id}`;

export const CLASSES: ClassInfo[] = [
  {
    id: "shadow",
    wants: { stats: ["dex", "int"], defs: ["evasion", "es"] },
    trailer: "FD-lo79LtAM",
    name: "Shadow",
    namePt: "Sombra",
    icon: Moon,
    tagline: "Furtividade, adagas e armadilhas",
    weapons: "Adagas e armadilhas",
    attributes: "Destreza + Inteligência",
    defense: "Evasão + Energy Shield",
    difficulty: 2,
    style: "Você fica invisível (Stealth) e ataca de surpresa (Ambush) para dar golpes muito fortes.",
    tips: [
      "Use Shroud para pular e ficar invisível, depois Viper Strike e Blade of Night.",
      "Nos itens: dano físico, chance de crítico e velocidade de ataque.",
      "Troque de adaga sempre que achar uma melhor nos vendedores.",
    ],
    ascendancies: [
      { id: "assassin", name: "Assassin", summary: "Dano de emboscada com adaga, focado em matar rápido." },
      { id: "infiltrator", name: "Infiltrator", summary: "Ladrão versátil: armadilhas, cegueira e sombras que recebem dano por você." },
    ],
    guide: {
      title: "Dagger Shadow Leveling Guide (ZiggyD)",
      url: "https://maxroll.gg/poe2/build-guides/the-dagger-shadow-leveling-guide",
    },
  },
  {
    id: "duelist",
    trailer: "vA2-Unx51N4",
    wants: { stats: ["str", "dex"], defs: ["armour", "evasion"] },
    name: "Duelist",
    namePt: "Duelista",
    icon: Swords,
    tagline: "Combate corpo a corpo versátil",
    weapons: "Espadas e armas corpo a corpo",
    attributes: "Força + Destreza",
    defense: "Armadura + Evasão",
    difficulty: 3,
    style: "Lutador da linha de frente que combina golpes, bloqueio e combos.",
    tips: [
      "Classe mais difícil para quem está começando: siga um guia à risca.",
      "Corpo a corpo exige defesa: vida e resistências sempre em dia.",
      "Troque de arma assim que achar uma com mais dano físico.",
    ],
    ascendancies: [
      { id: "knight", name: "Knight", summary: "Escudeiro que luta com você, estandartes de guerra e investida de carruagem." },
      { id: "master-at-arms", name: "Master-at-Arms", summary: "Mestre de armas.", later: true },
    ],
  },
  {
    id: "ranger",
    wants: { stats: ["dex"], defs: ["evasion"] },
    trailer: "TCGYmk5Srv4",
    name: "Ranger",
    namePt: "Patrulheira",
    icon: Crosshair,
    tagline: "Arco e flechas à distância",
    weapons: "Arco",
    attributes: "Destreza",
    defense: "Evasão",
    difficulty: 1,
    style: "Ataca de longe com flechas, ótima para quem prefere não chegar perto dos monstros.",
    tips: [
      "Arco com mais dano físico ou elemental é o melhor upgrade.",
      "Evasão ajuda a desviar: priorize em armaduras.",
      "Mantenha distância e ande sempre.",
    ],
    ascendancies: [
      { id: "deadeye", name: "Deadeye", summary: "Projéteis mais fortes e marcas nos inimigos." },
      { id: "pathfinder", name: "Pathfinder", summary: "Frascos fortes e veneno." },
    ],
  },
  {
    id: "huntress",
    trailer: "MKX1aPd6LjQ",
    wants: { stats: ["dex"], defs: ["evasion"] },
    name: "Huntress",
    namePt: "Caçadora",
    icon: Target,
    tagline: "Lança e escudo, perto ou longe",
    weapons: "Lança e broquel",
    attributes: "Destreza",
    defense: "Evasão",
    difficulty: 2,
    style: "Alterna entre golpes corpo a corpo e arremessos de lança.",
    tips: [
      "Lança com mais dano físico é o upgrade principal.",
      "Use ataques à distância para limpar e corpo a corpo para bosses.",
      "Evasão e vida para sobreviver.",
    ],
    ascendancies: [
      { id: "amazon", name: "Amazon", summary: "Dano alto com lança e precisão." },
      { id: "ritualist", name: "Ritualist", summary: "Sacrifícios e sangue para ganhar poder." },
      { id: "spirit-walker", name: "Spirit Walker", summary: "Espíritos e companheiros animais." },
    ],
  },
  {
    id: "mercenary",
    trailer: "mU7mLtj7nxU",
    wants: { stats: ["str", "dex"], defs: ["armour", "evasion"] },
    name: "Mercenary",
    namePt: "Mercenário",
    icon: Bomb,
    tagline: "Besta, munições e granadas",
    weapons: "Besta (crossbow) e granadas",
    attributes: "Força + Destreza",
    defense: "Armadura + Evasão",
    difficulty: 1,
    style: "Atira com besta usando munições especiais e granadas que explodem.",
    tips: [
      "Besta com mais dano físico é o melhor upgrade.",
      "Granadas limpam grupos; munição especial derruba bosses.",
      "Defesa híbrida: armadura e evasão juntas.",
    ],
    ascendancies: [
      { id: "witchhunter", name: "Witchhunter", summary: "Caçador resistente que pune inimigos." },
      { id: "gemling", name: "Gemling Legionnaire", summary: "Mais gemas e atributos." },
      { id: "tactician", name: "Tactician", summary: "Estratégia, suportes e posicionamento." },
    ],
  },
  {
    id: "monk",
    trailer: "cOZJcWgntiM",
    wants: { stats: ["dex", "int"], defs: ["evasion", "es"] },
    name: "Monk",
    namePt: "Monge",
    icon: Hand,
    tagline: "Cajado rápido com raio e gelo",
    weapons: "Cajado (quarterstaff)",
    attributes: "Destreza + Inteligência",
    defense: "Evasão + Energy Shield",
    difficulty: 2,
    style: "Combate corpo a corpo rápido e cheio de combos, com golpes de raio e gelo.",
    tips: [
      "Cajado com mais dano físico ou elemental é o upgrade principal.",
      "Use combos para gerar cargas e soltar golpes fortes.",
      "Evasão e Energy Shield para defesa.",
    ],
    ascendancies: [
      { id: "invoker", name: "Invoker", summary: "Elementos e Energy Shield." },
      { id: "acolyte", name: "Acolyte of Chayula", summary: "Escuridão e poder do caos." },
      { id: "martial-artist", name: "Martial Artist", summary: "Artes marciais e combos." },
    ],
  },
  {
    id: "sorceress",
    trailer: "0VZsq_vJjGk",
    wants: { stats: ["int"], defs: ["es"] },
    name: "Sorceress",
    namePt: "Feiticeira",
    icon: WandSparkles,
    tagline: "Magias de fogo, gelo e raio",
    weapons: "Cajado ou varinha",
    attributes: "Inteligência",
    defense: "Energy Shield",
    difficulty: 1,
    style: "Lança magias elementais de longe. Magias sempre acertam o alvo.",
    tips: [
      "Procure cajado ou varinha com '+X level de magias'.",
      "Energy Shield é sua vida extra: priorize em armaduras.",
      "Mantenha distância dos inimigos.",
    ],
    ascendancies: [
      { id: "stormweaver", name: "Stormweaver", summary: "Tempestades e efeitos elementais." },
      { id: "chronomancer", name: "Chronomancer", summary: "Controle do tempo." },
      { id: "disciple", name: "Disciple of Varashta", summary: "Invoca djinns para lutar." },
    ],
  },
  {
    id: "witch",
    trailer: "82CGiyshJ0c",
    wants: { stats: ["int"], defs: ["es"] },
    name: "Witch",
    namePt: "Bruxa",
    icon: Skull,
    tagline: "Lacaios, caos e fogo",
    weapons: "Cetro, varinha ou cajado",
    attributes: "Inteligência",
    defense: "Energy Shield",
    difficulty: 1,
    style: "Invoca lacaios (minions) que lutam por você, ou usa magias de caos e fogo.",
    tips: [
      "Lacaios são ótimos para iniciantes: eles lutam e você fica seguro.",
      "Procure itens com '+X level de lacaios'.",
      "Energy Shield e resistências sempre em dia.",
    ],
    ascendancies: [
      { id: "infernalist", name: "Infernalist", summary: "Fogo e um cão infernal." },
      { id: "blood-mage", name: "Blood Mage", summary: "Usa a própria vida para lançar magias." },
      { id: "lich", name: "Lich", summary: "Caos e magias amaldiçoadas." },
    ],
  },
  {
    id: "warrior",
    trailer: "MKX1aPd6LjQ",
    wants: { stats: ["str"], defs: ["armour"] },
    name: "Warrior",
    namePt: "Guerreiro",
    icon: Hammer,
    tagline: "Maças pesadas e golpes no chão",
    weapons: "Maças e armas de duas mãos",
    attributes: "Força",
    defense: "Armadura + Vida",
    difficulty: 2,
    style: "Golpes lentos e muito fortes, que tremem o chão, e gritos de guerra.",
    tips: [
      "Começa mais lento: troque a maça sempre que puder.",
      "Armadura e vida alta para aguentar golpes.",
      "Gritos de guerra ajudam a dar mais dano.",
    ],
    ascendancies: [
      { id: "titan", name: "Titan", summary: "Força bruta e golpes gigantes." },
      { id: "warbringer", name: "Warbringer", summary: "Gritos de guerra e totens." },
      { id: "smith", name: "Smith of Kitava", summary: "Ferreiro: melhora o próprio equipamento." },
    ],
  },
  {
    id: "druid",
    wants: { stats: ["str", "int"], defs: ["armour", "es"] },
    trailer: "HUsjULYd2q8",
    name: "Druid",
    namePt: "Druida",
    icon: PawPrint,
    tagline: "Vira urso, lobo e usa a natureza",
    weapons: "Talismã e magias de natureza",
    attributes: "Força + Inteligência",
    defense: "Armadura + Energy Shield",
    difficulty: 2,
    style: "Se transforma em animais (shapeshift) e usa magias de tempestade e natureza.",
    tips: [
      "Escolha uma forma principal e foque nela.",
      "Itens com armadura e Energy Shield.",
      "Siga um guia para não espalhar pontos.",
    ],
    ascendancies: [
      { id: "oracle", name: "Oracle", summary: "Visões do futuro e magias." },
      { id: "shaman", name: "Shaman", summary: "Força da natureza e elementos." },
    ],
  },
];

export const classGuideUrl = (c: ClassInfo) => c.guide?.url ?? maxrollClass(c.id);
export const classBuildsUrl = (c: ClassInfo) => maxrollClass(c.id);
/** class artwork, loaded from Maxroll at run time (not shipped with the app) */
export const classArtUrl = (c: ClassInfo) => `https://assets-ng.maxroll.gg/wordpress/${c.name}Class-img1.webp`;
/** plays inside the app, without the YouTube page around it */
export const classTrailerEmbed = (c: ClassInfo) =>
  `https://www.youtube.com/embed/${c.trailer ?? "NpK-q2hoazc"}?autoplay=1&rel=0&modestbranding=1&hl=pt-BR&cc_lang_pref=pt`;
export const classTrailerUrl = (c: ClassInfo) =>
  c.trailer
    ? `https://www.youtube.com/watch?v=${c.trailer}`
    : `https://www.youtube.com/results?search_query=${encodeURIComponent(`Path of Exile 2 ${c.name} trailer`)}`;
export const PASSIVE_TREE_URL = "https://www.pathofexile.com/passive-skill-tree/poe2";
export const classDbUrl = (c: ClassInfo) => `https://poe2db.tw/us/${c.name}`;

export interface SiteInfo {
  id: string;
  title: string;
  hint: string;
  icon: LucideIcon;
  url: string;
}

export const SITES: SiteInfo[] = [
  { id: "builds", title: "Builds", hint: "Todos os guias (Maxroll)", icon: ScrollText, url: "https://maxroll.gg/poe2/build-guides" },
  { id: "mobalytics", title: "Mobalytics", hint: "Builds e guias de nível", icon: Compass, url: "https://mobalytics.gg/poe-2" },
  { id: "ninja", title: "Ranking", hint: "O que os melhores usam", icon: Trophy, url: "https://poe.ninja/poe2/builds" },
  { id: "trade", title: "Mercado", hint: "Comprar e vender itens", icon: Coins, url: "https://www.pathofexile.com/trade2" },
  { id: "filtro", title: "Filtro de Loot", hint: "Seguir o NeverSink", icon: Funnel, url: "https://www.pathofexile.com/item-filter/ladder/follower/type/PoE2" },
  { id: "poe2db", title: "Banco de Dados", hint: "Itens, mods e gemas", icon: Database, url: "https://poe2db.tw/us/" },
  { id: "craft", title: "Simular Craft", hint: "Testar antes de gastar", icon: Hammer, url: "https://www.craftofexile.com/?game=poe2" },
  { id: "wiki", title: "Wiki", hint: "Mecânicas explicadas", icon: Library, url: "https://www.poe2wiki.net/" },
];

export const GUIDE_ICON = BookOpen;

export const CHECKLIST = [
  "Atualizar o jogo no launcher",
  "Seguir o filtro NeverSink (Filtro de Loot → Follow)",
  "No jogo: Opções → Game → Item Filter → NeverSink",
  "Colocar o jogo em Tela cheia em janela",
  "Criar o personagem na liga nova, modo Softcore Trade",
  "Instalar o Path of Building (botão dourado)",
];

export const GOLDEN_RULES = [
  "Resistência de fogo, gelo e raio sempre subindo até 75%.",
  "Guarde Divine, Chaos, Annulment, Vaal e Fracturing durante os atos.",
  "“More” vale mais que “Increased”. Dano base é o mais importante.",
  "No Ato 4: troque moedas com a Ange e compre upgrades baratos no Mercado.",
  "Faça as provas de ascensão assim que liberarem.",
];
