"use client";

import * as React from "react";
import {
  Archive,
  Folder as FolderIcon,
  FolderPlus,
  History,
  Pin,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from "lucide-react";
import { BlockEditor } from "@/components/knowledge/block-editor";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/state-views";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { createDefaultNoteDocument, type NoteDocument } from "@/domains/knowledge/content";

export interface FolderItem {
  id: string;
  parentFolderId: string | null;
  name: string;
  noteCount: number;
}

export interface NoteListItem {
  id: string;
  folderId: string | null;
  folder: { id: string; name: string } | null;
  title: string;
  content: NoteDocument;
  snippet: string;
  isPinned: boolean;
  archivedAt: string | null;
  versionCount: number;
  tags: Array<{ id: string; name: string; color: string | null }>;
  updatedAt: string;
}

interface NoteVersionItem {
  id: string;
  versionNumber: number;
  title: string;
  snippet: string;
  createdAt: string;
}

type SaveState = "saved" | "unsaved" | "saving" | "error";

export function KnowledgeClient({
  workspaceId,
  initialFolders,
  initialNotes,
}: {
  workspaceId: string;
  initialFolders: FolderItem[];
  initialNotes: NoteListItem[];
}) {
  const [folders, setFolders] = React.useState(initialFolders);
  const [notes, setNotes] = React.useState(initialNotes);
  const [activeFolder, setActiveFolder] = React.useState<string>("ALL"); // ALL | PINNED | ARCHIVED | <folderId>
  const [search, setSearch] = React.useState("");
  const [selectedNoteId, setSelectedNoteId] = React.useState<string | null>(
    initialNotes[0]?.id ?? null,
  );
  const [newFolderName, setNewFolderName] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);

  // Active editor state
  const selectedNote = notes.find((n) => n.id === selectedNoteId) ?? null;
  const [draftTitle, setDraftTitle] = React.useState(selectedNote?.title ?? "");
  const [draftContent, setDraftContent] = React.useState<NoteDocument>(
    selectedNote?.content ?? createDefaultNoteDocument(),
  );
  const [draftFolderId, setDraftFolderId] = React.useState<string>(
    selectedNote?.folderId ?? "NONE",
  );
  const [draftTags, setDraftTags] = React.useState(
    selectedNote?.tags.map((t) => t.name).join(", ") ?? "",
  );
  const [saveState, setSaveState] = React.useState<SaveState>("saved");
  const [deleteTarget, setDeleteTarget] = React.useState<NoteListItem | null>(null);

  // Version history drawer
  const [historyOpen, setHistoryOpen] = React.useState(false);
  const [versions, setVersions] = React.useState<NoteVersionItem[]>([]);

  const autosaveTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  function loadNoteIntoEditor(note: NoteListItem | null) {
    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    setSelectedNoteId(note?.id ?? null);
    setDraftTitle(note?.title ?? "");
    setDraftContent(note?.content ?? createDefaultNoteDocument());
    setDraftFolderId(note?.folderId ?? "NONE");
    setDraftTags(note?.tags.map((t) => t.name).join(", ") ?? "");
    setSaveState("saved");
  }

  const refreshFolders = React.useCallback(async () => {
    const res = await fetch(`/api/folders?workspaceId=${encodeURIComponent(workspaceId)}`);
    const json = await res.json();
    if (res.ok) setFolders(json.data as FolderItem[]);
  }, [workspaceId]);

  const refreshNotes = React.useCallback(
    async (folderScope = activeFolder, query = search) => {
      const params = new URLSearchParams({ workspaceId });
      if (folderScope === "PINNED") params.set("pinnedOnly", "true");
      else if (folderScope === "ARCHIVED") params.set("archived", "true");
      else if (folderScope !== "ALL") params.set("folderId", folderScope);
      if (query.trim()) params.set("q", query.trim());

      const res = await fetch(`/api/notes?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? "Unable to load notes.");
        return;
      }
      setNotes(json.data as NoteListItem[]);
    },
    [activeFolder, search, workspaceId],
  );

  const persistCurrentNote = React.useCallback(
    async (noteId: string, opts?: { createVersion?: boolean }) => {
      setSaveState("saving");
      setError(null);
      try {
        const res = await fetch(
          `/api/notes/${noteId}?workspaceId=${encodeURIComponent(workspaceId)}`,
          {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              title: draftTitle.trim() || "Untitled note",
              content: draftContent,
              folderId: draftFolderId === "NONE" ? null : draftFolderId,
              tags: draftTags
                .split(",")
                .map((t) => t.trim())
                .filter(Boolean),
              ...(opts?.createVersion ? { createVersion: true } : {}),
            }),
          },
        );
        const json = await res.json();
        if (!res.ok) {
          setSaveState("error");
          setError(json?.error?.message ?? "Unable to save note.");
          return;
        }
        const saved = json.data as NoteListItem;
        setNotes((prev) => prev.map((n) => (n.id === saved.id ? saved : n)));
        setSaveState("saved");
        void refreshFolders();
      } catch {
        setSaveState("error");
      }
    },
    [draftContent, draftFolderId, draftTags, draftTitle, refreshFolders, workspaceId],
  );

  function scheduleAutosave(noteId: string) {
    setSaveState("unsaved");
    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = setTimeout(() => {
      void persistCurrentNote(noteId);
    }, 800);
  }

  React.useEffect(() => {
    return () => {
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    };
  }, []);

  async function handleCreateFolder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!newFolderName.trim()) return;
    setError(null);
    const res = await fetch("/api/folders", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        workspaceId,
        name: newFolderName.trim(),
        parentFolderId:
          activeFolder !== "ALL" && activeFolder !== "PINNED" && activeFolder !== "ARCHIVED"
            ? activeFolder
            : null,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json?.error?.message ?? "Unable to create folder.");
      return;
    }
    setNewFolderName("");
    await refreshFolders();
  }

  async function handleDeleteFolder(folderId: string) {
    const res = await fetch(
      `/api/folders/${folderId}?workspaceId=${encodeURIComponent(workspaceId)}`,
      { method: "DELETE" },
    );
    if (!res.ok) {
      setError("Unable to delete folder.");
      return;
    }
    if (activeFolder === folderId) setActiveFolder("ALL");
    await Promise.all([refreshFolders(), refreshNotes("ALL", search)]);
  }

  async function handleCreateNote() {
    setError(null);
    const folderId =
      activeFolder !== "ALL" && activeFolder !== "PINNED" && activeFolder !== "ARCHIVED"
        ? activeFolder
        : null;

    const res = await fetch("/api/notes", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        workspaceId,
        folderId,
        title: "Untitled note",
        content: createDefaultNoteDocument(),
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json?.error?.message ?? "Unable to create note.");
      return;
    }
    const created = json.data as NoteListItem;
    setNotes((prev) => [created, ...prev]);
    loadNoteIntoEditor(created);
    await refreshFolders();
  }

  async function handleTogglePin(note: NoteListItem) {
    const res = await fetch(
      `/api/notes/${note.id}?workspaceId=${encodeURIComponent(workspaceId)}`,
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ isPinned: !note.isPinned }),
      },
    );
    if (!res.ok) {
      setError("Unable to update pin.");
      return;
    }
    await refreshNotes();
  }

  async function handleToggleArchive(note: NoteListItem) {
    const res = await fetch(
      `/api/notes/${note.id}?workspaceId=${encodeURIComponent(workspaceId)}`,
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ archived: !note.archivedAt }),
      },
    );
    if (!res.ok) {
      setError("Unable to update archive state.");
      return;
    }
    loadNoteIntoEditor(null);
    await Promise.all([refreshNotes(), refreshFolders()]);
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    const res = await fetch(
      `/api/notes/${deleteTarget.id}?workspaceId=${encodeURIComponent(workspaceId)}`,
      { method: "DELETE" },
    );
    if (!res.ok) {
      setError("Unable to delete note.");
      return;
    }
    if (selectedNoteId === deleteTarget.id) loadNoteIntoEditor(null);
    setDeleteTarget(null);
    await Promise.all([refreshNotes(), refreshFolders()]);
  }

  async function handleOpenHistory() {
    if (!selectedNote) return;
    setHistoryOpen(true);
    const res = await fetch(
      `/api/notes/${selectedNote.id}/versions?workspaceId=${encodeURIComponent(workspaceId)}`,
    );
    const json = await res.json();
    if (res.ok) setVersions(json.data as NoteVersionItem[]);
  }

  async function handleRestoreVersion(versionId: string) {
    if (!selectedNote) return;
    const res = await fetch(
      `/api/notes/${selectedNote.id}/versions/${versionId}/restore?workspaceId=${encodeURIComponent(workspaceId)}`,
      { method: "POST" },
    );
    const json = await res.json();
    if (!res.ok) {
      setError(json?.error?.message ?? "Unable to restore version.");
      return;
    }
    const restored = json.data as NoteListItem;
    setNotes((prev) => prev.map((n) => (n.id === restored.id ? restored : n)));
    loadNoteIntoEditor(restored);
    setHistoryOpen(false);
  }

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Knowledge
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Structured rich-text notes with nested folders, tags, autosave, and version history.
            Document uploads arrive in Phase B2.
          </p>
        </div>
        <Button type="button" size="sm" onClick={handleCreateNote}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          New note
        </Button>
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-[var(--radius-md)] border border-[#f6c4c4] bg-[var(--danger-soft)] px-4 py-2.5 text-sm text-[var(--danger-hover)]"
        >
          {error}
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[220px_280px_minmax(0,1fr)]">
        {/* Folders Pane */}
        <Card className="p-3">
          <div className="grid gap-1">
            {[
              { id: "ALL", label: "All notes" },
              { id: "PINNED", label: "Pinned" },
              { id: "ARCHIVED", label: "Archived" },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveFolder(item.id);
                  void refreshNotes(item.id, search);
                }}
                className={`rounded-[var(--radius-sm)] px-2.5 py-1.5 text-left text-sm font-medium transition-colors ${
                  activeFolder === item.id
                    ? "bg-[var(--accent-soft)] text-[var(--accent-hover)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="mt-4 border-t border-[var(--border)] pt-3">
            <p className="mb-2 px-2 text-xs font-medium text-[var(--text-tertiary)]">Folders</p>
            <ul className="grid gap-1">
              {folders.map((folder) => (
                <li key={folder.id} className="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveFolder(folder.id);
                      void refreshNotes(folder.id, search);
                    }}
                    className={`flex min-w-0 flex-1 items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-xs ${
                      activeFolder === folder.id
                        ? "bg-[var(--accent-soft)] font-medium text-[var(--accent-hover)]"
                        : "text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]"
                    }`}
                  >
                    <FolderIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{folder.name}</span>
                    <span className="ml-auto font-mono text-[10px]">{folder.noteCount}</span>
                  </button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Delete folder ${folder.name}`}
                    onClick={() => handleDeleteFolder(folder.id)}
                  >
                    <Trash2 className="h-3 w-3 text-[var(--text-tertiary)]" aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
            <form onSubmit={handleCreateFolder} className="mt-3 flex gap-1.5">
              <Input
                aria-label="New folder name"
                placeholder="New folder…"
                className="h-8 text-xs"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
              />
              <Button type="submit" variant="secondary" size="icon-sm" aria-label="Create folder">
                <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </form>
          </div>
        </Card>

        {/* Note List Pane */}
        <Card className="p-3">
          <Input
            aria-label="Search notes"
            placeholder="Search notes…"
            className="mb-3 h-8 text-xs"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void refreshNotes(activeFolder, search);
              }
            }}
          />
          {notes.length === 0 ? (
            <p className="px-2 py-6 text-center text-xs text-[var(--text-secondary)]">
              No notes found in this folder.
            </p>
          ) : (
            <ul className="grid gap-1.5">
              {notes.map((note) => {
                const selected = note.id === selectedNoteId;
                return (
                  <li key={note.id}>
                    <button
                      type="button"
                      onClick={() => loadNoteIntoEditor(note)}
                      className={`w-full rounded-[var(--radius-md)] border p-2.5 text-left transition-colors ${
                        selected
                          ? "border-[var(--accent-solid)] bg-[var(--accent-soft)]/50"
                          : "border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-medium text-[var(--text-primary)]">
                          {note.title}
                        </span>
                        {note.isPinned ? (
                          <Pin
                            className="h-3.5 w-3.5 shrink-0 text-[var(--accent-solid)]"
                            aria-hidden="true"
                          />
                        ) : null}
                      </div>
                      {note.snippet ? (
                        <p className="mt-1 line-clamp-2 text-xs text-[var(--text-secondary)]">
                          {note.snippet}
                        </p>
                      ) : null}
                      <div className="mt-2 flex flex-wrap gap-1">
                        {note.folder ? (
                          <Badge variant="neutral" className="text-[10px]">
                            {note.folder.name}
                          </Badge>
                        ) : null}
                        {note.tags.map((t) => (
                          <Badge key={t.id} variant="neutral" className="text-[10px]">
                            #{t.name}
                          </Badge>
                        ))}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        {/* Editor Pane */}
        <Card className="min-w-0 p-4 sm:p-5">
          {!selectedNote ? (
            <EmptyState
              title="Select or create a note"
              description="Notes save automatically as you write and keep version history snapshots."
              actionLabel="New note"
              onAction={handleCreateNote}
            />
          ) : (
            <div className="grid gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
                <Badge
                  variant={
                    saveState === "error" ? "danger" : saveState === "saved" ? "success" : "warning"
                  }
                >
                  {saveState === "saved"
                    ? "Saved"
                    : saveState === "saving"
                      ? "Saving…"
                      : saveState === "unsaved"
                        ? "Unsaved changes"
                        : "Save failed"}
                </Badge>

                <div className="flex flex-wrap items-center gap-1">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => persistCurrentNote(selectedNote.id, { createVersion: true })}
                  >
                    <Save className="h-3.5 w-3.5" aria-hidden="true" />
                    Save snapshot
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={handleOpenHistory}>
                    <History className="h-3.5 w-3.5" aria-hidden="true" />
                    History ({selectedNote.versionCount})
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={selectedNote.isPinned ? "Unpin note" : "Pin note"}
                    onClick={() => handleTogglePin(selectedNote)}
                  >
                    <Pin className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={selectedNote.archivedAt ? "Restore note" : "Archive note"}
                    onClick={() => handleToggleArchive(selectedNote)}
                  >
                    {selectedNote.archivedAt ? (
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Archive className="h-4 w-4" aria-hidden="true" />
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Delete note"
                    onClick={() => setDeleteTarget(selectedNote)}
                  >
                    <Trash2 className="h-4 w-4 text-[var(--danger)]" aria-hidden="true" />
                  </Button>
                </div>
              </div>

              <Input
                aria-label="Note title"
                placeholder="Note title…"
                className="border-0 px-1 text-xl font-semibold focus-visible:outline-1"
                value={draftTitle}
                onChange={(e) => {
                  setDraftTitle(e.target.value);
                  scheduleAutosave(selectedNote.id);
                }}
              />

              <div className="grid gap-3 sm:grid-cols-2">
                <Select
                  value={draftFolderId}
                  onValueChange={(value) => {
                    setDraftFolderId(value);
                    scheduleAutosave(selectedNote.id);
                  }}
                >
                  <SelectTrigger aria-label="Note folder" className="h-8 text-xs">
                    <SelectValue placeholder="No folder" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">No folder</SelectItem>
                    {folders.map((f) => (
                      <SelectItem key={f.id} value={f.id}>
                        {f.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  aria-label="Note tags"
                  placeholder="Tags (comma-separated)…"
                  className="h-8 text-xs"
                  value={draftTags}
                  onChange={(e) => {
                    setDraftTags(e.target.value);
                    scheduleAutosave(selectedNote.id);
                  }}
                />
              </div>

              <BlockEditor
                document={draftContent}
                onChange={(next) => {
                  setDraftContent(next);
                  scheduleAutosave(selectedNote.id);
                }}
              />
            </div>
          )}
        </Card>
      </div>

      {/* Version History Drawer */}
      <Drawer open={historyOpen} onOpenChange={setHistoryOpen}>
        <DrawerContent>
          <DrawerTitle className="text-lg font-semibold">Version history</DrawerTitle>
          <DrawerDescription className="mt-1 text-sm text-[var(--text-secondary)]">
            Restoring creates a new version so previous edits are never lost.
          </DrawerDescription>
          <div className="mt-5 grid gap-2.5 overflow-y-auto">
            {versions.map((v) => (
              <Card key={v.id} className="p-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      v{v.versionNumber} · {v.title}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-[var(--text-tertiary)] tabular-nums">
                      {v.createdAt.slice(0, 16).replace("T", " ")} UTC
                    </p>
                    {v.snippet ? (
                      <p className="mt-1 line-clamp-2 text-xs text-[var(--text-secondary)]">
                        {v.snippet}
                      </p>
                    ) : null}
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => handleRestoreVersion(v.id)}
                  >
                    Restore
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </DrawerContent>
      </Drawer>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete note?"
        description="This permanently removes the note and all saved versions."
        confirmLabel="Delete note"
        destructive
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
