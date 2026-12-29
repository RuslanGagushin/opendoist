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

export function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split('\n').map((l, i) => {
        const item = BULLET.exec(l) ?? NUMBER.exec(l);
        if (item)
          return (
            <div className="li" key={i} style={{ '--depth': Math.floor(item[1].length / 2) } as React.CSSProperties}>
              <span className="mk">{item[2] ?? '•'}</span>
              <span>{inline(l.slice(item[0].length))}</span>
            </div>
          );
        if (HEAD.test(l)) return <div key={i}><b>{inline(l.replace(HEAD, ''))}</b></div>;
        if (QUOTE.test(l)) return <div className="quote" key={i}>{inline(l.replace(QUOTE, ''))}</div>;
        return <div key={i}>{l ? inline(l) : <br />}</div>;
      })}
    </>
  );
}
