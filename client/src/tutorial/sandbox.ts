/**
 * The tutorial's fake server.
 *
 * While a lesson runs, every request LFMS makes to `/api/...` is answered
 * here, in the browser, from dummy data held in memory. Nothing reaches the
 * real API except the read-only config call, sign out and the learner's own
 * tutorial progress (PASSTHROUGH). Writes change the in-memory copy only, so
 * the real screens behave as if the save worked, and the whole copy is thrown
 * away when the lesson ends.
 *
 * Three layers keep real records safe, and each one alone is enough:
 *   1. `fetch`, `XMLHttpRequest`, `sendBeacon` and `window.open` are replaced,
 *      so requests are answered locally instead of being sent.
 *   2. The `lfms_tutorial` cookie is set for the whole lesson. Cookies ride on
 *      every request the browser makes, however a screen makes it.
 *   3. The server refuses any write that carries that cookie
 *      (server/tutorial.ts).
 */
import type { SandboxRequest } from "./types";
import { Routes, type Json, type SandboxContext, type SandboxResponse } from "./sandbox-kit";

// The dummy data is most of the tutorial's size, so it loads only when a
// lesson is about to start, not with LFMS itself.
type Fixtures = typeof import("./fixtures");
let fixtures: Fixtures | null = null;
let loading: Promise<Fixtures> | null = null;
export function loadFixtures(): Promise<Fixtures> {
  loading ??= import("./fixtures").then((m) => (fixtures = m)).catch((e) => {
    loading = null;
    throw e;
  });
  return loading;
}

export const TUTORIAL_COOKIE = "lfms_tutorial";

/** Calls that still go to the real server. None of them can change a financial record. */
const PASSTHROUGH: { method: string; path: RegExp }[] = [
  { method: "GET", path: /^\/api\/config$/ },
  { method: "POST", path: /^\/api\/auth\/logout$/ },
  { method: "GET", path: /^\/api\/tutorial\// },
  { method: "POST", path: /^\/api\/tutorial\// },
];

export type { SandboxResponse };

export interface SandboxHooks {
  /** Return a refusal to make the fake server answer with that error instead. */
  before?: (req: SandboxRequest) => SandboxResponse | null;
  after?: (req: SandboxRequest, res: SandboxResponse) => void;
}

/** What the sandbox saw. Read by the automated lesson test through `window`. */
export interface SandboxLog {
  handled: string[];
  unknown: string[];
  blocked: string[];
}

class FakeServer {
  routes = new Routes();
  ctx: SandboxContext;
  constructor(user: Json) {
    this.ctx = { user, userName: String(user.name ?? "You") };
    if (!fixtures) throw new Error("Tutorial dummy data is not loaded yet");
    fixtures.registerFixtures(this.routes, this.ctx);
  }
  handle(req: SandboxRequest): SandboxResponse | null {
    return this.routes.handle(req);
  }
}

// ─── Installing over the browser's own network calls ────────────────────────

let server: FakeServer | null = null;
let hooks: SandboxHooks = {};
let originalFetch: typeof window.fetch | null = null;
let originalXhrOpen: typeof XMLHttpRequest.prototype.open | null = null;
let originalXhrSend: typeof XMLHttpRequest.prototype.send | null = null;
let originalBeacon: typeof navigator.sendBeacon | null = null;
let originalOpen: typeof window.open | null = null;
export const sandboxLog: SandboxLog = { handled: [], unknown: [], blocked: [] };

export function isSandboxInstalled(): boolean {
  return server !== null;
}

function isApi(url: URL): boolean {
  return url.origin === window.location.origin && url.pathname.startsWith("/api/");
}

/**
 * Upload forms: keep the plain fields and the names and sizes of the files,
 * never their content (the dummy server does not keep files). A practice
 * file's name is enough for a lesson to check the learner picked it.
 */
function formBody(form: FormData): Json {
  const fields: Record<string, string> = {};
  const files: { field: string; name: string; size: number }[] = [];
  form.forEach((value, key) => {
    if (typeof value === "string") fields[key] = value;
    else files.push({ field: key, name: value.name, size: value.size });
  });
  return { form: true, fields, files };
}

function parseBody(raw: unknown): Json | null {
  if (raw == null) return null;
  if (typeof FormData !== "undefined" && raw instanceof FormData) return formBody(raw);
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? (parsed as Json) : { value: parsed };
    } catch {
      return { raw };
    }
  }
  return { nonJsonBody: true };
}

function jsonResponse(res: SandboxResponse): Response {
  if (res.status === 204) return new Response(null, { status: 204 });
  return new Response(JSON.stringify(res.body), {
    status: res.status,
    headers: { "Content-Type": "application/json" },
  });
}

async function answer(method: string, url: URL, rawBody: unknown): Promise<Response> {
  const req: SandboxRequest = {
    method,
    path: url.pathname.replace(/\/+$/, ""),
    query: url.searchParams,
    body: parseBody(rawBody),
  };
  const label = `${method} ${req.path}`;
  // A short pause so loading states show, as they do against the real API.
  await new Promise((r) => setTimeout(r, 120));
  const refusal = hooks.before?.(req) ?? null;
  if (refusal) {
    sandboxLog.blocked.push(label);
    return jsonResponse(refusal);
  }
  const handled = server?.handle(req) ?? null;
  const res: SandboxResponse =
    handled ??
    (method === "GET"
      ? { status: 404, body: { error: "This screen does not have tutorial data yet." } }
      : { status: 403, body: { error: "Tutorial mode: this action is not part of the lesson, so nothing happened." } });
  (handled ? sandboxLog.handled : sandboxLog.unknown).push(label);
  hooks.after?.(req, res);
  return jsonResponse(res);
}

export function installSandbox(user: Json, nextHooks: SandboxHooks): void {
  server = new FakeServer(user);
  hooks = nextHooks;
  sandboxLog.handled = [];
  sandboxLog.unknown = [];
  sandboxLog.blocked = [];
  (window as unknown as { __lfmsTutorialSandbox?: SandboxLog }).__lfmsTutorialSandbox = sandboxLog;
  if (originalFetch) return;

  originalFetch = window.fetch;
  const passthroughFetch = originalFetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const request = input instanceof Request ? input : null;
    const url = new URL(request ? request.url : String(input), window.location.href);
    if (!server || !isApi(url)) return passthroughFetch(input, init);
    const method = (init?.method ?? request?.method ?? "GET").toUpperCase();
    const path = url.pathname.replace(/\/+$/, "");
    if (PASSTHROUGH.some((p) => p.method === method && p.path.test(path))) {
      return passthroughFetch(input, init);
    }
    if (init?.signal?.aborted) throw new DOMException("The operation was aborted.", "AbortError");
    const body = init?.body ?? (request && method !== "GET" ? await request.clone().text() : null);
    return answer(method, url, body);
  };

  // Nothing in LFMS uses XHR or beacons for /api today. If a screen ever
  // does, the request fails here instead of reaching the real server.
  originalXhrOpen = XMLHttpRequest.prototype.open;
  originalXhrSend = XMLHttpRequest.prototype.send;
  const open = originalXhrOpen;
  const send = originalXhrSend;
  XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
    (this as unknown as { __tutorialUrl?: URL }).__tutorialUrl = new URL(String(url), window.location.href);
    return (open as (...a: unknown[]) => void).call(this, method, url, ...rest);
  } as typeof XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
    const url = (this as unknown as { __tutorialUrl?: URL }).__tutorialUrl;
    if (server && url && isApi(url)) {
      sandboxLog.blocked.push(`XHR ${url.pathname}`);
      setTimeout(() => this.dispatchEvent(new ProgressEvent("error")), 0);
      return;
    }
    return send.call(this, body);
  };
  if (navigator.sendBeacon) {
    originalBeacon = navigator.sendBeacon.bind(navigator);
    const beacon = originalBeacon;
    navigator.sendBeacon = (url: string | URL, data?: BodyInit | null) => {
      if (server && isApi(new URL(String(url), window.location.href))) {
        sandboxLog.blocked.push(`beacon ${String(url)}`);
        return false;
      }
      return beacon(url, data);
    };
  }
  // Exports and PDFs open /api/... in a new tab, which would read real data.
  // During a lesson they are refused; the lesson says why.
  originalOpen = window.open.bind(window);
  const openWindow = originalOpen;
  window.open = ((url?: string | URL, target?: string, features?: string) => {
    if (server && url && isApi(new URL(String(url), window.location.href))) {
      sandboxLog.blocked.push(`open ${new URL(String(url), window.location.href).pathname}`);
      window.dispatchEvent(new CustomEvent("lfms-tutorial-export-blocked"));
      return null;
    }
    return openWindow(url, target, features);
  }) as typeof window.open;
}

export function uninstallSandbox(): void {
  server = null;
  hooks = {};
  if (originalFetch) window.fetch = originalFetch;
  if (originalXhrOpen) XMLHttpRequest.prototype.open = originalXhrOpen;
  if (originalXhrSend) XMLHttpRequest.prototype.send = originalXhrSend;
  if (originalBeacon) navigator.sendBeacon = originalBeacon;
  if (originalOpen) window.open = originalOpen;
  originalFetch = null;
  originalXhrOpen = null;
  originalXhrSend = null;
  originalBeacon = null;
  originalOpen = null;
}

// ─── The cookie the server checks ───────────────────────────────────────────

export function setTutorialCookie(): void {
  document.cookie = `${TUTORIAL_COOKIE}=1; path=/; SameSite=Lax`;
}

export function clearTutorialCookie(): void {
  document.cookie = `${TUTORIAL_COOKIE}=; path=/; SameSite=Lax; max-age=0`;
}
