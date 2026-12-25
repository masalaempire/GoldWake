export const safe = (s: string) => s.replace(/[<>&"']/g, ch => '&#' + ch.charCodeAt(0) + ';')

// Keep the label independent of the editable name. Put it first so it
// stays visible even when a long name has to be shortened on screen.
export function playerHtml({ name, guest }: { name: string; guest?: boolean }) {
  return (guest ? '<i class="nameBadge">Guest</i> ' : '') + safe(name)
}
