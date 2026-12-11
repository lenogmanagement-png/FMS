/**
 * LFMS has no router: the open page is a piece of state inside App. App
 * reports it here and hands over its `go` function, so the tutorial can check
 * which page the learner is on and offer "Take me there" without importing
 * App (and without App importing the lessons).
 */
let currentPage = "dashboard";
let navigator: ((page: string) => void) | null = null;

export function reportPage(page: string): void {
  currentPage = page;
}

export function currentTutorialPage(): string {
  return currentPage;
}

export function registerNavigator(go: ((page: string) => void) | null): void {
  navigator = go;
}

export function goToPage(page: string): void {
  navigator?.(page);
}

/**
 * The page App should open on when it next mounts. A lesson start remounts
 * App, so this is how the lesson's first page is chosen.
 */
let requested: string | null = null;

export function requestStartPage(page: string | null): void {
  requested = page;
}

export function takeStartPage(): string | null {
  const page = requested;
  requested = null;
  return page;
}
