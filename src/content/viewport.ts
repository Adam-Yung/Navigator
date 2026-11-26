// innerWidth/innerHeight bound the result because in quirks mode (no doctype, e.g. news.ycombinator.com)
// documentElement.clientHeight is the height of the whole document, not the viewport. clientWidth still wins
// in standards mode because it excludes the scrollbar.
export function viewportSize(): { vw: number; vh: number } {
  const de = document.documentElement;
  const vw = Math.min(de.clientWidth || window.innerWidth, window.innerWidth);
  const vh = Math.min(de.clientHeight || window.innerHeight, window.innerHeight);
  return { vw, vh };
}
