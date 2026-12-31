/** The [[link someone is typing at the caret, or null. */
export function openLink(text: string, caret: number): { from: number; query: string } | null {
  const match = /\[\[([^[\]\n|]{0,80})$/.exec(text.slice(0, caret));
  return match ? { from: match.index, query: match[1] } : null;
}

const COPIED = ['font', 'letterSpacing', 'lineHeight', 'padding', 'tabSize', 'textIndent', 'width', 'boxSizing'] as const;

/** Where a character of a text box is on screen, measured in a hidden copy of the box. Relative to the box itself. */
export function caretSpot(area: HTMLTextAreaElement, index: number): { left: number; top: number; line: number } {
  const copy = document.createElement('div');
  const style = getComputedStyle(area);
  for (const name of COPIED) copy.style[name] = style[name];
  Object.assign(copy.style, { position: 'absolute', visibility: 'hidden', whiteSpace: 'pre-wrap', overflowWrap: 'break-word', width: `${area.clientWidth}px` });
  copy.textContent = area.value.slice(0, index);
  const mark = document.createElement('span');
  mark.textContent = '\u200b';
  copy.append(mark);
  document.body.append(copy);
  const spot = { left: mark.offsetLeft, top: mark.offsetTop - area.scrollTop, line: mark.offsetHeight };
  copy.remove();
  return spot;
}
