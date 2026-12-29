// Descriptions are Markdown on the server. The app shows the common marks (bold, italics, code,
// strikethrough, lists, headings, links) and edits the text as it is written.
import { Fragment, type ReactNode } from 'react';

const INLINE =
  /`([^`\n]+)`|\*\*(?=\S)([^\n]+?)\*\*|(?<![\p{L}\p{N}_])__(?=\S)([^\n]+?)__(?![\p{L}\p{N}_])|~~(?=\S)([^\n]+?)~~|\*(?=[^\s*])([^*\n]*[^\s*])\*|(?<![\p{L}\p{N}_])_(?=[^\s_])([^_\n]*[^\s_])_(?![\p{L}\p{N}_])|\[([^\]\n]+)\]\(([^()\s]+)\)/gu;
const BULLET = /^(\s*)[-*+]\s+(?=\S)/;
const NUMBER = /^(\s*)(\d{1,3}[.)])\s+(?=\S)/;
const HEAD = /^#{1,6}\s+(?=\S)/;
const QUOTE = /^>\s?/;

/** The text without its marks: for a row's one or two lines. */
export function plainText(md: string): string {
  const inline = (s: string): string =>
    s.replace(INLINE, (_m, code, b1, b2, del, i1, i2, link) => (code !== undefined ? code : inline(b1 ?? b2 ?? del ?? i1 ?? i2 ?? link)));
  return md
    .split('\n')
    .map((l) => inline(l.replace(HEAD, '').replace(QUOTE, '').replace(BULLET, '$1• ')))
    .join('\n');
}

export const hasMarks = (md: string) => plainText(md) !== md;

function inline(s: string): ReactNode[] {
  const out: ReactNode[] = [];
  let at = 0;
  for (const m of s.matchAll(INLINE)) {
    if (m.index! > at) out.push(s.slice(at, m.index));
    const [, code, b1, b2, del, i1, i2, link, url] = m;
    const key = m.index!;
    if (code !== undefined) out.push(<code key={key}>{code}</code>);
    else if (b1 ?? b2) out.push(<b key={key}>{inline(b1 ?? b2)}</b>);
    else if (del) out.push(<s key={key}>{inline(del)}</s>);
    else if (i1 ?? i2) out.push(<i key={key}>{inline(i1 ?? i2)}</i>);
    // The address stays readable: the app itself opens no pages.
    else out.push(<Fragment key={key}>{inline(link)}{link !== url && <span className="url"> {url}</span>}</Fragment>);
    at = m.index! + m[0].length;
  }
  if (at < s.length) out.push(s.slice(at));
  return out;
}

interface Item {
  depth: number;
  mark: string | null; // "1." of a numbered one
  text: string;
}

/** Consecutive items as one list, the deeper ones nested in the item above them. */
function List({ items }: { items: Item[] }) {
  const groups: { item: Item; below: Item[] }[] = [];
  for (const x of items) {
    const last = groups[groups.length - 1];
    if (last && x.depth > last.item.depth) last.below.push(x);
    else groups.push({ item: x, below: [] });
  }
  const Tag = items[0].mark ? 'ol' : 'ul';
  return (
    // The marks are drawn as written; WebKit forgets a list without its own marks unless the role says it.
    <Tag role="list">
      {groups.map(({ item, below }, i) => (
        <li key={i}>
          <span className="mk" aria-hidden={!item.mark || undefined}>
            {item.mark ?? '•'}
          </span>
          <div>
            {inline(item.text)}
            {below.length > 0 && <List items={below} />}
          </div>
        </li>
      ))}
    </Tag>
  );
}

export function Rich({ text }: { text: string }) {
  const out: ReactNode[] = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const key = i;
    const l = lines[i];
    const item = (s: string | undefined): Item | null => {
      const m = s === undefined ? null : (BULLET.exec(s) ?? NUMBER.exec(s));
      return m && { depth: Math.floor(m[1].length / 2), mark: m[2] ?? null, text: s!.slice(m[0].length) };
    };
    const first = item(l);
    if (first) {
      const items = [first];
      // A bullet after a number at the outer level starts a list of its own.
      for (let x = item(lines[i + 1]); x && (x.depth > first.depth || !x.mark === !first.mark); x = item(lines[i + 1])) items.push(x), i++;
      out.push(<List key={key} items={items} />);
    } else if (HEAD.test(l)) {
      out.push(<div key={key} role="heading" aria-level={Math.min(l.indexOf(' ') + 2, 6)}><b>{inline(l.replace(HEAD, ''))}</b></div>);
    } else if (QUOTE.test(l)) {
      const quote = [l];
      while (QUOTE.test(lines[i + 1] ?? '')) quote.push(lines[++i]);
      out.push(<blockquote key={key}>{quote.map((q, n) => <div key={n}>{inline(q.replace(QUOTE, ''))}</div>)}</blockquote>);
    } else out.push(<div key={key}>{l ? inline(l) : <br />}</div>);
  }
  return <>{out}</>;
}
