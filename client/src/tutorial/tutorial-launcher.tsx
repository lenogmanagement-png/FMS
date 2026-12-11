import { useEffect, useState } from "react";
import { CheckCircle2, Clock, GraduationCap, X } from "lucide-react";
import { MODULE_ORDER, UI, tr } from "./i18n";
import { LangToggle } from "./tutorial-overlay";
import { useTutorial } from "./tutorial-provider";

/** Every lesson grouped by section, with time needed and when it was finished. */
export function TutorialPicker() {
  const { pickerOpen, setPickerOpen, lessons, progress, start, lang, setLang, run } = useTutorial();
  useEffect(() => {
    if (!pickerOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPickerOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pickerOpen, setPickerOpen]);
  if (!pickerOpen) return null;
  const done = new Map(progress.map((p) => [p.lessonId, p.completedAt]));
  const fmt = (iso: string) =>
    new Date(iso).toLocaleDateString(lang === "ms" ? "ms-MY" : "en-GB", { day: "numeric", month: "short", year: "numeric" });

  return (
    <div className="tut-backdrop" data-tutorial-ui="" onMouseDown={(e) => e.target === e.currentTarget && setPickerOpen(false)}>
      <div className="tut-picker" role="dialog" aria-modal="true" aria-label={tr(UI.pickerTitle, lang)} data-testid="tutorial-picker">
        <div className="tut-picker-head">
          <div>
            <h2>
              <GraduationCap size={20} />
              {tr(UI.pickerTitle, lang)}
            </h2>
            <p>{tr(UI.pickerIntro, lang)}</p>
          </div>
          <LangToggle lang={lang} setLang={setLang} long />
          <button type="button" className="tut-icon" onClick={() => setPickerOpen(false)} title={tr(UI.close, lang)} aria-label={tr(UI.close, lang)}>
            <X size={16} />
          </button>
        </div>
        {MODULE_ORDER.map((mod) => {
          const built = lessons.filter((l) => l.module === mod);
          if (built.length === 0) return null;
          return (
            <section key={mod} className="tut-section">
              <h3>{tr(UI.module[mod], lang)}</h3>
              {built.map((l) => {
                const completedAt = done.get(l.id);
                const running = run?.lesson.id === l.id;
                return (
                  <div key={l.id} className="tut-lesson" data-testid={`lesson-${l.id}`}>
                    <div className="tut-lesson-text">
                      <strong>
                        {tr(l.title, lang)}
                        {completedAt && (
                          <span className="tut-done">
                            <CheckCircle2 size={12} />
                            {tr(UI.completed, lang)} {fmt(completedAt)}
                          </span>
                        )}
                      </strong>
                      <small>{tr(l.summary, lang)}</small>
                    </div>
                    <span className="tut-minutes">
                      <Clock size={12} />
                      {l.minutes} {tr(UI.minutes, lang)}
                    </span>
                    <button
                      type="button"
                      className={"btn small" + (completedAt ? "" : " primary")}
                      onClick={() => start(l.id)}
                      data-testid={`start-${l.id}`}
                    >
                      {completedAt || running ? tr(UI.restart, lang) : tr(UI.start, lang)}
                    </button>
                  </div>
                );
              })}
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** The header button, top left beside the breadcrumb, on every page and for every role. */
export function TutorialButton() {
  const { setPickerOpen, active, lang } = useTutorial();
  return (
    <button
      type="button"
      onClick={() => setPickerOpen(true)}
      data-tour="header-tutorial"
      title={tr(UI.openTutorial, lang)}
      className={"tut-header-btn" + (active ? " on" : "")}
    >
      <GraduationCap size={15} />
      <span>{tr(UI.tutorial, lang)}</span>
    </button>
  );
}

const WELCOME_KEY = "lfms.tutorial.welcomeDismissed";

/**
 * Browser tests (navigator.webdriver) do not get the welcome card: it sits
 * over the bottom right of the page and would block their clicks. The
 * tutorial's own test turns it back on with this key.
 */
const AUTOMATION_WELCOME_KEY = "lfms.tutorial.welcomeInAutomation";
function hiddenForAutomation(): boolean {
  try {
    return navigator.webdriver === true && localStorage.getItem(AUTOMATION_WELCOME_KEY) !== "1";
  } catch {
    return navigator.webdriver === true;
  }
}

/**
 * Offered once to someone who has never finished a lesson: a button alone is
 * easy to miss on a first visit. Dismissing it is remembered per person in
 * this browser; finishing any lesson hides it everywhere.
 */
export function TutorialWelcome() {
  const { progress, start, lang, setLang, realUser } = useTutorial();
  const key = `${WELCOME_KEY}.${realUser?.id ?? "anon"}`;
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(key) === "1";
    } catch {
      return true;
    }
  });
  if (!realUser || dismissed || progress.length > 0 || hiddenForAutomation()) return null;
  const dismiss = () => {
    try {
      localStorage.setItem(key, "1");
    } catch {
      // ignore
    }
    setDismissed(true);
  };
  return (
    <div className="tut-welcome" data-testid="tutorial-welcome" data-tutorial-ui="">
      <div className="tut-welcome-head">
        <GraduationCap size={20} />
        <div>
          <strong>{tr(UI.welcomeTitle, lang)}</strong>
          <p>{tr(UI.welcomeBody, lang)}</p>
        </div>
        <button type="button" className="tut-icon" onClick={dismiss} aria-label={tr(UI.welcomeLater, lang)}>
          <X size={14} />
        </button>
      </div>
      <div className="tut-actions">
        <LangToggle lang={lang} setLang={setLang} />
        <span className="tut-grow" />
        <button type="button" className="btn small" onClick={dismiss}>
          {tr(UI.welcomeLater, lang)}
        </button>
        <button
          type="button"
          className="btn primary small"
          data-testid="tutorial-welcome-start"
          onClick={() => {
            dismiss();
            start("basics");
          }}
        >
          {tr(UI.welcomeStart, lang)}
        </button>
      </div>
    </div>
  );
}
