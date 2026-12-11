/** Every sentence a learner reads exists in both languages. */
export type Lang = "en" | "ms";
export type Text = { en: string; ms: string };

/** A request the sandbox received, handed to the step that is waiting for it. */
export interface SandboxRequest {
  method: string;
  /** Path without the query string, e.g. "/api/accounts". */
  path: string;
  query: URLSearchParams;
  /** JSON bodies parsed; FormData uploads become `{ form: true, fields, files }`. */
  body: Record<string, unknown> | null;
}

/** Memory a lesson keeps between its own steps (e.g. the id of a record the learner created). */
export type LessonMemory = Record<string, unknown>;

export type StepCheck =
  /** Reading only: the learner presses Next. */
  | { kind: "next" }
  /** Passes once LFMS shows this page (the sidebar page id, e.g. "profit-loss"). */
  | { kind: "page"; page: string }
  /** Passes once the predicate holds; polled while the step is open. */
  | { kind: "dom"; test: (memory: LessonMemory) => boolean }
  /**
   * A question on the card, answered by reading the screen. A wrong pick
   * counts as an attempt, like a wrong save, and shows `why` if given.
   */
  | { kind: "choice"; options: Text[]; correct: number; why?: Text }
  /**
   * Passes when the screen sends a matching request to the (fake) server.
   * `validate` returns the mistakes it found; an empty list passes. A failed
   * check is answered with an error, so the screen behaves exactly as it does
   * when the real server refuses a save, and counts as one wrong attempt.
   */
  | {
      kind: "request";
      method: string;
      path: RegExp;
      /** Judge only the matching requests for which this is true (default: all). */
      when?: (req: SandboxRequest, memory: LessonMemory) => boolean;
      validate?: (req: SandboxRequest, memory: LessonMemory) => Text[];
      /** Runs after the fake server answered, to remember ids for later steps. */
      onPass?: (req: SandboxRequest, response: unknown, memory: LessonMemory) => void;
    };

/**
 * The control a step points at: a CSS selector, or the smallest element
 * matching `selector` whose text includes `text` (for buttons and tabs that
 * carry no stable id). With `then`, the first element inside that match
 * matching `then`, e.g. one button on a named table row. A list holds
 * alternatives, first one on screen wins.
 */
export type TargetObject = { selector: string; text: string; then?: string };
export type TargetSpec = string | TargetObject | (string | TargetObject)[];

export interface LessonStep {
  id: string;
  title: Text;
  body: Text;
  check: StepCheck;
  /** The control to highlight. */
  target?: TargetSpec | ((memory: LessonMemory) => TargetSpec);
  /** The page the step happens on, so the card can offer "Take me there". */
  page?: string;
  hint?: Text;
  /** Shown after three wrong attempts. */
  answer?: Text;
  /** A practice file the card offers to download (a name under client/public/tutorial/). */
  download?: { file: string; label: Text };
  /** Runs once when the step opens, e.g. to note how the screen looked before. */
  onEnter?: (memory: LessonMemory) => void;
}

/** Picker sections, in the order they are listed. */
export type LessonModule = "basics" | "finance" | "workspace" | "accounting" | "control";

export interface Lesson {
  id: string;
  module: LessonModule;
  title: Text;
  summary: Text;
  minutes: number;
  /** LFMS page the lesson opens on. */
  startPage: string;
  steps: LessonStep[];
}
