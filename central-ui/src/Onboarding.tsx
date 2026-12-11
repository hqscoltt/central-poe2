import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Network, Play, Sparkles, X } from "lucide-react";
import { CLASSES, classArtUrl, type ClassInfo } from "./data";
import { TrailerModal, TreeModal } from "./game";
import type { Profile } from "./store";

const DIFFICULTY = ["", "Fácil para iniciante", "Médio", "Difícil"];

export function Difficulty({ level }: { level: 1 | 2 | 3 }) {
  return (
    <span className="difficulty" title={DIFFICULTY[level]}>
      {[1, 2, 3].map((i) => (
        <i key={i} className={i <= level ? "on" : ""} />
      ))}
      <span>{DIFFICULTY[level]}</span>
    </span>
  );
}

/** A trailer or the passive tree, shown over the screen in a site view. */
export function MediaModal({ title, url, onClose }: { title: string; url: string; onClose: () => void }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal framed">
        <header>
          <b>{title}</b>
          <button className="icon-btn" title="Fechar (Esc)" onClick={onClose}>
            <X size={16} />
          </button>
        </header>
        <webview src={url} partition="persist:central-sites" className="webview" />
      </div>
    </div>
  );
}

/** Full-screen class artwork behind the picker; cross-fades when the class changes. */
function ArtBackdrop({ cls }: { cls?: ClassInfo }) {
  const [shown, setShown] = useState<string[]>([]);
  const url = cls ? classArtUrl(cls) : undefined;
  useEffect(() => {
    if (!url) return;
    setShown((s) => [...s.filter((u) => u !== url).slice(-1), url]);
  }, [url]);
  return (
    <div className="ob-backdrop" aria-hidden>
      {shown.map((u) => (
        <div key={u} className={"ob-art" + (u === url ? " on" : "")} style={{ backgroundImage: `url("${u}")` }} />
      ))}
    </div>
  );
}

export function Onboarding({
  initial,
  onDone,
  onCancel,
}: {
  initial?: Profile | null;
  onDone: (p: Profile) => void;
  onCancel?: () => void;
}) {
  const [step, setStep] = useState<1 | 2>(1);
  const [classId, setClassId] = useState<string | undefined>(initial?.classId);
  const [hoverId, setHoverId] = useState<string | undefined>();
  const [ascId, setAscId] = useState<string | undefined>(initial?.ascendancyId);
  const [name, setName] = useState(initial?.charName ?? "");
  const [media, setMedia] = useState<{ kind: "trailer" | "tree"; cls: ClassInfo } | null>(null);
  const cls = CLASSES.find((c) => c.id === classId);
  const preview = CLASSES.find((c) => c.id === (step === 1 ? hoverId ?? classId : classId));

  const pick = (c: ClassInfo) => {
    if (c.id !== classId) setAscId(undefined);
    setClassId(c.id);
    setStep(2);
  };
  const trailer = (c: ClassInfo) => setMedia({ kind: "trailer", cls: c });
  const tree = (c: ClassInfo) => setMedia({ kind: "tree", cls: c });

  return (
    <div className="ob-wrap">
      <ArtBackdrop cls={preview} />
      <div className="onboarding">
        <header className="ob-head">
          <Sparkles size={22} strokeWidth={1.5} />
          <div>
            <h1>{step === 1 ? "Qual classe você vai jogar?" : `Seu ${cls?.namePt ?? ""}`}</h1>
            <p>
              {step === 1
                ? "Escolha a classe do seu personagem. A Central mostra as dicas e os guias certos para ela."
                : "Se já sabe a ascendência (a evolução da classe), escolha abaixo. Se não sabe, tudo bem: dá para escolher depois."}
            </p>
          </div>
          {onCancel && step === 1 && (
            <button className="btn ghost" onClick={onCancel}>
              Cancelar
            </button>
          )}
        </header>

        {step === 1 && (
          <div className="class-grid" onMouseLeave={() => setHoverId(undefined)}>
            {CLASSES.map((c) => {
              const Icon = c.icon;
              return (
                <div
                  key={c.id}
                  role="button"
                  tabIndex={0}
                  className={"class-card" + (c.id === classId ? " selected" : "")}
                  onClick={() => pick(c)}
                  onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && pick(c)}
                  onMouseEnter={() => setHoverId(c.id)}
                >
                  <span className="class-art" style={{ backgroundImage: `url("${classArtUrl(c)}")` }} />
                  <span className="class-body">
                    <span className="class-icon">
                      <Icon size={22} strokeWidth={1.5} />
                    </span>
                    <b>{c.namePt}</b>
                    <small className="en">{c.name}</small>
                    <span className="tag">{c.tagline}</span>
                    <Difficulty level={c.difficulty} />
                  </span>
                  <span className="class-actions">
                    <button
                      className="chip"
                      title="Ver o trailer"
                      onClick={(e) => {
                        e.stopPropagation();
                        trailer(c);
                      }}
                    >
                      <Play size={13} fill="currentColor" /> Trailer
                    </button>
                    <button
                      className="chip"
                      title="Ver a árvore de passivas"
                      onClick={(e) => {
                        e.stopPropagation();
                        tree(c);
                      }}
                    >
                      <Network size={13} /> Árvore
                    </button>
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {step === 2 && cls && (
          <div className="ob-step2">
            <div className="ob-media">
              <button className="btn ghost" onClick={() => trailer(cls)}>
                <Play size={15} fill="currentColor" /> Ver trailer
              </button>
              <button className="btn ghost" onClick={() => tree(cls)}>
                <Network size={15} /> Ver árvore de passivas
              </button>
            </div>
            <div className="asc-grid">
              <button className={"asc-card" + (!ascId ? " selected" : "")} onClick={() => setAscId(undefined)}>
                <b>Ainda não sei</b>
                <small>Você escolhe na primeira prova de ascensão, lá pelo Ato 2.</small>
              </button>
              {cls.ascendancies.map((a) => (
                <button
                  key={a.id}
                  disabled={a.later}
                  className={"asc-card" + (ascId === a.id ? " selected" : "")}
                  onClick={() => setAscId(a.id)}
                >
                  <b>{a.name}</b>
                  <small>{a.later ? "Chega em uma atualização futura" : a.summary}</small>
                </button>
              ))}
            </div>

            <label className="field">
              <span>Nome do personagem (opcional)</span>
              <input
                value={name}
                maxLength={24}
                placeholder="Ex.: MeuPersonagem"
                onChange={(e) => setName(e.target.value)}
              />
            </label>

            <div className="ob-actions">
              <button className="btn ghost" onClick={() => setStep(1)}>
                <ArrowLeft size={16} /> Trocar classe
              </button>
              <button
                className="btn gold"
                onClick={() => onDone({ classId: cls.id, ascendancyId: ascId, charName: name.trim() || undefined })}
              >
                <Check size={16} /> Começar <ArrowRight size={16} />
              </button>
            </div>
          </div>
        )}
      </div>
      {media?.kind === "trailer" && <TrailerModal cls={media.cls} onClose={() => setMedia(null)} />}
      {media?.kind === "tree" && <TreeModal cls={media.cls} onClose={() => setMedia(null)} />}
    </div>
  );
}
