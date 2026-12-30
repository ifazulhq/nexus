"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  SEARCH_ENTITY_TYPES,
  SEARCH_TYPE_META,
  type SearchEntityType,
  type SearchResultItem,
} from "@/domains/search/schemas";
import { HighlightedText } from "./highlighted-text";

interface FolderOption {
  id: string;
  name: string;
}

export function SearchClient({
  workspaceId,
  initialQuery,
  initialResults,
  folders,
}: {
  workspaceId: string;
  initialQuery: string;
  initialResults: SearchResultItem[];
  folders: FolderOption[];
}) {
  const [query, setQuery] = React.useState(initialQuery);
  const [activeQuery, setActiveQuery] = React.useState(initialQuery);
  const [selectedTypes, setSelectedTypes] = React.useState<SearchEntityType[]>([]);
  const [fromDate, setFromDate] = React.useState("");
  const [toDate, setToDate] = React.useState("");
  const [folderId, setFolderId] = React.useState("");
  const [results, setResults] = React.useState(initialResults);
  const [hasSearched, setHasSearched] = React.useState(Boolean(initialQuery));
  const [isSearching, setIsSearching] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function runSearch(
    nextQuery: string = query,
    nextTypes: SearchEntityType[] = selectedTypes,
    nextFrom: string = fromDate,
    nextTo: string = toDate,
    nextFolder: string = folderId,
  ) {
    const trimmed = nextQuery.trim();
    if (!trimmed) {
      setResults([]);
      setHasSearched(false);
      setActiveQuery("");
      return;
    }

    setIsSearching(true);
    setError(null);
    try {
      const params = new URLSearchParams({ workspaceId, q: trimmed, limit: "60" });
      if (nextTypes.length > 0) params.set("types", nextTypes.join(","));
      if (nextFrom) params.set("from", `${nextFrom}T00:00:00.000Z`);
      if (nextTo) params.set("to", `${nextTo}T23:59:59.999Z`);
      if (nextFolder) params.set("folderId", nextFolder);

      const res = await fetch(`/api/search?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? "Search failed.");
        return;
      }
      setResults((json.data?.results ?? []) as SearchResultItem[]);
      setActiveQuery(trimmed);
      setHasSearched(true);
    } catch {
      setError("Network error while searching.");
    } finally {
      setIsSearching(false);
    }
  }

  function toggleType(type: SearchEntityType) {
    const next = selectedTypes.includes(type)
      ? selectedTypes.filter((t) => t !== type)
      : [...selectedTypes, type];
    setSelectedTypes(next);
    if (query.trim()) void runSearch(query, next, fromDate, toDate, folderId);
  }

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl">
          Universal Search
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Pre-display access-filtered search across tasks, goals, habits, schedule, reminders,
          finance, notes, and documents. Tip: press{" "}
          <kbd className="rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 font-mono text-xs">
            Ctrl/Cmd+K
          </kbd>{" "}
          anywhere.
        </p>
      </div>

      <Card className="grid gap-4 p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runSearch();
          }}
          className="flex flex-wrap gap-2"
        >
          <div className="relative min-w-[220px] flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-tertiary)]"
              aria-hidden="true"
            />
            <Input
              aria-label="Universal search query"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search across all authorized records..."
              className="pl-9"
            />
          </div>
          <Button type="submit" isLoading={isSearching}>
            Search
          </Button>
        </form>

        <div className="flex flex-wrap gap-1.5">
          {SEARCH_ENTITY_TYPES.map((type) => {
            const active = selectedTypes.includes(type);
            return (
              <Button
                key={type}
                type="button"
                size="sm"
                variant={active ? "primary" : "secondary"}
                aria-pressed={active}
                onClick={() => toggleType(type)}
              >
                {SEARCH_TYPE_META[type].label}
              </Button>
            );
          })}
          {selectedTypes.length > 0 ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setSelectedTypes([]);
                if (query.trim()) void runSearch(query, [], fromDate, toDate, folderId);
              }}
            >
              Clear types
            </Button>
          ) : null}
        </div>

        <div className="grid gap-3 border-t border-[var(--border)] pt-3 sm:grid-cols-3">
          <div>
            <Label htmlFor="search-from" className="text-xs">
              From date
            </Label>
            <Input
              id="search-from"
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                if (query.trim())
                  void runSearch(query, selectedTypes, e.target.value, toDate, folderId);
              }}
              className="mt-1 h-9"
            />
          </div>
          <div>
            <Label htmlFor="search-to" className="text-xs">
              To date
            </Label>
            <Input
              id="search-to"
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                if (query.trim())
                  void runSearch(query, selectedTypes, fromDate, e.target.value, folderId);
              }}
              className="mt-1 h-9"
            />
          </div>
          <div>
            <Label htmlFor="search-folder" className="text-xs">
              Folder (notes & documents)
            </Label>
            <select
              id="search-folder"
              value={folderId}
              onChange={(e) => {
                setFolderId(e.target.value);
                if (query.trim())
                  void runSearch(query, selectedTypes, fromDate, toDate, e.target.value);
              }}
              className="mt-1 flex h-9 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-xs"
            >
              <option value="">All folders</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <p className="text-[11px] text-[var(--text-tertiary)]">
          Search scope: exact, prefix, and trigram fuzzy matching. AI conversations & semantic
          vector search arrive in Phase B4; workflows & activity search arrive in Phase C2.
        </p>
      </Card>

      {error ? (
        <div
          role="alert"
          className="rounded-[var(--radius-md)] border border-[#f6c4c4] bg-[var(--danger-soft)] px-4 py-2.5 text-sm text-[var(--danger-hover)]"
        >
          {error}
        </div>
      ) : null}

      {!hasSearched ? (
        <Card className="p-8 text-center">
          <Search className="mx-auto h-8 w-8 text-[var(--text-tertiary)]" aria-hidden="true" />
          <p className="mt-2 text-sm font-medium text-[var(--text-primary)]">
            Search your connected workspace
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Private records (reminders, finance, documents) are strictly filtered to your account.
          </p>
        </Card>
      ) : results.length === 0 ? (
        <Card className="p-8 text-center">
          <p className="text-sm font-medium text-[var(--text-primary)]">
            No matching results for &ldquo;{activeQuery}&rdquo;
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Try a shorter keyword or clear type, date, or folder filters.
          </p>
        </Card>
      ) : (
        <div className="grid gap-3">
          <p className="text-xs text-[var(--text-secondary)] tabular-nums">
            {results.length} result{results.length === 1 ? "" : "s"} for &ldquo;{activeQuery}&rdquo;
          </p>
          {results.map((item) => (
            <Link key={`${item.type}-${item.id}`} href={item.href}>
              <Card className="p-4 transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-subtle)]">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="accent">{SEARCH_TYPE_META[item.type].label}</Badge>
                      <span className="font-semibold text-[var(--text-primary)]">
                        <HighlightedText text={item.title} query={activeQuery} />
                      </span>
                    </div>
                    {item.snippet ? (
                      <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
                        <HighlightedText text={item.snippet} query={activeQuery} />
                      </p>
                    ) : null}
                    <p className="mt-1.5 font-mono text-[11px] text-[var(--text-tertiary)] tabular-nums">
                      {item.source} · {item.date.slice(0, 10)}
                    </p>
                  </div>
                  <ArrowRight
                    className="mt-1 h-4 w-4 shrink-0 text-[var(--text-tertiary)]"
                    aria-hidden="true"
                  />
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
