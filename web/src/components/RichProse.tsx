import { Fragment, type ReactNode } from "react";
import type { BookHighlight } from "../lib/study";

type HighlightRenderer = (
  text: string,
  highlights: BookHighlight[],
  onRemoveHighlight: (id: string) => void
) => ReactNode;

function renderInline(
  raw: string,
  highlights: BookHighlight[],
  onRemoveHighlight: (id: string) => void,
  renderHighlights: HighlightRenderer,
  keyPrefix: string
): ReactNode[] {
  // Never show literal ** asterisks anywhere.
  // Supports: ==highlight==, **key phrase** (rendered subtly, no asterisks), *italic*, and `code`.
  const pattern = /(==[^=\n]+==|\*\*[^*\n]+\*\*|(?<!\*)\*[^*\n]+\*(?!\*)|`[^`\n]+`)/g;
  const parts = raw.split(pattern);

  return parts.map((part, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (!part) return <Fragment key={key} />;
    if (part.startsWith("==") && part.endsWith("==") && part.length > 4) {
      const inner = part.slice(2, -2);
      return (
        <span key={key} className="prose-hl">
          {renderHighlights(inner, highlights, onRemoveHighlight)}
        </span>
      );
    }
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      const inner = part.slice(2, -2);
      return (
        <span key={key} className="prose-lead">
          {renderHighlights(inner, highlights, onRemoveHighlight)}
        </span>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      const inner = part.slice(1, -1);
      return (
        <em key={key} className="prose-term">
          {renderHighlights(inner, highlights, onRemoveHighlight)}
        </em>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code key={key} className="prose-code">
          {part.slice(1, -1)}
        </code>
      );
    }
    // Safety net: strip any stray unmatched double asterisks
    const cleaned = part.replace(/\*\*/g, "");
    return <Fragment key={key}>{renderHighlights(cleaned, highlights, onRemoveHighlight)}</Fragment>;
  });
}

function isTableDivider(line: string): boolean {
  return /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(line.trim());
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

interface ListItem {
  indent: number;
  ordered: boolean;
  text: string;
}

export function RichProse({
  content,
  highlights,
  onRemoveHighlight,
  renderHighlights,
}: {
  content: string;
  highlights: BookHighlight[];
  onRemoveHighlight: (id: string) => void;
  renderHighlights: HighlightRenderer;
}) {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Horizontal rule
    if (/^-{3,}$/.test(trimmed)) {
      blocks.push(<hr key={`hr-${i}`} className="prose-divider" />);
      i++;
      continue;
    }

    // Headings (# .. ####)
    const hMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (hMatch) {
      const level = hMatch[1].length;
      const text = hMatch[2].trim();
      const children = renderInline(text, highlights, onRemoveHighlight, renderHighlights, `h-${i}`);
      if (level <= 3) {
        blocks.push(
          <h3 key={`h-${i}`} className="prose-h3">
            {children}
          </h3>
        );
      } else {
        blocks.push(
          <h4 key={`h-${i}`} className="prose-h4">
            {children}
          </h4>
        );
      }
      i++;
      continue;
    }

    // Blockquote / Callout
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i++;
      }
      const quoteText = quoteLines.join(" ").trim();
      blocks.push(
        <blockquote key={`q-${i}`} className="prose-quote">
          {renderInline(quoteText, highlights, onRemoveHighlight, renderHighlights, `q-${i}`)}
        </blockquote>
      );
      continue;
    }

    // Markdown table
    if (
      trimmed.includes("|") &&
      i + 1 < lines.length &&
      isTableDivider(lines[i + 1])
    ) {
      const headers = splitTableRow(lines[i]);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes("|") && lines[i].trim() !== "") {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      blocks.push(
        <div key={`tbl-${i}`} className="table-wrap prose-table-wrap">
          <table className="prose-table">
            <thead>
              <tr>
                {headers.map((h, hi) => (
                  <th key={hi}>
                    {renderInline(h, highlights, onRemoveHighlight, renderHighlights, `th-${i}-${hi}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, ri) => (
                <tr key={ri}>
                  {headers.map((_, ci) => (
                    <td key={ci}>
                      {renderInline(row[ci] ?? "", highlights, onRemoveHighlight, renderHighlights, `td-${i}-${ri}-${ci}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Bullet or numbered list (supports nested indentation)
    const listMatch = line.match(/^(\s*)([-*•]|\d+[.)])\s+(.+)$/);
    if (listMatch) {
      const items: ListItem[] = [];
      while (i < lines.length) {
        const cur = lines[i];
        const m = cur.match(/^(\s*)([-*•]|\d+[.)])\s+(.+)$/);
        if (m) {
          items.push({
            indent: Math.min(2, Math.floor(m[1].length / 2)),
            ordered: /^\d/.test(m[2]),
            text: m[3].trim(),
          });
          i++;
        } else if (cur.trim() && items.length > 0 && /^\s{2,}/.test(cur)) {
          items[items.length - 1].text += " " + cur.trim();
          i++;
        } else {
          break;
        }
      }
      const isOrdered = items[0]?.ordered;
      const ListTag = isOrdered ? "ol" : "ul";
      blocks.push(
        <ListTag key={`list-${i}`} className={`prose-list ${isOrdered ? "prose-ol" : "prose-ul"}`}>
          {items.map((item, li) => (
            <li
              key={li}
              className={`prose-li prose-indent-${item.indent}`}
            >
              {renderInline(item.text, highlights, onRemoveHighlight, renderHighlights, `li-${i}-${li}`)}
            </li>
          ))}
        </ListTag>
      );
      continue;
    }

    // Regular paragraph — gather consecutive non-block lines
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i];
      const ct = cur.trim();
      if (
        !ct ||
        /^#{1,6}\s+/.test(ct) ||
        ct.startsWith(">") ||
        /^-{3,}$/.test(ct) ||
        /^(\s*)([-*•]|\d+[.)])\s+/.test(cur) ||
        (ct.includes("|") && i + 1 < lines.length && isTableDivider(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(ct);
      i++;
    }
    const paraText = paraLines.join(" ");
    blocks.push(
      <p key={`p-${i}`} className="prose-p">
        {renderInline(paraText, highlights, onRemoveHighlight, renderHighlights, `p-${i}`)}
      </p>
    );
  }

  return <div className="reader-prose rich-prose">{blocks}</div>;
}
