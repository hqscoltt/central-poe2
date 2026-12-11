import { useState } from "react";
import { ArrowLeft, ArrowRight, Check, Sparkles } from "lucide-react";
import { CLASSES, type ClassInfo } from "./data";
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
  const [ascId, setAscId] = useState<string | undefined>(initial?.ascendancyId);
  const [name, setName] = useState(initial?.charName ?? "");
  const cls = CLASSES.find((c) => c.id === classId);

  const pick = (c: ClassInfo) => {
    if (c.id !== classId) setAscId(undefined);
    setClassId(c.id);
    setStep(2);
  };

  return (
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
        <div className="class-grid">
          {CLASSES.map((c) => {
            const Icon = c.icon;
            return (
              <button
                key={c.id}
                className={"class-card" + (c.id === classId ? " selected" : "")}
                onClick={() => pick(c)}
              >
                <span className="class-icon">
                  <Icon size={26} strokeWidth={1.5} />
                </span>
                <b>{c.namePt}</b>
                <small className="en">{c.name}</small>
                <span className="tag">{c.tagline}</span>
                <Difficulty level={c.difficulty} />
              </button>
            );
          })}
        </div>
      )}

      {step === 2 && cls && (
        <div className="ob-step2">
          <div className="asc-grid">
            <button
              className={"asc-card" + (!ascId ? " selected" : "")}
              onClick={() => setAscId(undefined)}
            >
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
              onClick={() =>
                onDone({ classId: cls.id, ascendancyId: ascId, charName: name.trim() || undefined })
              }
            >
              <Check size={16} /> Começar <ArrowRight size={16} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
