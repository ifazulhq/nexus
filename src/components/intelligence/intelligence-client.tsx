"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Archive,
  Bot,
  Flag,
  MessageSquarePlus,
  Send,
  Square,
  ThumbsUp,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  AgentRunsPanel,
  type AgentRunDto,
  type ToolCatalogItemDto,
} from "@/components/intelligence/agent-runs-panel";
import type { AISourceChip, AIStreamEvent } from "@/lib/ai/types";

export interface ConversationSummaryDto {
  id: string;
  title: string;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessageDto {
  id: string;
  role: "USER" | "ASSISTANT" | "TOOL";
  content: string;
  provider: string | null;
  model: string | null;
  status: string;
  promptTokens: number | null;
  completionTokens: number | null;
  totalTokens: number | null;
  sources: AISourceChip[];
  feedback: string | null;
  createdAt: string;
}

export interface MemoryItemDto {
  id: string;
  type: "PROFILE" | "CONTEXT" | "EPISODIC";
  content: string;
  sourceRef: string | null;
  status: "ACTIVE" | "ARCHIVED" | "DELETED";
  hasEmbedding: boolean;
  embeddingModel: string | null;
  updatedAt: string;
}

export interface ProviderStatusDto {
  preferredProvider: string | null;
  providers: Array<{
    id: "gemini" | "openai";
    label: string;
    configured: boolean;
    chatModel: string;
    embeddingModel: string;
  }>;
}

export interface AIUsageSummaryDto {
  dailyQuota: number;
  dailyTokensUsed: number;
  dailyRemainingTokens: number;
  dailyEstimatedCostUsd: string;
  monthlyTokensUsed: number;
  monthlyEstimatedCostUsd: string;
  costDisclaimer: string;
  breakdown: Array<{
    provider: string;
    model: string;
    requests: number;
    totalTokens: number;
    estimatedCostUsd: string;
  }>;
}

export function IntelligenceClient({
  workspaceId,
  initialConversations,
  initialMemories,
  initialProviderStatus,
  initialUsage,
  initialRuns,
  toolCatalog,
}: {
  workspaceId: string;
  initialConversations: ConversationSummaryDto[];
  initialMemories: MemoryItemDto[];
  initialProviderStatus: ProviderStatusDto;
  initialUsage: AIUsageSummaryDto;
  initialRuns: AgentRunDto[];
  toolCatalog: ToolCatalogItemDto[];
}) {
  const [conversations, setConversations] = React.useState(initialConversations);
  const [pendingApprovalsCount, setPendingApprovalsCount] = React.useState(() =>
    initialRuns.reduce(
      (sum, r) =>
        sum + r.steps.filter((s) => s.approval && s.approval.decision === "PENDING").length,
      0,
    ),
  );
  const [convoSearch, setConvoSearch] = React.useState("");
  const [activeConvoId, setActiveConvoId] = React.useState<string | null>(
    initialConversations[0]?.id ?? null,
  );
  const [messages, setMessages] = React.useState<ChatMessageDto[]>([]);
  const [prompt, setPrompt] = React.useState("");
  const [isStreaming, setIsStreaming] = React.useState(false);
  const abortRef = React.useRef<AbortController | null>(null);
  const skipNextLoadIdRef = React.useRef<string | null>(null);
  const [deleteConvoTarget, setDeleteConvoTarget] = React.useState<ConversationSummaryDto | null>(
    null,
  );

  const [memories, setMemories] = React.useState(initialMemories);
  const [memType, setMemType] = React.useState<"PROFILE" | "CONTEXT" | "EPISODIC">("CONTEXT");
  const [memContent, setMemContent] = React.useState("");
  const [deleteMemTarget, setDeleteMemTarget] = React.useState<MemoryItemDto | null>(null);

  const [usage, setUsage] = React.useState(initialUsage);
  const [error, setError] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState<string | null>(null);

  const anyProviderConfigured = initialProviderStatus.providers.some((p) => p.configured);

  const loadConversation = React.useCallback(
    async (id: string) => {
      const res = await fetch(
        `/api/ai/conversations/${id}?workspaceId=${encodeURIComponent(workspaceId)}`,
      );
      if (res.ok) {
        const json = await res.json();
        setMessages((json.data?.messages ?? []) as ChatMessageDto[]);
      }
    },
    [workspaceId],
  );

  React.useEffect(() => {
    if (!activeConvoId) {
      setMessages([]);
      return;
    }
    if (skipNextLoadIdRef.current === activeConvoId) {
      skipNextLoadIdRef.current = null;
      return;
    }
    void loadConversation(activeConvoId);
  }, [activeConvoId, loadConversation]);

  async function refreshSideData() {
    const params = new URLSearchParams({ workspaceId });
    if (convoSearch.trim()) params.set("q", convoSearch.trim());
    const [cRes, mRes, uRes] = await Promise.all([
      fetch(`/api/ai/conversations?${params.toString()}`),
      fetch(`/api/ai/memories?workspaceId=${encodeURIComponent(workspaceId)}`),
      fetch(`/api/ai/usage?workspaceId=${encodeURIComponent(workspaceId)}`),
    ]);
    if (cRes.ok) {
      const json = await cRes.json();
      setConversations(json.data.items as ConversationSummaryDto[]);
    }
    if (mRes.ok) {
      const json = await mRes.json();
      setMemories(json.data.items as MemoryItemDto[]);
    }
    if (uRes.ok) {
      const json = await uRes.json();
      setUsage(json.data as AIUsageSummaryDto);
    }
  }

  async function handleNewConversation(): Promise<string | null> {
    setError(null);
    const res = await fetch("/api/ai/conversations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ workspaceId }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json?.error?.message ?? "Unable to create conversation.");
      return null;
    }
    const created = json.data as ConversationSummaryDto;
    setConversations((prev) => [created, ...prev]);
    skipNextLoadIdRef.current = created.id;
    setActiveConvoId(created.id);
    setMessages([]);
    return created.id;
  }

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    const text = prompt.trim();
    if (!text || isStreaming) return;
    setError(null);
    setStatus(null);

    let targetId = activeConvoId;
    if (!targetId) {
      targetId = await handleNewConversation();
      if (!targetId) return;
    }

    const tempUserId = `tmp-u-${Date.now()}`;
    const tempAssistantId = `tmp-a-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      {
        id: tempUserId,
        role: "USER",
        content: text,
        provider: null,
        model: null,
        status: "COMPLETED",
        promptTokens: null,
        completionTokens: null,
        totalTokens: null,
        sources: [],
        feedback: null,
        createdAt: new Date().toISOString(),
      },
      {
        id: tempAssistantId,
        role: "ASSISTANT",
        content: "",
        provider: null,
        model: null,
        status: "STREAMING",
        promptTokens: null,
        completionTokens: null,
        totalTokens: null,
        sources: [],
        feedback: null,
        createdAt: new Date().toISOString(),
      },
    ]);
    setPrompt("");
    setIsStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch(`/api/ai/conversations/${targetId}/messages`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ workspaceId, content: text }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        const json = await res.json().catch(() => ({}));
        setError(json?.error?.message ?? "Failed to send message.");
        setMessages((prev) => prev.filter((m) => m.id !== tempAssistantId));
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split("\n\n");
        buffer = frames.pop() ?? "";

        for (const frame of frames) {
          const line = frame.trim();
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload) continue;
          const ev = JSON.parse(payload) as AIStreamEvent;

          if (ev.type === "message_start") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAssistantId
                  ? { ...m, sources: ev.sources, provider: ev.provider, model: ev.model }
                  : m,
              ),
            );
          } else if (ev.type === "text_delta") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAssistantId ? { ...m, content: m.content + ev.delta } : m,
              ),
            );
          } else if (ev.type === "message_completed") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAssistantId
                  ? {
                      ...m,
                      id: ev.messageId,
                      status: ev.status,
                      provider: ev.provider,
                      model: ev.model,
                      sources: ev.sources,
                      totalTokens: ev.usage?.totalTokens ?? null,
                    }
                  : m,
              ),
            );
          } else if (ev.type === "stream_error") {
            setError(ev.message);
          }
        }
      }
      setIsStreaming(false);
      abortRef.current = null;
      await refreshSideData();
    } catch (err) {
      if ((err as { name?: string })?.name !== "AbortError") {
        setError("Stream interrupted. Please try again.");
      }
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
    }
  }

  async function handleFeedback(messageId: string, feedback: "helpful" | "incorrect") {
    const res = await fetch(`/api/ai/messages/${messageId}/feedback`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ workspaceId, feedback }),
    });
    if (res.ok) {
      setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, feedback } : m)));
      setStatus(feedback === "helpful" ? "Marked helpful." : "Reported incorrect response.");
    }
  }

  async function confirmDeleteConvo() {
    if (!deleteConvoTarget) return;
    const res = await fetch(
      `/api/ai/conversations/${deleteConvoTarget.id}?workspaceId=${encodeURIComponent(workspaceId)}`,
      { method: "DELETE" },
    );
    if (res.ok) {
      setConversations((prev) => prev.filter((c) => c.id !== deleteConvoTarget.id));
      if (activeConvoId === deleteConvoTarget.id) {
        setActiveConvoId(null);
        setMessages([]);
      }
      setDeleteConvoTarget(null);
      setStatus("Conversation deleted.");
    }
  }

  async function handleAddMemory(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setStatus(null);
    const res = await fetch("/api/ai/memories", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ workspaceId, type: memType, content: memContent }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json?.error?.message ?? "Unable to save memory.");
      return;
    }
    setMemContent("");
    setStatus("Explicit memory saved.");
    await refreshSideData();
  }

  async function handleArchiveMemory(memId: string, archive: boolean) {
    const res = await fetch(`/api/ai/memories/${memId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: archive ? "ARCHIVED" : "ACTIVE" }),
    });
    if (res.ok) {
      setStatus(
        archive ? "Memory archived and embedding removed." : "Memory restored to active status.",
      );
      await refreshSideData();
    }
  }

  async function confirmDeleteMemory() {
    if (!deleteMemTarget) return;
    const res = await fetch(`/api/ai/memories/${deleteMemTarget.id}`, { method: "DELETE" });
    if (res.ok) {
      setDeleteMemTarget(null);
      setStatus("Memory and associated embedding permanently deleted.");
      await refreshSideData();
    }
  }

  const quotaPct =
    usage.dailyQuota > 0
      ? Math.min(100, Math.round((usage.dailyTokensUsed / usage.dailyQuota) * 100))
      : 0;

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            Intelligence
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Access-filtered RAG chat, explicit memory controls, and transparent token usage.
          </p>
        </div>
        <StatusBadge
          tone={anyProviderConfigured ? "healthy" : "neutral"}
          label={anyProviderConfigured ? "AI provider configured" : "AI provider not configured"}
        />
      </div>

      {!anyProviderConfigured ? (
        <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs text-[var(--text-secondary)]">
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]"
            aria-hidden="true"
          />
          <p>
            <strong className="text-[var(--text-primary)]">No AI API key configured.</strong> Add{" "}
            <code className="font-mono">GEMINI_API_KEY</code> or{" "}
            <code className="font-mono">OPENAI_API_KEY</code> in{" "}
            <code className="font-mono">.env</code> to enable live generation and pgvector
            embeddings. Retrieval chips, memory controls, and all core NEXUS modules continue
            working normally.
          </p>
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="rounded-[var(--radius-md)] border border-[#f6c4c4] bg-[var(--danger-soft)] px-4 py-2.5 text-sm text-[var(--danger-hover)]"
        >
          {error}
        </div>
      ) : null}
      {status ? (
        <div
          role="status"
          className="rounded-[var(--radius-md)] border border-[#b8efe2] bg-[var(--success-soft)] px-4 py-2 text-sm text-[var(--success-text)]"
        >
          {status}
        </div>
      ) : null}

      <Tabs defaultValue="chat">
        <TabsList>
          <TabsTrigger value="chat">Chat</TabsTrigger>
          <TabsTrigger value="plans">
            Plans & Approvals
            {pendingApprovalsCount > 0 ? ` (${pendingApprovalsCount})` : ""}
          </TabsTrigger>
          <TabsTrigger value="memory">Memory ({memories.length})</TabsTrigger>
          <TabsTrigger value="usage">Providers & Usage</TabsTrigger>
        </TabsList>

        <TabsContent value="chat">
          <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
            {/* Conversations sidebar */}
            <Card className="flex flex-col gap-3 p-3">
              <Button type="button" size="sm" onClick={handleNewConversation}>
                <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
                New chat
              </Button>
              <Input
                aria-label="Search conversations"
                placeholder="Filter history..."
                value={convoSearch}
                onChange={(e) => setConvoSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void refreshSideData();
                }}
                className="h-8 text-xs"
              />
              <ul className="grid max-h-[420px] gap-1 overflow-y-auto">
                {conversations.length === 0 ? (
                  <li className="px-2 py-4 text-center text-xs text-[var(--text-tertiary)]">
                    No conversations yet.
                  </li>
                ) : (
                  conversations.map((c) => (
                    <li
                      key={c.id}
                      className={`flex items-center justify-between gap-1 rounded-[var(--radius-md)] px-2 py-1.5 text-xs ${
                        activeConvoId === c.id
                          ? "bg-[var(--accent-soft)] text-[var(--accent-hover)]"
                          : "text-[var(--text-primary)] hover:bg-[var(--surface-subtle)]"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setActiveConvoId(c.id)}
                        className="min-w-0 flex-1 truncate text-left font-medium"
                      >
                        {c.title}
                      </button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Delete conversation ${c.title}`}
                        onClick={() => setDeleteConvoTarget(c)}
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                      </Button>
                    </li>
                  ))
                )}
              </ul>
            </Card>

            {/* Stream pane */}
            <Card className="flex min-h-[480px] flex-col">
              <div className="flex-1 space-y-4 overflow-y-auto p-4">
                {messages.length === 0 ? (
                  <div className="py-12 text-center">
                    <Bot className="mx-auto h-8 w-8 text-[var(--ai-accent)]" aria-hidden="true" />
                    <p className="mt-2 text-sm font-medium text-[var(--text-primary)]">
                      Ask across your authorized workspace
                    </p>
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">
                      Every query runs pre-display access filtering and attaches source chips for
                      verified transparency.
                    </p>
                  </div>
                ) : (
                  messages.map((m) => (
                    <div
                      key={m.id}
                      className={`rounded-[var(--radius-lg)] border p-3.5 text-sm ${
                        m.role === "USER"
                          ? "ml-auto max-w-[85%] border-[var(--border-strong)] bg-[var(--surface-subtle)]"
                          : "max-w-[92%] border-[#ddd6fe] bg-[#f8f7ff]"
                      }`}
                    >
                      <div className="mb-1.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                        <span className="font-semibold text-[var(--text-primary)]">
                          {m.role === "USER" ? "You" : "NEXUS AI"}
                        </span>
                        {m.role === "ASSISTANT" ? (
                          <Badge variant="neutral" className="px-1.5 py-0 text-[10px]">
                            {m.status}
                            {m.model ? ` · ${m.model}` : ""}
                          </Badge>
                        ) : null}
                      </div>
                      <p className="whitespace-pre-wrap text-[var(--text-primary)]">
                        {m.content || (m.status === "STREAMING" ? "Retrieving context…" : "")}
                      </p>

                      {m.sources && m.sources.length > 0 ? (
                        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[var(--border)] pt-2">
                          <span className="text-[11px] text-[var(--text-tertiary)]">Sources:</span>
                          {m.sources.map((src) => (
                            <Link
                              key={`${src.type}-${src.id}`}
                              href={src.href}
                              className="inline-flex items-center rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-solid)] hover:border-[var(--accent-solid)]"
                            >
                              {src.type}: {src.title}
                            </Link>
                          ))}
                        </div>
                      ) : null}

                      {m.role === "ASSISTANT" &&
                      m.status !== "STREAMING" &&
                      !m.id.startsWith("tmp-") ? (
                        <div className="mt-2 flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant={m.feedback === "helpful" ? "secondary" : "ghost"}
                            size="sm"
                            className="h-7 px-2 text-xs"
                            onClick={() => handleFeedback(m.id, "helpful")}
                          >
                            <ThumbsUp className="h-3 w-3" aria-hidden="true" />
                            Helpful
                          </Button>
                          <Button
                            type="button"
                            variant={m.feedback === "incorrect" ? "secondary" : "ghost"}
                            size="sm"
                            className="h-7 px-2 text-xs"
                            onClick={() => handleFeedback(m.id, "incorrect")}
                          >
                            <Flag className="h-3 w-3" aria-hidden="true" />
                            Report incorrect
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={handleSendMessage}
                className="flex items-end gap-2 border-t border-[var(--border)] p-3"
              >
                <Textarea
                  aria-label="Message NEXUS Intelligence"
                  rows={2}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void handleSendMessage(e);
                    }
                  }}
                  placeholder="Ask about your tasks, schedule, notes, documents, or recorded finances..."
                  className="min-h-[56px] flex-1 resize-none"
                />
                {isStreaming ? (
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    onClick={() => abortRef.current?.abort()}
                  >
                    <Square className="h-3.5 w-3.5" aria-hidden="true" />
                    Stop
                  </Button>
                ) : (
                  <Button type="submit" size="sm" disabled={!prompt.trim()}>
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    Send
                  </Button>
                )}
              </form>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="memory" className="grid gap-5">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Add explicit AI memory</CardTitle>
              <CardDescription>
                NEXUS never silently saves sensitive traits, passwords, API keys, or card numbers to
                memory. Deleting or archiving removes vector embeddings immediately.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleAddMemory} className="grid gap-3">
                <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
                  <div>
                    <Label htmlFor="mem-type">Category</Label>
                    <select
                      id="mem-type"
                      value={memType}
                      onChange={(e) => setMemType(e.target.value as typeof memType)}
                      className="mt-1 flex h-10 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm"
                    >
                      <option value="PROFILE">Profile preference</option>
                      <option value="CONTEXT">Active context</option>
                      <option value="EPISODIC">Episodic summary</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="mem-content">Memory statement</Label>
                    <Input
                      id="mem-content"
                      required
                      value={memContent}
                      onChange={(e) => setMemContent(e.target.value)}
                      placeholder="e.g. Prefer morning deep-work blocks before 11:00 AM"
                      className="mt-1"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <Button type="submit" size="sm">
                    Save memory
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          {memories.length === 0 ? (
            <Card className="p-6 text-sm text-[var(--text-secondary)]">
              No saved memories yet. Only memories you explicitly approve are stored here.
            </Card>
          ) : (
            <div className="grid gap-3">
              {memories.map((mem) => (
                <Card key={mem.id} className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="neutral">{mem.type}</Badge>
                        <StatusBadge
                          tone={mem.status === "ACTIVE" ? "healthy" : "neutral"}
                          label={mem.status}
                        />
                        {mem.hasEmbedding ? <Badge variant="accent">Vector indexed</Badge> : null}
                      </div>
                      <p className="mt-2 text-sm text-[var(--text-primary)]">{mem.content}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => handleArchiveMemory(mem.id, mem.status === "ACTIVE")}
                      >
                        <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                        {mem.status === "ACTIVE" ? "Archive" : "Restore"}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Delete memory ${mem.id}`}
                        onClick={() => setDeleteMemTarget(mem)}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="usage" className="grid gap-5">
          <div className="grid gap-4 md:grid-cols-2">
            {initialProviderStatus.providers.map((p) => (
              <Card key={p.id}>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-base">{p.label}</CardTitle>
                    <StatusBadge
                      tone={p.configured ? "healthy" : "neutral"}
                      label={p.configured ? "Configured" : "Not configured"}
                    />
                  </div>
                  <CardDescription className="font-mono text-xs">
                    Chat: {p.chatModel} · Embeddings: {p.embeddingModel}
                  </CardDescription>
                </CardHeader>
              </Card>
            ))}
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Token quota & estimated usage</CardTitle>
              <CardDescription className="text-xs">{usage.costDisclaimer}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4">
              <div>
                <div className="mb-1 flex justify-between text-xs tabular-nums">
                  <span>Daily usage (resets 00:00 UTC)</span>
                  <span className="font-mono font-semibold">
                    {usage.dailyTokensUsed.toLocaleString()} / {usage.dailyQuota.toLocaleString()}{" "}
                    tokens ({quotaPct}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                  <div
                    className="h-full rounded-full bg-[var(--accent-solid)]"
                    style={{ width: `${quotaPct}%` }}
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-3">
                  <p className="text-xs text-[var(--text-secondary)]">Monthly tokens</p>
                  <p className="mt-1 text-xl font-semibold tabular-nums">
                    {usage.monthlyTokensUsed.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-3">
                  <p className="text-xs text-[var(--text-secondary)]">Estimated monthly cost</p>
                  <p className="mt-1 text-xl font-semibold font-mono tabular-nums">
                    ${usage.monthlyEstimatedCostUsd}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="plans">
          <AgentRunsPanel
            workspaceId={workspaceId}
            initialRuns={initialRuns}
            toolCatalog={toolCatalog}
            onPendingCountChange={setPendingApprovalsCount}
          />
        </TabsContent>
      </Tabs>

      <ConfirmDialog
        open={Boolean(deleteConvoTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteConvoTarget(null);
        }}
        title="Delete conversation?"
        description="This permanently removes this conversation and all its messages."
        confirmLabel="Delete"
        destructive
        onConfirm={confirmDeleteConvo}
      />

      <ConfirmDialog
        open={Boolean(deleteMemTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteMemTarget(null);
        }}
        title="Delete memory permanently?"
        description="Deleting this memory also removes its associated pgvector embedding immediately."
        confirmLabel="Delete memory"
        destructive
        onConfirm={confirmDeleteMemory}
      />
    </div>
  );
}
