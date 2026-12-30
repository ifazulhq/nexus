"use client";

import * as React from "react";
import {
  ArrowDown,
  ArrowUp,
  CheckSquare,
  Code2,
  ExternalLink,
  Heading,
  Image as ImageIcon,
  Link2,
  List,
  ListOrdered,
  Pilcrow,
  Plus,
  Table2,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { sanitizeNoteUrl, type NoteBlock, type NoteDocument } from "@/domains/knowledge/content";

function createBlockId(): string {
  return `blk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function createEmptyBlock(type: NoteBlock["type"]): NoteBlock {
  const id = createBlockId();
  switch (type) {
    case "heading":
      return { id, type: "heading", level: 2, text: "" };
    case "paragraph":
      return { id, type: "paragraph", text: "" };
    case "bullet_list":
      return { id, type: "bullet_list", items: [""] };
    case "ordered_list":
      return { id, type: "ordered_list", items: [""] };
    case "checklist":
      return { id, type: "checklist", items: [{ id: createBlockId(), text: "", checked: false }] };
    case "code":
      return { id, type: "code", language: "typescript", code: "" };
    case "table":
      return {
        id,
        type: "table",
        rows: [
          ["Column 1", "Column 2"],
          ["", ""],
        ],
      };
    case "link":
      return { id, type: "link", label: "", url: "" };
    case "image":
      return { id, type: "image", alt: "", url: "" };
  }
}

export function BlockEditor({
  document,
  onChange,
}: {
  document: NoteDocument;
  onChange: (next: NoteDocument) => void;
}) {
  function updateBlock(index: number, nextBlock: NoteBlock) {
    const blocks = document.blocks.map((b, i) => (i === index ? nextBlock : b));
    onChange({ version: 1, blocks });
  }

  function addBlock(type: NoteBlock["type"]) {
    onChange({ version: 1, blocks: [...document.blocks, createEmptyBlock(type)] });
  }

  function removeBlock(index: number) {
    const blocks = document.blocks.filter((_, i) => i !== index);
    onChange({
      version: 1,
      blocks: blocks.length > 0 ? blocks : [createEmptyBlock("paragraph")],
    });
  }

  function moveBlock(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= document.blocks.length) return;
    const copy = [...document.blocks];
    const [moved] = copy.splice(index, 1);
    if (!moved) return;
    copy.splice(target, 0, moved);
    onChange({ version: 1, blocks: copy });
  }

  return (
    <div className="grid gap-4">
      <div className="grid gap-3">
        {document.blocks.map((block, index) => (
          <div
            key={block.id}
            className="group rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-3 transition-colors hover:border-[var(--border-strong)]"
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-medium tracking-wide text-[var(--text-tertiary)] uppercase">
                {block.type.replace("_", " ")}
              </span>
              <div className="flex items-center gap-0.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Move block up"
                  disabled={index === 0}
                  onClick={() => moveBlock(index, -1)}
                >
                  <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Move block down"
                  disabled={index === document.blocks.length - 1}
                  onClick={() => moveBlock(index, 1)}
                >
                  <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Remove block"
                  onClick={() => removeBlock(index)}
                >
                  <Trash2 className="h-3.5 w-3.5 text-[var(--danger)]" aria-hidden="true" />
                </Button>
              </div>
            </div>

            {block.type === "heading" ? (
              <div className="flex items-center gap-2">
                <select
                  aria-label="Heading level"
                  value={block.level}
                  onChange={(e) =>
                    updateBlock(index, {
                      ...block,
                      level: Number(e.target.value) as 1 | 2 | 3,
                    })
                  }
                  className="h-9 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface-subtle)] px-2 text-xs font-medium"
                >
                  <option value={1}>H1</option>
                  <option value={2}>H2</option>
                  <option value={3}>H3</option>
                </select>
                <Input
                  aria-label="Heading text"
                  placeholder="Section heading…"
                  className={
                    block.level === 1
                      ? "text-lg font-semibold"
                      : block.level === 2
                        ? "text-base font-semibold"
                        : "text-sm font-semibold"
                  }
                  value={block.text}
                  onChange={(e) => updateBlock(index, { ...block, text: e.target.value })}
                />
              </div>
            ) : null}

            {block.type === "paragraph" ? (
              <Textarea
                aria-label="Paragraph text"
                placeholder="Write notes…"
                className="min-h-[84px] resize-y border-0 bg-transparent px-1 focus-visible:outline-1"
                value={block.text}
                onChange={(e) => updateBlock(index, { ...block, text: e.target.value })}
              />
            ) : null}

            {block.type === "bullet_list" || block.type === "ordered_list" ? (
              <div className="grid gap-1.5">
                {block.items.map((item, itemIdx) => (
                  <div key={itemIdx} className="flex items-center gap-2">
                    <span className="w-5 shrink-0 text-right font-mono text-xs text-[var(--text-tertiary)]">
                      {block.type === "ordered_list" ? `${itemIdx + 1}.` : "•"}
                    </span>
                    <Input
                      aria-label={`List item ${itemIdx + 1}`}
                      className="h-8 text-sm"
                      value={item}
                      onChange={(e) => {
                        const items = block.items.map((val, i) =>
                          i === itemIdx ? e.target.value : val,
                        );
                        updateBlock(index, { ...block, items });
                      }}
                    />
                  </div>
                ))}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="w-fit"
                  onClick={() => updateBlock(index, { ...block, items: [...block.items, ""] })}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add item
                </Button>
              </div>
            ) : null}

            {block.type === "checklist" ? (
              <div className="grid gap-1.5">
                {block.items.map((item, itemIdx) => (
                  <div key={item.id} className="flex items-center gap-2">
                    <Checkbox
                      checked={item.checked}
                      aria-label={`Check item ${item.text || itemIdx + 1}`}
                      onCheckedChange={(checked) => {
                        const items = block.items.map((entry, i) =>
                          i === itemIdx ? { ...entry, checked: Boolean(checked) } : entry,
                        );
                        updateBlock(index, { ...block, items });
                      }}
                    />
                    <Input
                      aria-label={`Checklist item ${itemIdx + 1}`}
                      className={`h-8 text-sm ${item.checked ? "text-[var(--text-tertiary)] line-through" : ""}`}
                      value={item.text}
                      onChange={(e) => {
                        const items = block.items.map((entry, i) =>
                          i === itemIdx ? { ...entry, text: e.target.value } : entry,
                        );
                        updateBlock(index, { ...block, items });
                      }}
                    />
                  </div>
                ))}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="w-fit"
                  onClick={() =>
                    updateBlock(index, {
                      ...block,
                      items: [...block.items, { id: createBlockId(), text: "", checked: false }],
                    })
                  }
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add check item
                </Button>
              </div>
            ) : null}

            {block.type === "code" ? (
              <div className="grid gap-2">
                <Input
                  aria-label="Code language"
                  placeholder="language (e.g., typescript)"
                  className="h-8 max-w-[180px] font-mono text-xs"
                  value={block.language}
                  onChange={(e) => updateBlock(index, { ...block, language: e.target.value })}
                />
                <Textarea
                  aria-label="Code content"
                  placeholder="// Code snippet…"
                  className="min-h-[110px] bg-[var(--surface-subtle)] font-mono text-xs"
                  value={block.code}
                  onChange={(e) => updateBlock(index, { ...block, code: e.target.value })}
                />
              </div>
            ) : null}

            {block.type === "table" ? (
              <div className="grid gap-2 overflow-x-auto">
                <table className="w-full border-collapse text-xs">
                  <tbody>
                    {block.rows.map((row, rowIdx) => (
                      <tr key={rowIdx}>
                        {row.map((cell, colIdx) => (
                          <td key={colIdx} className="border border-[var(--border)] p-1">
                            <Input
                              aria-label={`Table row ${rowIdx + 1} column ${colIdx + 1}`}
                              className={`h-7 border-0 text-xs ${rowIdx === 0 ? "font-semibold" : ""}`}
                              value={cell}
                              onChange={(e) => {
                                const rows = block.rows.map((r, ri) =>
                                  ri === rowIdx
                                    ? r.map((c, ci) => (ci === colIdx ? e.target.value : c))
                                    : r,
                                );
                                updateBlock(index, { ...block, rows });
                              }}
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      const colCount = block.rows[0]?.length ?? 2;
                      updateBlock(index, {
                        ...block,
                        rows: [...block.rows, Array(colCount).fill("") as string[]],
                      });
                    }}
                  >
                    + Row
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      updateBlock(index, {
                        ...block,
                        rows: block.rows.map((r) => [...r, ""]),
                      })
                    }
                  >
                    + Column
                  </Button>
                </div>
              </div>
            ) : null}

            {block.type === "link" ? (
              <div className="grid gap-2 sm:grid-cols-2">
                <Input
                  aria-label="Link label"
                  placeholder="Link title"
                  className="h-8 text-sm"
                  value={block.label}
                  onChange={(e) => updateBlock(index, { ...block, label: e.target.value })}
                />
                <Input
                  aria-label="Link URL"
                  placeholder="https://example.com"
                  className="h-8 text-sm"
                  value={block.url}
                  onChange={(e) => updateBlock(index, { ...block, url: e.target.value })}
                />
                {sanitizeNoteUrl(block.url) ? (
                  <a
                    href={sanitizeNoteUrl(block.url)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-solid)] hover:underline sm:col-span-2"
                  >
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    {block.label || sanitizeNoteUrl(block.url)}
                  </a>
                ) : block.url ? (
                  <p className="text-xs text-[var(--danger-hover)] sm:col-span-2">
                    Only http://, https://, or relative / links are permitted.
                  </p>
                ) : null}
              </div>
            ) : null}

            {block.type === "image" ? (
              <div className="grid gap-2 sm:grid-cols-2">
                <Input
                  aria-label="Image alt text"
                  placeholder="Alt description"
                  className="h-8 text-sm"
                  value={block.alt}
                  onChange={(e) => updateBlock(index, { ...block, alt: e.target.value })}
                />
                <Input
                  aria-label="Image URL"
                  placeholder="https://…"
                  className="h-8 text-sm"
                  value={block.url}
                  onChange={(e) => updateBlock(index, { ...block, url: e.target.value })}
                />
              </div>
            ) : null}
          </div>
        ))}
      </div>

      {/* Block Toolbar */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-[var(--radius-md)] border border-dashed border-[var(--border-strong)] bg-[var(--surface-subtle)] p-2">
        <span className="px-1.5 text-xs font-medium text-[var(--text-secondary)]">Add block:</span>
        <Button type="button" variant="ghost" size="sm" onClick={() => addBlock("heading")}>
          <Heading className="h-3.5 w-3.5" aria-hidden="true" /> Heading
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => addBlock("paragraph")}>
          <Pilcrow className="h-3.5 w-3.5" aria-hidden="true" /> Text
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => addBlock("bullet_list")}>
          <List className="h-3.5 w-3.5" aria-hidden="true" /> Bullets
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => addBlock("ordered_list")}>
          <ListOrdered className="h-3.5 w-3.5" aria-hidden="true" /> Numbered
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => addBlock("checklist")}>
          <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" /> Checklist
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => addBlock("code")}>
          <Code2 className="h-3.5 w-3.5" aria-hidden="true" /> Code
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => addBlock("table")}>
          <Table2 className="h-3.5 w-3.5" aria-hidden="true" /> Table
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => addBlock("link")}>
          <Link2 className="h-3.5 w-3.5" aria-hidden="true" /> Link
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => addBlock("image")}>
          <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" /> Image
        </Button>
      </div>
    </div>
  );
}
