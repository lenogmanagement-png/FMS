import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, ChevronDown, Download, ChevronUp, GraduationCap, Lightbulb, X, XCircle } from "lucide-react";
import { findTarget } from "./dom";
import { UI, fill, tr } from "./i18n";
import { LESSONS } from "./lessons";
import { goToPage } from "./bridge";
import { useTutorial, WRONG_ATTEMPTS_BEFORE_ANSWER } from "./tutorial-provider";
import type { Lang, TargetSpec } from "./types";

const CARD_W = 380;

type Rect = { top: number; left: number; width: number; height: number };

/** True once the flag has held for `ms` straight (so a button that briefly
 * reads "Saving…" does not flash a "can't see it" notice). */
function useSustained(flag: boolean, ms: number): boolean {
  const [sustained, setSustained] = useState(false);
  useEffect(() => {
    if (!flag) {
      setSustained(false);
      return;
    }
    const t = setTimeout(() => setSustained(true), ms);
    return () => clearTimeout(t);
  }, [flag, ms]);
  return sustained;
}

function useTargetRect(spec: TargetSpec | undefined): Rect | null {
  const [rect, setRect] = useState<Rect | null>(null);
  useEffect(() => {
    if (!spec) {
      setRect(null);
      return;
    }
    let frame = 0;
    const tick = () => {
      const r = findTarget(spec)?.getBoundingClientRect();
      setRect((prev) => {
        if (!r) return prev === null ? prev : null;
        if (prev && prev.top === r.top && prev.left === r.left && prev.width === r.width && prev.height === r.height)
          return prev;
        return { top: r.top, left: r.left, width: r.width, height: r.height };
      });
    };
    tick();
    const t = setInterval(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(tick);
    }, 200);
    return () => {
      clearInterval(t);
      cancelAnimationFrame(frame);
    };
  }, [typeof spec === "string" ? spec : JSON.stringify(spec)]);
  return rect;
}

export function LangToggle({ lang, setLang, long }: { lang: Lang; setLang: (l: Lang) => void; long?: boolean }) {
  return (
    <div className="tut-lang" role="group" aria-label="Language">
      {(["en", "ms"] as const).map((l) => (
        <button key={l} type="button" onClick={() => setLang(l)} className={lang === l ? "on" : ""} aria-pressed={lang === l}>
          {long ? (l === "en" ? "English" : "Bahasa Melayu") : l === "en" ? "EN" : "BM"}
        </button>
      ))}
    </div>
  );
}

/** The step card, the highlight ring and the orange frame shown during a lesson. */
export function TutorialOverlay() {
  const { run, lang, setLang, exit, next, choose, showHint, memory, start, progress } = useTutorial();
  const [confirmExit, setConfirmExit] = useState(false);
  const [exportNote, setExportNote] = useState(false);
  const step = run && !run.finished ? run.lesson.steps[run.index] : undefined;
  const spec = step?.target ? (typeof step.target === "function" ? step.target(memory) : step.target) : undefined;
  const rect = useTargetRect(spec);
  const targetMissing = useSustained(!!spec && !rect, 1500);
  const [minimised, setMinimised] = useState(false);

  useEffect(() => setConfirmExit(false), [run?.index, run?.lesson.id]);
  // A new step, a mistake or the end of the lesson always opens the card.
  useEffect(() => setMinimised(false), [run?.index, run?.lesson.id, run?.attempts, run?.finished]);
  useEffect(() => {
    const onBlocked = () => setExportNote(true);
    window.addEventListener("lfms-tutorial-export-blocked", onBlocked);
    return () => window.removeEventListener("lfms-tutorial-export-blocked", onBlocked);
  }, []);
  useEffect(() => setExportNote(false), [run?.index, run?.lesson.id]);

  if (!run) return null;

  const t = (k: Exclude<keyof typeof UI, "module">) => tr(UI[k], lang);
  const total = run.lesson.steps.length;
  const showAnswer = !!step?.answer && run.attempts >= WRONG_ATTEMPTS_BEFORE_ANSWER;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  // The card sits bottom right, and moves to the next free corner when the
  // highlighted control would be under it.
  const CARD_H = 400;
  const spots = [
    { x: vw - CARD_W - 16, y: vh - CARD_H - 16, style: { right: 16, bottom: 16 } },
    { x: 16, y: vh - CARD_H - 16, style: { left: 16, bottom: 16 } },
    { x: vw - CARD_W - 16, y: 72, style: { right: 16, top: 72, bottom: "auto" } },
    { x: 16, y: 72, style: { left: 16, top: 72, bottom: "auto" } },
  ];
  const covers = (x: number, y: number) =>
    !!rect && rect.left < x + CARD_W + 12 && rect.left + rect.width > x - 12 && rect.top < y + CARD_H + 12 && rect.top + rect.height > y - 12;
  const spot = spots.find((s) => !covers(s.x, s.y)) ?? spots[0];
  const nextLesson = LESSONS.find((l) => l.id !== run.lesson.id && !progress.some((p) => p.lessonId === l.id));

  return createPortal(
    <div data-tutorial-ui="" className="tut-layer">
      {/* The frame: the whole screen is dummy data while it shows. */}
      <div className="tut-frame" />
      {rect && (
        <div
          className="tut-ring"
          style={{ top: rect.top - 4, left: rect.left - 4, width: rect.width + 8, height: rect.height + 8 }}
        />
      )}
      <div
        role="dialog"
        aria-label="Tutorial"
        data-testid="tutorial-card"
        data-step={step?.id ?? ""}
        className="tut-card"
        style={{ width: CARD_W, ...spot.style }}
      >
        <div className="tut-card-head">
          <GraduationCap size={16} />
          <span className="tut-badge">{t("modeBadge")}</span>
          <LangToggle lang={lang} setLang={setLang} />
          <button type="button" className="tut-icon" onClick={() => setMinimised((m) => !m)} title={minimised ? t("expand") : t("minimise")}>
            {minimised ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
          {!confirmExit && (
            <button type="button" className="tut-icon" onClick={() => setConfirmExit(true)} title={t("exit")} data-testid="tutorial-exit">
              <X size={14} />
            </button>
          )}
        </div>

        {confirmExit && (
          <div className="tut-confirm">
            <span>{t("confirmExit")}</span>
            <button type="button" className="btn danger small" onClick={exit} data-testid="tutorial-exit-confirm">
              {t("exit")}
            </button>
            <button type="button" className="btn small" onClick={() => setConfirmExit(false)}>
              ✕
            </button>
          </div>
        )}

        {minimised ? (
          <button type="button" className="tut-mini" onClick={() => setMinimised(false)}>
            {run.finished ? t("lessonComplete") : `${fill(t("stepOf"), { n: run.index + 1, total })} · ${step ? tr(step.title, lang) : ""}`}
          </button>
        ) : (
          <div className="tut-card-body">
            <div>
              <div className="tut-muted">{tr(run.lesson.title, lang)}</div>
              {!run.finished && (
                <>
                  <div className="tut-muted" data-testid="tutorial-step-count">
                    {fill(t("stepOf"), { n: run.index + 1, total })}
                  </div>
                  <div className="tut-progress">
                    <div style={{ width: `${(run.index / total) * 100}%` }} />
                  </div>
                </>
              )}
            </div>

            {run.restored && run.index === 0 && <p className="tut-note">{t("restored")}</p>}

            {run.finished ? (
              <div data-testid="tutorial-finished" className="tut-stack">
                <div className="tut-ok big">
                  <CheckCircle2 size={20} />
                  {t("lessonComplete")}
                </div>
                <p className="tut-text">{t("lessonCompleteBody")}</p>
                <div className="tut-actions">
                  <button type="button" className="btn small" onClick={exit} data-testid="tutorial-back-to-work">
                    {t("backToWork")}
                  </button>
                  {nextLesson && (
                    <button type="button" className="btn primary small" onClick={() => start(nextLesson.id)}>
                      {t("nextLesson")}: {tr(nextLesson.title, lang)}
                    </button>
                  )}
                </div>
              </div>
            ) : step ? (
              <div className="tut-stack">
                {run.justPassed && (
                  <div className="tut-ok">
                    <CheckCircle2 size={16} />
                    {t("done")}
                  </div>
                )}
                <div>
                  <h3 className="tut-title" data-testid="tutorial-step-title">
                    {tr(step.title, lang)}
                  </h3>
                  <p className="tut-text">{tr(step.body, lang)}</p>
                </div>

                {step.download && (
                  <a className="btn small tut-download" href={`/tutorial/${step.download.file}`} download={step.download.file}
                    data-testid="tutorial-download">
                    <Download size={14} />
                    {tr(step.download.label, lang)}
                  </a>
                )}

                {run.errors.length > 0 && (
                  <div className="tut-errors" data-testid="tutorial-errors">
                    <div className="tut-errors-head">
                      <XCircle size={14} />
                      {t("notQuite")}
                    </div>
                    <ul>
                      {run.errors.map((e, i) => (
                        <li key={i}>{tr(e, lang)}</li>
                      ))}
                    </ul>
                    <div className="tut-muted">
                      {fill(t("attempts"), { n: run.attempts })}
                      {step.answer && !showAnswer ? ` · ${t("answerAfter")}` : ""}
                    </div>
                  </div>
                )}

                {showAnswer && step.answer && (
                  <div className="tut-answer" data-testid="tutorial-answer">
                    <strong>{t("answer")}: </strong>
                    {tr(step.answer, lang)}
                  </div>
                )}

                {exportNote && <p className="tut-note">{t("exportBlocked")}</p>}

                {step.hint &&
                  (run.hintShown ? (
                    <div className="tut-hint">
                      <Lightbulb size={14} />
                      <span>{tr(step.hint, lang)}</span>
                    </div>
                  ) : (
                    <button type="button" className="tut-link" onClick={showHint}>
                      <Lightbulb size={14} />
                      {t("showHint")}
                    </button>
                  ))}

                {targetMissing && step.page && (
                  <div className="tut-there">
                    <span>{t("cantSeeTarget")}</span>
                    <button type="button" className="btn small" onClick={() => goToPage(step.page!)}>
                      {t("takeMeThere")}
                    </button>
                  </div>
                )}

                {step.check.kind === "choice" ? (
                  <div className="tut-choices" data-testid="tutorial-choices">
                    {step.check.options.map((option, i) => (
                      <button key={i} type="button" className="btn small" onClick={() => choose(i)} data-testid={`tutorial-choice-${i}`}>
                        {tr(option, lang)}
                      </button>
                    ))}
                  </div>
                ) : step.check.kind === "next" ? (
                  <div className="tut-actions">
                    <button type="button" className="btn primary small" onClick={next} data-testid="tutorial-next">
                      {t("next")}
                    </button>
                  </div>
                ) : (
                  <p className="tut-muted tut-italic">{t("waiting")}</p>
                )}
              </div>
            ) : null}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
