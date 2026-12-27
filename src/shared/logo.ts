// The keycap logo for the extension's own UI inside pages (same drawing as docs/logo/navigator-icon-small.svg). Inlined, so
// nothing has to be exposed to sites through web_accessible_resources.
export function logoSvg(size: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="${size}" height="${size}" aria-hidden="true" style="flex:none;vertical-align:middle"><rect y="2" width="16" height="14" rx="4" fill="#C98F00"/><rect width="16" height="14" rx="4" fill="#FFD43B"/><path fill="#0F0F1E" d="M3 11V3H6L10 7.5V3H13V11H10L6 6.5V11Z"/></svg>`;
}
