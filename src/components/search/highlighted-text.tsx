import * as React from "react";
import { splitHighlightParts } from "@/domains/search/logic";

/**
 * Pure-React safe keyword highlighter using <mark> elements. Zero dangerouslySetInnerHTML.
 */
export function HighlightedText({ text, query }: { text: string; query: string }) {
  const parts = splitHighlightParts(text, query);
  if (parts.length === 0) return null;
  return (
    <>
      {parts.map((part, idx) =>
        part.match ? (
          <mark
            key={idx}
            className="rounded-[2px] bg-[var(--accent-soft)] px-0.5 font-medium text-[var(--accent-hover)]"
          >
            {part.text}
          </mark>
        ) : (
          <React.Fragment key={idx}>{part.text}</React.Fragment>
        ),
      )}
    </>
  );
}
