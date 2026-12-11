import {
  Fragment,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LESSONS, findLesson } from "./lessons";
import { setTutorialActive } from "./mode";
import {
  clearTutorialCookie,
  installSandbox,
  loadFixtures,
  setTutorialCookie,
  uninstallSandbox,
  type SandboxResponse,
} from "./sandbox";
import { readLang, storeLang, tr } from "./i18n";
import { fetchTutorialProgress, markLessonComplete, type LessonProgress } from "./progress-api";
import { currentTutorialPage, requestStartPage } from "./bridge";
import type { Lang, Lesson, LessonMemory, SandboxRequest, Text } from "./types";
import { TutorialOverlay } from "./tutorial-overlay";
import { TutorialPicker, TutorialWelcome } from "./tutorial-launcher";

const RUN_KEY = "lfms.tutorial.run";
export const WRONG_ATTEMPTS_BEFORE_ANSWER = 3;

// A tab that is not running a lesson must never carry the tutorial cookie,
// or the server would refuse its real saves. It can be left behind when a
// lesson tab is closed abruptly, so clear it whenever the app starts without
// a lesson to resume.
try {
  if (!sessionStorage.getItem(RUN_KEY)) clearTutorialCookie();
} catch {
  clearTutorialCookie();
}

export interface TutorialUser {
  id: number;
  name: string;
  email: string;
  role: string;
}

export interface RunState {
  lesson: Lesson;
  index: number;
  attempts: number;
  errors: Text[];
  hintShown: boolean;
  /** Briefly true after a step passes, so the card can say "Correct". */
  justPassed: boolean;
  finished: boolean;
  restored: boolean;
}

interface TutorialContextValue {
  active: boolean;
  run: RunState | null;
  lang: Lang;
  setLang: (lang: Lang) => void;
  lessons: Lesson[];
  progress: LessonProgress[];
  pickerOpen: boolean;
  setPickerOpen: (open: boolean) => void;
  start: (lessonId: string) => void;
  exit: () => void;
  next: () => void;
  /** Answers a "choice" step with the option at `index`. */
  choose: (index: number) => void;
  showHint: () => void;
  memory: LessonMemory;
  realUser: TutorialUser | null;
}

const TutorialContext = createContext<TutorialContextValue | null>(null);

export function useTutorial(): TutorialContextValue {
  const ctx = useContext(TutorialContext);
  if (!ctx) throw new Error("useTutorial must be used within TutorialProvider");
  return ctx;
}

/**
 * The account as the tutorial presents it: the learner's own name, with the
 * Director role, so every button a lesson needs is on screen whatever the
 * real role is (a read only Auditor can still learn to import). Safe because
 * nothing reaches the real API while a lesson runs, and the server still
 * applies the real account to everything. Never "admin", so System
 * Administration stays out of the lessons.
 */
export function tutorialUserFor(user: TutorialUser): TutorialUser & { is_demo: boolean } {
  return { id: user.id, name: user.name, email: user.email, role: "director", is_demo: false };
}

export function TutorialProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  // Same query as App's own: shares its cache, so this costs no request.
  const me = useQuery<{ user: TutorialUser }>({
    queryKey: ["me"],
    queryFn: async () => {
      const r = await fetch("/api/me");
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "Request failed");
      return d;
    },
  });
  const [run, setRun] = useState<RunState | null>(null);
  const active = run !== null;
  // The real account, remembered from before the lesson: during one, /api/me
  // is answered by the sandbox with the tutorial account.
  const [realUser, setRealUser] = useState<TutorialUser | null>(null);
  const meUser = me.data?.user ?? null;
  useEffect(() => {
    if (active) return;
    if (meUser) {
      setRealUser((prev) =>
        prev && prev.id === meUser.id && prev.role === meUser.role && prev.name === meUser.name ? prev : meUser,
      );
    } else if (me.isError && !me.isFetching) {
      // Signed out.
      setRealUser(null);
    }
  }, [meUser, active, me.isError, me.isFetching]);
  // What /api/me answered for the real account, put back when a lesson ends
  // so the app does not flash its sign in page while it refetches.
  const realMeRef = useRef<unknown>(null);
  if (!active && me.data) realMeRef.current = me.data;

  const [lang, setLangState] = useState<Lang>(readLang);
  const [progress, setProgress] = useState<LessonProgress[]>([]);
  const [progressLoaded, setProgressLoaded] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  useEffect(() => {
    if (pickerOpen) loadFixtures().catch(() => undefined);
  }, [pickerOpen]);
  // Bumped on every start and exit. The app below is keyed on it, so every
  // screen remounts and fetches again: from the fake server when a lesson
  // starts, from the real one when it ends. Nothing from one side can linger
  // on screen in the other.
  const [epoch, setEpoch] = useState(0);
  const memoryRef = useRef<LessonMemory>({});
  const runRef = useRef<RunState | null>(null);
  runRef.current = run;
  const realUserRef = useRef<TutorialUser | null>(null);
  realUserRef.current = realUser;
  // The request a step's check accepted, waiting for the fake server's answer.
  const pendingPass = useRef<SandboxRequest | null>(null);

  const setLang = useCallback((next: Lang) => {
    storeLang(next);
    setLangState(next);
  }, []);

  const refreshProgress = useCallback(async () => {
    try {
      setProgress(await fetchTutorialProgress());
    } catch {
      // Progress is a nicety; the tutorial works without it.
    } finally {
      setProgressLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (realUser) void refreshProgress();
    else {
      setProgress([]);
      setProgressLoaded(false);
    }
  }, [realUser?.id, refreshProgress]);

  const advance = useCallback(() => {
    const current = runRef.current;
    if (!current || current.finished) return;
    const last = current.index >= current.lesson.steps.length - 1;
    if (last) {
      setRun({ ...current, finished: true, errors: [], justPassed: false });
      void markLessonComplete(current.lesson.id)
        .then(() => refreshProgress())
        .catch(() => {});
      return;
    }
    setRun({
      ...current,
      index: current.index + 1,
      attempts: 0,
      errors: [],
      hintShown: false,
      justPassed: true,
      restored: false,
    });
  }, [refreshProgress]);

  // Clear the "Correct" flash shortly after a step passes.
  useEffect(() => {
    if (!run?.justPassed) return;
    const t = setTimeout(() => setRun((r) => (r ? { ...r, justPassed: false } : r)), 1400);
    return () => clearTimeout(t);
  }, [run?.justPassed, run?.index]);

  const sandboxBefore = useCallback((req: SandboxRequest): SandboxResponse | null => {
    const current = runRef.current;
    if (!current || current.finished) return null;
    const check = current.lesson.steps[current.index].check;
    if (check.kind !== "request") return null;
    if (check.method !== req.method || !check.path.test(req.path)) return null;
    if (check.when && !check.when(req, memoryRef.current)) return null;
    const errors = check.validate?.(req, memoryRef.current) ?? [];
    if (errors.length > 0) {
      setRun({ ...current, attempts: current.attempts + 1, errors, justPassed: false });
      return {
        status: 422,
        body: { error: `Tutorial check: ${errors.map((e) => tr(e, readLang())).join(" ")}` },
      };
    }
    pendingPass.current = req;
    return null;
  }, []);

  const sandboxAfter = useCallback(
    (req: SandboxRequest, res: SandboxResponse) => {
      if (pendingPass.current !== req) return;
      pendingPass.current = null;
      const current = runRef.current;
      if (!current || res.status >= 400) return;
      const check = current.lesson.steps[current.index].check;
      if (check.kind === "request") check.onPass?.(req, res.body, memoryRef.current);
      advance();
    },
    [advance],
  );

  const stopSandbox = useCallback(() => {
    uninstallSandbox();
    setTutorialActive(false);
    clearTutorialCookie();
    try {
      sessionStorage.removeItem(RUN_KEY);
    } catch {
      // ignore
    }
  }, []);

  const begin = useCallback(
    (lessonId: string, restored: boolean) => {
      const lesson = findLesson(lessonId);
      const user = realUserRef.current;
      if (!lesson || !user) return;
      // Fresh dummy data for every lesson: install replaces the fake server.
      installSandbox(tutorialUserFor(user) as unknown as Record<string, unknown>, {
        before: sandboxBefore,
        after: sandboxAfter,
      });
      setTutorialActive(true);
      setTutorialCookie();
      try {
        sessionStorage.setItem(RUN_KEY, JSON.stringify({ lessonId }));
      } catch {
        // ignore
      }
      memoryRef.current = {};
      pendingPass.current = null;
      // Drop every cached real response so no real record shows in the lesson,
      // keeping only who is signed in (as the tutorial presents them).
      qc.clear();
      qc.setQueryData(["me"], { ...(realMeRef.current as object), user: tutorialUserFor(user), demo: false });
      setEpoch((e) => e + 1);
      setRun({
        lesson,
        index: 0,
        attempts: 0,
        errors: [],
        hintShown: false,
        justPassed: false,
        finished: false,
        restored,
      });
      setPickerOpen(false);
      // App remounts on the new epoch and opens on the lesson's first page.
      requestStartPage(lesson.startPage);
    },
    [sandboxBefore, sandboxAfter, qc],
  );
  // The dummy data loads on first use (usually already fetched when the picker opened).
  const start = useCallback(
    (lessonId: string, restored = false) => {
      loadFixtures().then(
        () => begin(lessonId, restored),
        (e) => console.error("The tutorial's dummy data could not load.", e),
      );
    },
    [begin],
  );

  const exit = useCallback(() => {
    if (!runRef.current) return;
    stopSandbox();
    setRun(null);
    // And drop every dummy response, so none is mistaken for real data.
    qc.clear();
    if (realMeRef.current) qc.setQueryData(["me"], realMeRef.current);
    setEpoch((e) => e + 1);
  }, [stopSandbox, qc]);

  // Resume after a reload: the dummy data lived in memory, so the lesson
  // starts again from step 1.
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current || !realUser) return;
    resumed.current = true;
    try {
      const saved = sessionStorage.getItem(RUN_KEY);
      if (saved) {
        const { lessonId } = JSON.parse(saved) as { lessonId: string };
        start(lessonId, true);
      }
    } catch {
      // ignore
    }
  }, [realUser, start]);

  // Signed out during a lesson (App clears every query on sign out, so /api/me
  // is asked again and the sandbox would answer it): stop the lesson.
  useEffect(() => {
    const onSignOut = () => {
      if (!runRef.current) return;
      stopSandbox();
      setRun(null);
      setRealUser(null);
      realMeRef.current = null;
      qc.clear();
      setEpoch((e) => e + 1);
    };
    window.addEventListener("lfms-signed-out", onSignOut);
    return () => window.removeEventListener("lfms-signed-out", onSignOut);
  }, [stopSandbox, qc]);

  // Keep the cookie present for as long as the lesson runs (another tab
  // starting up clears it), and take it away when this tab goes.
  useEffect(() => {
    if (!active) return;
    const keep = setInterval(setTutorialCookie, 2000);
    const onHide = () => clearTutorialCookie();
    const onShow = () => setTutorialCookie();
    window.addEventListener("pagehide", onHide);
    window.addEventListener("pageshow", onShow);
    return () => {
      clearInterval(keep);
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("pageshow", onShow);
    };
  }, [active]);

  // A step's own set up, once, as it opens.
  useEffect(() => {
    if (!run || run.finished) return;
    run.lesson.steps[run.index].onEnter?.(memoryRef.current);
  }, [run?.index, run?.finished, run?.lesson.id]);

  // Page and on-screen checks are polled while their step is open.
  useEffect(() => {
    if (!run || run.finished) return;
    const check = run.lesson.steps[run.index].check;
    if (check.kind !== "page" && check.kind !== "dom") return;
    const evaluate = () => {
      const ok = check.kind === "page" ? currentTutorialPage() === check.page : check.test(memoryRef.current);
      if (ok) advance();
    };
    const t = setInterval(evaluate, 300);
    return () => clearInterval(t);
  }, [run?.index, run?.finished, run?.lesson.id, advance]);

  const next = useCallback(() => {
    const current = runRef.current;
    if (!current) return;
    if (current.lesson.steps[current.index].check.kind === "next") advance();
  }, [advance]);

  const choose = useCallback(
    (index: number) => {
      const current = runRef.current;
      if (!current || current.finished) return;
      const check = current.lesson.steps[current.index].check;
      if (check.kind !== "choice") return;
      if (index === check.correct) {
        advance();
        return;
      }
      setRun({
        ...current,
        attempts: current.attempts + 1,
        errors: [
          check.why ?? {
            en: "That is not the right answer. Look at the screen again.",
            ms: "Itu bukan jawapan yang betul. Lihat skrin sekali lagi.",
          },
        ],
        justPassed: false,
      });
    },
    [advance],
  );

  const showHint = useCallback(() => setRun((r) => (r ? { ...r, hintShown: true } : r)), []);

  const value = useMemo<TutorialContextValue>(
    () => ({
      active,
      run,
      lang,
      setLang,
      lessons: LESSONS,
      progress,
      pickerOpen,
      setPickerOpen,
      start: (id: string) => start(id),
      exit,
      next,
      choose,
      showHint,
      memory: memoryRef.current,
      realUser,
    }),
    [active, run, lang, setLang, progress, pickerOpen, start, exit, next, choose, showHint, realUser],
  );

  return (
    <TutorialContext.Provider value={value}>
      <Fragment key={epoch}>{children}</Fragment>
      {realUser && <TutorialPicker />}
      {realUser && <TutorialOverlay />}
      {realUser && progressLoaded && !active && <TutorialWelcome />}
    </TutorialContext.Provider>
  );
}
