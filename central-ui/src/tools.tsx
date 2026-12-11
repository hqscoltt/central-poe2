import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ClipboardPaste,
  Coins,
  Download,
  ExternalLink,
  FolderOpen,
  Funnel,
  Gem,
  Import,
  MapPinned,
  RefreshCw,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  XCircle,
} from "lucide-react";
import { CLASSES, classGuideUrl, type ClassInfo, type Def, type Stat } from "./data";
import {
  bridge,
  useStored,
  type Economy,
  type FilterStatus,
  type GameState,
  type BuildItem,
  type BuildStage,
  type ImportedBuild,
  type Profile,
} from "./store";

const Panel = ({ children }: { children: ReactNode }) => <div className="home tool">{children}</div>;

const Head = ({ icon: Icon, title, sub }: { icon: typeof Gem; title: string; sub: string }) => (
  <header className="tool-head">
    <span className="hero-icon small"><Icon size={26} strokeWidth={1.25} /></span>
    <div>
      <h2>{title}</h2>
      <p>{sub}</p>
    </div>
  </header>
);

const Err = ({ msg }: { msg?: string }) => (msg ? <p className="err"><AlertTriangle size={14} /> {msg}</p> : null);

/* ================================================================ leveling */

/** PoE2: no XP penalty while the gap is at most 3 + level/16 */
const safeGap = (lvl: number) => 3 + Math.floor(lvl / 16);

export function LevelingPanel({ profile, openUrl, openPlan }: { profile: Profile; openUrl: (t: string, u: string) => void; openPlan: () => void }) {
  const [g, setG] = useState<GameState>({ found: false });
  const [build] = useStored<ImportedBuild | null>("build", null);
  const [manual] = useStored<number | null>("planLevel", null);
  const cls = CLASSES.find((c) => c.id === profile.classId);

  useEffect(() => {
    bridge.gameState().then((r) => r.ok && setG(r.data));
    return bridge.onGame(setG);
  }, []);

  let verdict: ReactNode = null;
  if (g.areaLevel && g.charLevel) {
    const gap = safeGap(g.charLevel);
    const diff = g.charLevel - g.areaLevel;
    verdict =
      diff > gap ? (
        <p className="verdict warn"><TrendingUp size={16} /> Você está forte demais para esta área: está ganhando menos experiência. Avance para a próxima.</p>
      ) : -diff > gap ? (
        <p className="verdict bad"><AlertTriangle size={16} /> Área perigosa para o seu nível. Volte uma área ou suba de nível antes.</p>
      ) : (
        <p className="verdict good"><CheckCircle2 size={16} /> Nível ideal para esta área. Pode seguir!</p>
      );
  }

  return (
    <Panel>
      <Head icon={MapPinned} title="Guia de leveling" sub="A Central lê o registro do jogo (Client.txt) e mostra onde você está. Não mexe no jogo." />
      <div className="cards">
        <section className="card framed">
          <h3><MapPinned size={15} /> Agora</h3>
          {!g.found ? (
            <>
              <p>Ainda não achei o registro do jogo. Ele aparece depois que você abre o Path of Exile 2 pela primeira vez.</p>
              <button className="btn ghost small" onClick={() => bridge.chooseGameLog().then((r) => r.ok && setG(r.data))}>
                <FolderOpen size={14} /> Escolher o Client.txt
              </button>
              <p className="hint">Fica na pasta do jogo, dentro de <b>logs</b>.</p>
            </>
          ) : (
            <>
              <dl className="facts big">
                <dt>Área</dt><dd>{g.zone ?? "—"}</dd>
                <dt>Nível da área</dt><dd>{g.areaLevel ?? "—"}</dd>
                <dt>Personagem</dt><dd>{g.charName ? `${g.charName} (${g.charClass}) · nível ${g.charLevel}` : "suba um nível para eu reconhecer"}</dd>
              </dl>
              {verdict}
              {g.zone && (
                <div className="link-row">
                  <button className="link" onClick={() => openUrl(`Wiki: ${g.zone}`, `https://www.poe2wiki.net/index.php?search=${encodeURIComponent(g.zone!)}`)}>
                    <BookOpen size={14} /> O que tem em {g.zone} (wiki)
                  </button>
                </div>
              )}
            </>
          )}
        </section>
        <section className="card framed">
          <h3><Gem size={15} /> Sua build agora</h3>
          {build?.stages?.length ? (
            (() => {
              const lvl = manual ?? g.charLevel ?? 1;
              const i = stageIndex(build.stages, lvl);
              const st = build.stages[i];
              const nx = build.stages[i + 1];
              return (
                <>
                  <p>Etapa <b>{st.title}</b> · {st.groups.reduce((n, x) => n + x.gems.length, 0)} gemas · {st.items.length} itens.</p>
                  {nx && <p className="hint">Próxima: <b>{nx.title}</b> no nível {nx.guessed ? "~" : ""}{nx.minLevel}.</p>}
                  <button className="btn gold small" onClick={openPlan}><Gem size={14} /> Ver o que buscar</button>
                </>
              );
            })()
          ) : (
            <>
              <p>Importe uma build e eu mostro aqui as gemas e os itens certos para o seu nível.</p>
              <button className="btn ghost small" onClick={openPlan}><Import size={14} /> Importar build</button>
            </>
          )}
        </section>
        <section className="card framed">
          <h3><BookOpen size={15} /> Passo a passo</h3>
          <ul>
            <li>Faça as missões principais e mate os bosses de cada ato.</li>
            <li>Mantenha o nível perto do nível da área (a Central avisa acima).</li>
            <li>Pegue as provas de ascensão assim que liberarem (Ato 2 em diante).</li>
            <li>Troque de arma sempre que achar uma com mais dano.</li>
          </ul>
          {cls && (
            <div className="link-row">
              <button className="link" onClick={() => openUrl(`Guia ${cls.namePt}`, classGuideUrl(cls))}>
                <BookOpen size={14} /> Guia de leveling do {cls.namePt}
              </button>
            </div>
          )}
        </section>
      </div>
    </Panel>
  );
}

/* ================================================================ item check */

const STAT_NAME: Record<Stat, string> = { str: "Força", dex: "Destreza", int: "Inteligência" };
const STAT_RE: Record<Stat, RegExp> = { str: /Strength|Str\b/i, dex: /Dexterity|Dex\b/i, int: /Intelligence|Int\b/i };
const DEF_NAME: Record<Def, string> = { armour: "Armadura", evasion: "Evasão", es: "Energy Shield" };
const DEF_RE: Record<Def, RegExp> = { armour: /^Armour:/im, evasion: /^Evasion Rating:/im, es: /^Energy Shield:/im };
const WEAPONS: Record<string, RegExp> = {
  shadow: /Dagger|Claw/i,
  duelist: /Sword/i,
  ranger: /Bow\b|Bows/i,
  huntress: /Spear|Buckler/i,
  mercenary: /Crossbow/i,
  monk: /Quarterstaff|Quarterstaves/i,
  sorceress: /Staff|Staves|Wand/i,
  witch: /Sceptre|Wand|Staff|Staves/i,
  warrior: /Mace/i,
  druid: /Talisman/i,
};
const WEAPON_CLASSES = /Sword|Axe|Mace|Dagger|Claw|Bow|Crossbow|Spear|Flail|Quarterstaff|Quarterstaves|Staff|Staves|Wand|Sceptre|Talisman/i;

interface Check {
  ok: boolean | null;
  text: string;
}

export function analyzeItem(text: string, cls: ClassInfo): { name: string; checks: Check[]; score: number } | null {
  if (!/Item Class:|Rarity:/i.test(text)) return null;
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const rarityIdx = lines.findIndex((l) => /^Rarity:/i.test(l));
  const name = [lines[rarityIdx + 1], lines[rarityIdx + 2]].filter((l) => l && !/^-+$/.test(l)).join(" ");
  const itemClass = (text.match(/Item Class:\s*(.+)/i) ?? [])[1] ?? "";
  const checks: Check[] = [];

  if (WEAPON_CLASSES.test(itemClass)) {
    const fits = WEAPONS[cls.id]?.test(itemClass);
    checks.push({ ok: !!fits, text: fits ? `${itemClass}: arma do ${cls.namePt}.` : `${itemClass}: o ${cls.namePt} normalmente não usa esta arma.` });
  }

  const defs = (Object.keys(DEF_RE) as Def[]).filter((d) => DEF_RE[d].test(text));
  if (defs.length) {
    const good = defs.filter((d) => cls.wants.defs.includes(d));
    checks.push({
      ok: good.length > 0,
      text: good.length
        ? `Defesa certa para você: ${good.map((d) => DEF_NAME[d]).join(" + ")}.`
        : `Defesa de outra classe (${defs.map((d) => DEF_NAME[d]).join(" + ")}). Você usa ${cls.wants.defs.map((d) => DEF_NAME[d]).join(" + ")}.`,
    });
  }

  const req = lines.find((l) => /^Requires?:/i.test(l)) ?? "";
  const reqStats = (Object.keys(STAT_RE) as Stat[]).filter((s) => STAT_RE[s].test(req.replace(/Level \d+/i, "")));
  if (reqStats.length) {
    const foreign = reqStats.filter((s) => !cls.wants.stats.includes(s));
    checks.push({
      ok: foreign.length === 0,
      text: foreign.length
        ? `Pede ${foreign.map((s) => STAT_NAME[s]).join(" e ")}, que não é atributo principal do ${cls.namePt}.`
        : `Os requisitos combinam com seus atributos.`,
    });
  }

  const mods = lines.filter((l) => /^[+-]?\d|increased|reduced|more|less|Adds|Gain/i.test(l) && !/^(Requires|Item Level|Level|Quality)/i.test(l));
  const has = (re: RegExp) => mods.some((m) => re.test(m));
  if (has(/maximum Life/i)) checks.push({ ok: true, text: "Tem vida máxima: sempre bom." });
  if (has(/Resistance/i)) checks.push({ ok: true, text: "Tem resistência: ajuda a chegar nos 75%." });
  if (has(/Movement Speed/i)) checks.push({ ok: true, text: "Velocidade de movimento: ótimo em botas." });
  for (const s of cls.wants.stats) if (has(new RegExp(`to (${STAT_RE[s].source.split("|")[0]}|all Attributes)`, "i"))) checks.push({ ok: true, text: `Dá ${STAT_NAME[s]}, que você usa.` });
  if (has(/Physical Damage|Attack Speed|Critical/i) && WEAPON_CLASSES.test(itemClass)) checks.push({ ok: true, text: "Mods de dano na arma." });
  if (/^Corrupted$/m.test(text)) checks.push({ ok: null, text: "Item corrompido: não dá para mudar mais com moedas." });
  if (/^Unidentified$/m.test(text)) checks.push({ ok: null, text: "Item não identificado: use um Scroll of Wisdom para ver os mods." });

  const score = checks.reduce((n, c) => n + (c.ok === true ? 1 : c.ok === false ? -2 : 0), 0);
  return { name: name || itemClass || "Item", checks, score };
}

export function ItemCheckPanel({ profile }: { profile: Profile }) {
  const cls = CLASSES.find((c) => c.id === profile.classId) ?? CLASSES[0];
  const [text, setText] = useStored("itemText", "");
  const [err, setErr] = useState<string>();
  const result = text ? analyzeItem(text, cls) : null;

  const paste = async () => {
    const r = await bridge.readClipboard();
    if (!r.ok) return setErr(r.error);
    setErr(r.data.trim() ? undefined : "A área de transferência está vazia.");
    setText(r.data);
  };

  return (
    <Panel>
      <Head icon={ShieldCheck} title="Esse item serve?" sub={`Dica rápida para o seu ${cls.namePt}. Para comparar de verdade, cole o item no Path of Building.`} />
      <div className="cards">
        <section className="card framed">
          <h3><ClipboardPaste size={15} /> Como usar</h3>
          <ol className="steps">
            <li>No jogo, passe o mouse no item e aperte <kbd>Ctrl</kbd> + <kbd>C</kbd>.</li>
            <li>Volte aqui e clique em <b>Colar item</b>.</li>
          </ol>
          <button className="btn gold" onClick={paste}><ClipboardPaste size={16} /> Colar item</button>
          <Err msg={err} />
          <textarea className="item-text" value={text} onChange={(e) => setText(e.target.value)} placeholder="…ou cole o texto do item aqui" spellCheck={false} />
        </section>
        <section className="card framed">
          <h3><ShieldCheck size={15} /> Resultado</h3>
          {!text && <p className="hint">Nenhum item ainda.</p>}
          {text && !result && <p className="err"><AlertTriangle size={14} /> Isso não parece um item copiado do jogo.</p>}
          {result && (
            <>
              <p className={"verdict " + (result.score >= 2 ? "good" : result.score >= 0 ? "warn" : "bad")}>
                {result.score >= 2 ? <CheckCircle2 size={16} /> : result.score >= 0 ? <AlertTriangle size={16} /> : <XCircle size={16} />}
                <span><b>{result.name}</b> — {result.score >= 2 ? "bom para você" : result.score >= 0 ? "pode servir, confira" : "provavelmente não é para você"}</span>
              </p>
              <ul className="checks">
                {result.checks.map((c) => (
                  <li key={c.text} className={c.ok === true ? "good" : c.ok === false ? "bad" : "info"}>
                    {c.ok === true ? <CheckCircle2 size={14} /> : c.ok === false ? <XCircle size={14} /> : <AlertTriangle size={14} />} {c.text}
                  </li>
                ))}
                {!result.checks.length && <li className="info"><AlertTriangle size={14} /> Não achei nada para avaliar neste item.</li>}
              </ul>
            </>
          )}
        </section>
      </div>
    </Panel>
  );
}

/* ================================================================ loot filter */

export function FilterPanel({ openUrl }: { openUrl: (t: string, u: string) => void }) {
  const [st, setSt] = useState<FilterStatus>();
  const [busy, setBusy] = useState<string>();
  const [err, setErr] = useState<string>();
  const [auto, setAuto] = useState(true);

  useEffect(() => {
    bridge.filterStatus().then((r) => {
      if (r.ok) {
        setSt(r.data);
        if (r.data.installed) setAuto(r.data.installed.auto);
      } else setErr(r.error);
    });
  }, []);

  const install = async (file: string) => {
    setBusy(file);
    setErr(undefined);
    const r = await bridge.installFilter(file, auto);
    setBusy(undefined);
    if (r.ok) setSt(r.data);
    else setErr(`Não deu para baixar: ${r.error}`);
  };

  const inst = st?.installed;
  return (
    <Panel>
      <Head icon={Funnel} title="Filtro de loot NeverSink" sub="Destaca no chão o que vale a pena e esconde o lixo. A Central baixa e mantém atualizado." />
      <div className="cards">
        <section className="card framed">
          <h3><Download size={15} /> Escolha o filtro</h3>
          {st && !st.gameFolderFound && <p className="err"><AlertTriangle size={14} /> Ainda não achei a pasta do jogo em Documentos. Abra o jogo uma vez; a Central cria a pasta se precisar.</p>}
          <div className="filter-list">
            {st?.levels.map((l) => (
              <button key={l.file} className={"asc-card" + (inst?.file === l.file ? " selected" : "")} disabled={!!busy} onClick={() => install(l.file)}>
                <b>{l.name} {busy === l.file && <RefreshCw size={13} className="spin" />}</b>
                <small>{l.hint}</small>
              </button>
            ))}
          </div>
          <label className="switch">
            <input type="checkbox" checked={auto} onChange={(e) => { setAuto(e.target.checked); bridge.setFilterAuto(e.target.checked).then((r) => r.ok && setSt(r.data)); }} />
            <span className="track"><i /></span>
            Atualizar sozinho quando sair versão nova
          </label>
          <Err msg={err} />
        </section>
        <section className="card framed">
          <h3><CheckCircle2 size={15} /> Depois de baixar</h3>
          {inst ? (
            <p className="verdict good"><CheckCircle2 size={16} /> Instalado: {st!.levels.find((l) => l.file === inst.file)?.name} ({inst.tag}), em {new Date(inst.installedAt).toLocaleString("pt-BR")}.</p>
          ) : (
            <p className="hint">Nenhum filtro baixado pela Central ainda.</p>
          )}
          <ol className="steps">
            <li>No jogo: <b>Opções → Game → Item Filter</b>.</li>
            <li>Escolha <b>NeverSink's filter 2</b> com o nome do nível que você baixou.</li>
            <li>Quando a Central atualizar o filtro, clique no botão de recarregar ao lado dele.</li>
          </ol>
          <div className="link-row">
            <button className="link" onClick={() => openUrl("Filtro de Loot", "https://www.pathofexile.com/item-filter/ladder/follower/type/PoE2")}>
              <ExternalLink size={14} /> Outra opção: seguir o filtro pelo site oficial
            </button>
          </div>
          {st && <p className="hint">Pasta: {st.dir}</p>}
        </section>
      </div>
    </Panel>
  );
}

/* ================================================================ build import */

const SLOT_PT: Record<string, string> = {
  "Weapon 1": "Arma", "Weapon 2": "Mão secundária", Helmet: "Elmo", "Body Armour": "Peitoral", Gloves: "Luvas", Boots: "Botas",
  Amulet: "Amuleto", "Ring 1": "Anel", "Ring 2": "Anel", Belt: "Cinto", "Flask 1": "Frasco de vida", "Flask 2": "Frasco de mana",
  "Charm 1": "Amuleto de proteção", "Charm 2": "Amuleto de proteção", "Charm 3": "Amuleto de proteção",
};
const RARITY_PT: Record<string, string> = { UNIQUE: "Único", RARE: "Raro", MAGIC: "Mágico", NORMAL: "Normal", RELIC: "Relíquia" };

/** Stage the character should follow at this level: the last one that already started. */
export function stageIndex(stages: BuildStage[], level: number) {
  let idx = 0;
  stages.forEach((s, i) => {
    if ((s.minLevel ?? 1) <= level) idx = i;
  });
  return idx;
}

const tradeLeague = () => {
  try {
    return JSON.parse(localStorage.getItem("central.tool.league") ?? "null") || "Standard";
  } catch {
    return "Standard";
  }
};
const tradeUrl = (it: BuildItem) => {
  const query: Record<string, unknown> = { status: { option: "online" }, type: it.base };
  if (it.rarity === "UNIQUE") query.name = it.name;
  return `https://www.pathofexile.com/trade2/search/poe2/${encodeURIComponent(tradeLeague())}?q=${encodeURIComponent(JSON.stringify({ query }))}`;
};
const wikiUrl = (q: string) => `https://www.poe2wiki.net/index.php?search=${encodeURIComponent(q)}`;

/** Where to get the item, in plain words. */
function farmHint(it: BuildItem, areaLevel?: number): { text: string; here?: boolean } {
  const req = it.levelReq;
  const here = req !== undefined && areaLevel !== undefined ? areaLevel >= req : undefined;
  if (it.rarity === "UNIQUE")
    return { text: `Cai em qualquer área de nível ${req ?? "?"} ou mais (alguns únicos só caem de bosses: veja na wiki).`, here };
  if (it.rarity === "RARE")
    return { text: `Procure um ${it.base} raro com os atributos abaixo. Cai em áreas de nível ${req ?? "?"} ou mais, ou compre no mercado.`, here };
  return { text: `Base ${it.base}: cai em áreas de nível ${req ?? "?"} ou mais. Melhore com Orbs.`, here };
}

const allGems = (s?: BuildStage) => new Set(s?.groups.flatMap((g) => g.gems.map((x) => x.name)) ?? []);
const itemKey = (it: BuildItem) => `${it.slot}|${it.name}|${it.base}`;

/** The live part: picks the stage for the character's level and lists what to get next. */
function BuildPlan({ build, openUrl }: { build: ImportedBuild; openUrl: (t: string, u: string) => void }) {
  const stages = build.stages?.length ? build.stages : [{ title: "Build", minLevel: 1, groups: build.groups, items: [] }];
  const [g, setG] = useState<GameState>({ found: false });
  const [manual, setManual] = useStored<number | null>("planLevel", null);
  useEffect(() => {
    bridge.gameState().then((r) => r.ok && setG(r.data));
    return bridge.onGame(setG);
  }, []);
  const auto = manual === null;
  const level = manual ?? g.charLevel ?? 1;
  const idx = stageIndex(stages, level);
  const st = stages[idx];
  const prev = stages[idx - 1];
  const next = stages[idx + 1];
  const oldGems = allGems(prev);
  const oldItems = new Set(prev?.items.map(itemKey) ?? []);

  return (
    <>
      <section className="card framed wide">
        <h3><MapPinned size={15} /> Seu nível</h3>
        <div className="lvl-row">
          <span className="lvl-num">{level}</span>
          <input type="range" min={1} max={100} value={level} onChange={(e) => setManual(+e.target.value)} aria-label="Nível do personagem" />
          {auto ? (
            <span className="pill on"><CheckCircle2 size={13} /> {g.charLevel ? `Seguindo ${g.charName ?? "seu personagem"}` : "Abra o jogo para eu seguir seu nível"}</span>
          ) : (
            <button className="btn ghost small" onClick={() => setManual(null)}><RefreshCw size={13} /> Seguir meu personagem</button>
          )}
        </div>
        {stages.length > 1 && (
          <div className="stage-chips">
            {stages.map((s, i) => (
              <button key={i} className={"chip" + (i === idx ? " on" : "")} onClick={() => setManual(s.minLevel ?? 1)} title={s.guessed ? "Nível estimado: o título da etapa não diz o nível" : undefined}>
                {s.title} <i>nv {s.guessed ? "~" : ""}{s.minLevel ?? 1}+</i>
              </button>
            ))}
          </div>
        )}
        {g.zone && (
          <p className="hint">Você está em <b>{g.zone}</b>{g.areaLevel ? ` (área nível ${g.areaLevel})` : ""}.</p>
        )}
        {next && (
          <p className="hint">Próxima etapa: <b>{next.title}</b> no nível {next.guessed ? "~" : ""}{next.minLevel}.</p>
        )}
      </section>

      <section className="card framed wide">
        <h3><Gem size={15} /> Gemas · {st.title}</h3>
        <div className="gem-groups">
          {st.groups.map((grp, i) => (
            <div key={i} className="gem-group">
              {grp.label && <small>{grp.label}</small>}
              {grp.gems.map((gem, j) => (
                <span key={j} className={"gem" + (j === 0 ? " main" : "") + (prev && !oldGems.has(gem.name) ? " new" : "")}>
                  {gem.name}{gem.level ? <i>{gem.level}</i> : null}
                  {prev && !oldGems.has(gem.name) && <em>novo</em>}
                </span>
              ))}
            </div>
          ))}
          {!st.groups.length && <p className="hint">Esta etapa não tem gemas.</p>}
        </div>
        <p className="hint">As gemas vêm das <b>Uncut Skill Gems</b> e <b>Uncut Support Gems</b> que caem dos monstros: quanto maior o nível da área, maior o nível da gema.</p>
      </section>

      <section className="card framed wide">
        <h3><ShieldCheck size={15} /> Itens para buscar · {st.title}</h3>
        {!st.items.length && <p className="hint">Esta build não traz itens para esta etapa.</p>}
        <div className="item-grid">
          {st.items.map((it, i) => {
            const isNew = !!prev && !oldItems.has(itemKey(it));
            const farm = farmHint(it, g.areaLevel);
            return (
              <article key={i} className={"build-item r-" + it.rarity.toLowerCase() + (isNew ? " new" : "")}>
                <header>
                  <small>{SLOT_PT[it.slot] ?? it.slot}{isNew && <em>novo</em>}</small>
                  <b>{it.name}</b>
                  {it.rarity !== "NORMAL" && it.name !== it.base && <span className="base">{it.base}</span>}
                  <span className="rar">{RARITY_PT[it.rarity] ?? it.rarity}{it.levelReq ? ` · requer nível ${it.levelReq}` : ""}</span>
                </header>
                {it.mods.length > 0 && (
                  <ul className="mods">{it.mods.slice(0, 5).map((m, j) => <li key={j}>{m}</li>)}</ul>
                )}
                <p className="farm">
                  {farm.here === true && <span className="ok"><CheckCircle2 size={13} /> Pode cair onde você está. </span>}
                  {farm.here === false && <span className="no"><XCircle size={13} /> Ainda não cai na sua área. </span>}
                  {farm.text}
                </p>
                <div className="row">
                  <button className="link" onClick={() => openUrl(`Wiki: ${it.rarity === "UNIQUE" ? it.name : it.base}`, wikiUrl(it.rarity === "UNIQUE" ? it.name : it.base))}>
                    <BookOpen size={13} /> Onde cai
                  </button>
                  <button className="link" onClick={() => openUrl(`Mercado: ${it.rarity === "UNIQUE" ? it.name : it.base}`, tradeUrl(it))}>
                    <Coins size={13} /> Comprar
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </>
  );
}

export function BuildPanel({ profile, onUseClass, openUrl }: { profile: Profile; onUseClass: (id: string, asc?: string) => void; openUrl: (t: string, u: string) => void }) {
  const [input, setInput] = useState("");
  const [build, setBuild] = useStored<ImportedBuild | null>("build", null);
  const [, setManual] = useStored<number | null>("planLevel", null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();

  const load = async (text: string) => {
    if (!text.trim()) return;
    if (/maxroll\.gg|poe\.ninja|poe2db/.test(text) && !/pobb\.in|pastebin/.test(text)) {
      setErr("Esse link é de site: lá, use o botão de exportar para o Path of Building, copie o código e cole aqui.");
      openUrl("Build", text.trim());
      return;
    }
    setBusy(true);
    setErr(undefined);
    const r = await bridge.importBuild(text);
    setBusy(false);
    if (r.ok) {
      setBuild(r.data);
      setManual(null);
    } else setErr(r.error);
  };

  const match = CLASSES.find((c) => c.name.toLowerCase() === build?.className?.toLowerCase());
  const asc = match?.ascendancies.find((a) => a.name.toLowerCase() === build?.ascendancy?.toLowerCase());

  return (
    <Panel>
      <Head icon={Import} title="Plano da build" sub="Cole uma build do Path of Building. A Central segue o seu nível e mostra as gemas e os itens certos para cada etapa, e onde conseguir." />
      <div className="cards">
        <section className="card framed">
          <h3><Import size={15} /> {build ? "Trocar build" : "Colar build"}</h3>
          <textarea className="item-text short" value={input} onChange={(e) => setInput(e.target.value)} placeholder="https://pobb.in/…  ou o código do Path of Building" spellCheck={false} />
          <div className="row">
            <button className="btn gold" disabled={busy} onClick={() => load(input)}>
              {busy ? <RefreshCw size={16} className="spin" /> : <Import size={16} />} Importar
            </button>
            <button className="btn ghost" onClick={async () => { const r = await bridge.readClipboard(); if (r.ok) { setInput(r.data); load(r.data); } }}>
              <ClipboardPaste size={16} /> Colar e importar
            </button>
          </div>
          <Err msg={err} />
          <p className="hint">Nos guias do Maxroll e do Mobalytics, use o botão do <b>Path of Building</b> para copiar o código. Builds com várias etapas (nível 1, 12, 30…) viram um plano completo.</p>
        </section>
        {build && (
          <section className="card framed">
            <h3><Gem size={15} /> {build.className ?? "Build"}{build.ascendancy ? ` · ${build.ascendancy}` : ""}</h3>
            <dl className="facts">
              <dt>Etapas</dt><dd>{build.stages?.length ?? 1}</dd>
              <dt>Nível final</dt><dd>{build.level ?? "—"}</dd>
            </dl>
            {match && match.id !== profile.classId && (
              <p className="verdict warn"><AlertTriangle size={16} /> Esta build é de {match.namePt}, mas seu personagem na Central é outro.
                <button className="btn ghost small" onClick={() => onUseClass(match.id, asc?.id)}>Usar {match.namePt}</button></p>
            )}
            <button className="link" onClick={() => setBuild(null)}><XCircle size={13} /> Remover build</button>
          </section>
        )}
        {build && <BuildPlan build={build} openUrl={openUrl} />}
      </div>
    </Panel>
  );
}
/* ================================================================ economy */

export function EconomyPanel({ openUrl }: { openUrl: (t: string, u: string) => void }) {
  const [league, setLeague] = useStored<string | undefined>("league", undefined);
  const [eco, setEco] = useState<Economy>();
  const [err, setErr] = useState<string>();
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (lg?: string) => {
    setBusy(true);
    const r = await bridge.economy(lg);
    setBusy(false);
    if (r.ok) {
      setEco(r.data);
      setErr(undefined);
    } else setErr(`Não deu para buscar preços: ${r.error}`);
  }, []);

  useEffect(() => {
    load(league);
  }, [league, load]);

  const fmt = (v?: number) => (v === undefined ? "—" : v >= 100 ? Math.round(v).toLocaleString("pt-BR") : v.toLocaleString("pt-BR", { maximumFractionDigits: 2 }));
  const slug = (eco?.league ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

  return (
    <Panel>
      <Head icon={TrendingUp} title="Economia" sub="Preço das moedas na liga, pelo poe.ninja. Atualiza quando você abre." />
      <section className="card framed">
        <div className="row spread">
          <select value={eco?.league ?? ""} onChange={(e) => setLeague(e.target.value)}>
            {eco?.leagues.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
          <button className="icon-btn" title="Atualizar" onClick={() => load(league)}>
            <RefreshCw size={15} className={busy ? "spin" : ""} />
          </button>
        </div>
        <Err msg={err} />
        {eco && !eco.rows.length && !busy && (
          <p className="hint">Ainda não há preços para esta liga (no começo da liga leva algumas horas).
            <button className="link" onClick={() => openUrl("poe.ninja", `https://poe.ninja/poe2/economy/${slug}/currency`)}><ExternalLink size={13} /> Ver no poe.ninja</button></p>
        )}
        {!!eco?.rows.length && (
          <table className="prices">
            <thead><tr><th>Moeda</th><th>Valor ({eco.primary === "chaos" ? "Chaos" : eco.primary})</th><th>7 dias</th></tr></thead>
            <tbody>
              {eco.rows.slice(0, 30).map((r) => (
                <tr key={r.id}>
                  <td><span className="cur">{r.icon && <img src={r.icon} alt="" />}{r.name}</span></td>
                  <td>{fmt(r.value)}</td>
                  <td className={r.change === undefined ? "" : r.change >= 0 ? "up" : "down"}>
                    {r.change === undefined ? "" : <>{r.change >= 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />} {Math.round(r.change)}%</>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </Panel>
  );
}
