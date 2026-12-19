import { Fragment } from "react";

function renderInlineFormatting(text) {
  const tokens = text.split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith("`") && token.endsWith("`") && token.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-stone-100 text-teal-800 font-mono text-[0.85em]"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    if (token.startsWith("**") && token.endsWith("**") && token.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-stone-900">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith("*") && token.endsWith("*") && token.length > 2) {
      return (
        <em key={idx} className="italic text-stone-700">
          {token.slice(1, -1)}
        </em>
      );
    }
    return <Fragment key={idx}>{token}</Fragment>;
  });
}

export function MarkdownRenderer({ content }) {
  if (!content) return null;

  const blocks = content.split(/(```[\s\S]*?```)/g);

  return (
    <div className="space-y-2.5 text-sm leading-relaxed text-stone-700">
      {blocks.map((block, bIdx) => {
        if (block.startsWith("```") && block.endsWith("```")) {
          const lines = block.slice(3, -3).split("\n");
          const lang = lines[0]?.trim();
          const code = (lang && !lang.includes(" ") ? lines.slice(1) : lines).join("\n");
          return (
            <pre
              key={bIdx}
              className="rounded-xl bg-stone-900 text-stone-100 p-3.5 overflow-x-auto text-xs font-mono leading-relaxed"
            >
              <code>{code.trim()}</code>
            </pre>
          );
        }

        const lines = block.split("\n");
        const elements = [];
        let listItems = [];
        let listType = null;

        const flushList = (keySuffix) => {
          if (listItems.length === 0) return;
          if (listType === "ol") {
            elements.push(
              <ol key={`ol-${keySuffix}`} className="list-decimal pl-5 space-y-1">
                {listItems.map((item, i) => (
                  <li key={i}>{renderInlineFormatting(item)}</li>
                ))}
              </ol>
            );
          } else {
            elements.push(
              <ul key={`ul-${keySuffix}`} className="list-disc pl-5 space-y-1">
                {listItems.map((item, i) => (
                  <li key={i}>{renderInlineFormatting(item)}</li>
                ))}
              </ul>
            );
          }
          listItems = [];
          listType = null;
        };

        lines.forEach((rawLine, lIdx) => {
          const line = rawLine.trim();
          if (!line) {
            flushList(`${bIdx}-${lIdx}`);
            return;
          }

          if (line.startsWith("### ")) {
            flushList(`${bIdx}-${lIdx}`);
            elements.push(
              <h4 key={`${bIdx}-${lIdx}`} className="font-display font-bold text-stone-900 text-sm pt-1">
                {renderInlineFormatting(line.slice(4))}
              </h4>
            );
            return;
          }

          if (line.startsWith("## ")) {
            flushList(`${bIdx}-${lIdx}`);
            elements.push(
              <h3 key={`${bIdx}-${lIdx}`} className="font-display font-bold text-stone-900 text-base pt-1">
                {renderInlineFormatting(line.slice(3))}
              </h3>
            );
            return;
          }

          if (line.startsWith("> ")) {
            flushList(`${bIdx}-${lIdx}`);
            elements.push(
              <blockquote
                key={`${bIdx}-${lIdx}`}
                className="border-l-2 border-teal-500 pl-3 py-0.5 text-xs text-stone-500 bg-teal-50/50 rounded-r-lg"
              >
                {renderInlineFormatting(line.slice(2))}
              </blockquote>
            );
            return;
          }

          const olMatch = line.match(/^\d+\.\s+(.*)$/);
          if (olMatch) {
            if (listType && listType !== "ol") flushList(`${bIdx}-${lIdx}`);
            listType = "ol";
            listItems.push(olMatch[1]);
            return;
          }

          if (line.startsWith("- ") || line.startsWith("* ")) {
            if (listType && listType !== "ul") flushList(`${bIdx}-${lIdx}`);
            listType = "ul";
            listItems.push(line.slice(2));
            return;
          }

          flushList(`${bIdx}-${lIdx}`);
          elements.push(<p key={`${bIdx}-${lIdx}`}>{renderInlineFormatting(line)}</p>);
        });

        flushList(`${bIdx}-end`);
        return <Fragment key={bIdx}>{elements}</Fragment>;
      })}
    </div>
  );
}
