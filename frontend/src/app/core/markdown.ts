import DOMPurify from 'dompurify';
import { Marked, Tokens } from 'marked';

interface WikiToken extends Tokens.Generic { title: string; label: string; }

let knownTitles = new Set<string>();

const marked = new Marked({
  gfm: true,
  extensions: [
    {
      name: 'wikiLink',
      level: 'inline',
      start: (src) => src.indexOf('[['),
      tokenizer(src) {
        const match = /^\[\[([^[\]\n|]+)(?:\|([^[\]\n]*))?\]\]/.exec(src);
        if (!match || !match[1].trim()) return undefined;
        const title = match[1].trim();
        return { type: 'wikiLink', raw: match[0], title, label: match[2]?.trim() || title } as WikiToken;
      },
      renderer(token) {
        const { title, label } = token as WikiToken;
        const missing = knownTitles.has(title.toLowerCase()) ? '' : ' wiki-missing';
        return `<a href="#" class="wiki-link${missing}" data-title="${escapeHtml(title)}">${escapeHtml(label)}</a>`;
      },
    },
  ],
});

const purifier = DOMPurify(window);
purifier.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A' && /^https?:/i.test(node.getAttribute('href') ?? '')) {
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noopener noreferrer');
  }
  // Task lists need checkboxes. Any other input in a note could only be there to mislead.
  if (node.tagName === 'INPUT' && node.getAttribute('type') !== 'checkbox') node.remove();
});

export function sanitize(html: string): string {
  return purifier.sanitize(html, { FORBID_TAGS: ['style', 'form', 'button', 'textarea', 'select'], FORBID_ATTR: ['style'] });
}

/** Safe HTML for the preview. Links to titles that are not in `existingTitles` are marked as missing. */
export function renderMarkdown(markdown: string, existingTitles: string[]): string {
  knownTitles = new Set(existingTitles.map((t) => t.toLowerCase()));
  return sanitize(marked.parse(markdown, { async: false }));
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
