"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Mic, MicOff, Square, Trash2, Volume2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";
import { VOICE_LANGUAGES } from "@/domains/voice/schemas";

interface TranscriptDto {
  id: string;
  language: string;
  transcript: string;
  source: string;
  detectedIntent: string | null;
  targetPath: string | null;
  riskLevel: "LOW" | "MEDIUM" | "HIGH";
  requiresApproval: boolean;
  approvalHash: string | null;
  status: "RECORDED" | "AWAITING_APPROVAL" | "CONFIRMED" | "DISMISSED";
  confirmedAt: string | null;
  createdAt: string;
}

interface VoiceSnapshotDto {
  transcripts: TranscriptDto[];
  disclosure: string;
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

function statusTone(status: TranscriptDto["status"]): StatusTone {
  if (status === "AWAITING_APPROVAL") return "warning";
  if (status === "CONFIRMED") return "healthy";
  if (status === "DISMISSED") return "error";
  return "neutral";
}

export function VoiceClient({
  workspaceId,
  initialData,
}: {
  workspaceId: string;
  initialData: VoiceSnapshotDto;
}) {
  const [data, setData] = React.useState<VoiceSnapshotDto>(initialData);
  const [language, setLanguage] = React.useState("en-US");
  const [textInput, setTextInput] = React.useState("");
  const [listening, setListening] = React.useState(false);
  const [speaking, setSpeaking] = React.useState(false);
  const [speechError, setSpeechError] = React.useState<string | null>(null);
  const [banner, setBanner] = React.useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = React.useState(false);
  const recognitionRef = React.useRef<BrowserSpeechRecognition | null>(null);

  async function readError(res: Response): Promise<string> {
    const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    return body?.error?.message ?? `Request failed (${res.status}).`;
  }

  async function refresh() {
    const res = await fetch(`/api/voice?workspaceId=${encodeURIComponent(workspaceId)}`);
    if (res.ok) {
      setData(((await res.json()) as { data: VoiceSnapshotDto }).data);
    }
  }

  async function submitTranscript(transcript: string, source: "web_speech" | "manual_input") {
    if (!transcript.trim()) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/voice/transcripts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          language,
          transcript: transcript.trim(),
          source,
        }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      const created = ((await res.json()) as { data: TranscriptDto & { reason?: string } }).data;
      await refresh();
      setTextInput("");
      setBanner({
        tone: created.requiresApproval ? "err" : "ok",
        text: created.reason ?? "Transcript recorded.",
      });
    } finally {
      setBusy(false);
    }
  }

  function startListening() {
    setSpeechError(null);
    const w = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) {
      setSpeechError(
        "Browser Web Speech API is unavailable here. Use the typed command fallback below.",
      );
      return;
    }

    const rec = new Ctor();
    rec.lang = language;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      const result = event.results?.[0]?.[0]?.transcript;
      if (result) {
        setTextInput(result);
        void submitTranscript(result, "web_speech");
      }
    };
    rec.onerror = (event) => {
      setSpeechError(
        event.error === "not-allowed"
          ? "Microphone permission denied. Allow microphone access in browser settings."
          : `Speech capture feedback: ${event.error}.`,
      );
      setListening(false);
    };
    rec.onend = () => {
      setListening(false);
    };

    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  }

  function stopListening() {
    recognitionRef.current?.stop();
    setListening(false);
  }

  function speakText(text: string) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setSpeechError("Text-to-speech is unavailable in this browser.");
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = language;
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utter);
  }

  function stopSpeaking() {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
  }

  async function handleResolve(item: TranscriptDto, decision: "confirm" | "dismiss") {
    if (!item.approvalHash) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/voice/transcripts/${item.id}/confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          approvalHash: item.approvalHash,
          decision,
        }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      const out = ((await res.json()) as { data: { note: string } }).data;
      await refresh();
      setBanner({ tone: "ok", text: out.note });
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id: string) {
    const res = await fetch(
      `/api/voice/transcripts/${id}?workspaceId=${encodeURIComponent(workspaceId)}`,
      { method: "DELETE" },
    );
    if (!res.ok) {
      setBanner({ tone: "err", text: await readError(res) });
      return;
    }
    await refresh();
    setBanner({ tone: "ok", text: "Transcript deleted." });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Voice
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Push-to-talk speech-to-text, interruptible read-aloud, safe navigation, and
            approval-gated commands.
          </p>
        </div>
        <div aria-live="polite">
          {listening ? (
            <span className="inline-flex items-center gap-2 rounded-full border border-red-300 bg-red-50 px-3 py-1 text-xs font-medium text-red-700">
              <span className="h-2 w-2 animate-pulse rounded-full bg-red-600" aria-hidden="true" />
              Listening — microphone active
            </span>
          ) : (
            <StatusBadge tone="neutral" label="Idle — microphone off" />
          )}
        </div>
      </div>

      <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs text-[var(--text-secondary)]">
        <strong className="text-[var(--text-primary)]">Privacy & retention disclosure:</strong>{" "}
        {data.disclosure}
      </div>

      {speechError ? (
        <div
          role="alert"
          className="rounded-[var(--radius-md)] border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800"
        >
          {speechError}
        </div>
      ) : null}

      {banner ? (
        <div
          role={banner.tone === "err" ? "alert" : "status"}
          className={
            banner.tone === "err"
              ? "rounded-[var(--radius-md)] border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700"
              : "rounded-[var(--radius-md)] border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800"
          }
        >
          {banner.text}
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Push-to-talk & command console</CardTitle>
          <CardDescription>
            Explicit microphone start/stop controls plus typed fallback when Web Speech is absent.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label htmlFor="voice-lang">Language</Label>
              <select
                id="voice-lang"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="h-9 min-w-[160px] rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-sm text-[var(--text-primary)]"
              >
                {VOICE_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </div>
            {listening ? (
              <Button type="button" variant="destructive" onClick={stopListening}>
                <MicOff className="h-4 w-4" aria-hidden="true" />
                Stop listening
              </Button>
            ) : (
              <Button type="button" onClick={startListening}>
                <Mic className="h-4 w-4" aria-hidden="true" />
                Start listening
              </Button>
            )}
            {speaking ? (
              <Button type="button" variant="secondary" onClick={stopSpeaking}>
                <Square className="h-3.5 w-3.5" aria-hidden="true" />
                Stop speaking
              </Button>
            ) : (
              <Button
                type="button"
                variant="secondary"
                disabled={!data.transcripts[0]}
                onClick={() => data.transcripts[0] && speakText(data.transcripts[0].transcript)}
              >
                <Volume2 className="h-4 w-4" aria-hidden="true" />
                Read latest
              </Button>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitTranscript(textInput, "manual_input");
            }}
            className="flex flex-wrap gap-2"
          >
            <Input
              aria-label="Voice transcript fallback"
              className="min-w-[200px] flex-1"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder='Try "open finance" or "send email to Alex"'
            />
            <Button type="submit" disabled={busy}>
              Process command
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Transcripts & approval queue ({data.transcripts.length})
          </CardTitle>
          <CardDescription>
            Strictly private to your account. Delete individual transcripts at any time.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {data.transcripts.map((t) => (
            <div
              key={t.id}
              role="article"
              aria-label={t.transcript}
              className="space-y-2 rounded-[var(--radius-sm)] border border-[var(--border)] p-3 text-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="font-medium text-[var(--text-primary)]">{t.transcript}</p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="neutral">{t.language}</Badge>
                  <Badge variant="neutral">{t.source}</Badge>
                  <StatusBadge tone={statusTone(t.status)} label={t.status} />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
                <span>Intent: {t.detectedIntent ?? "none"}</span>
                <span>· Risk: {t.riskLevel}</span>
                {t.approvalHash ? (
                  <span className="font-mono">· Hash: {t.approvalHash.slice(0, 12)}…</span>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {t.targetPath ? (
                  <Button asChild variant="secondary" size="sm">
                    <Link href={t.targetPath}>
                      Open {t.targetPath}
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </Button>
                ) : null}
                {t.status === "AWAITING_APPROVAL" ? (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      disabled={busy}
                      onClick={() => handleResolve(t, "confirm")}
                    >
                      Approve
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={busy}
                      onClick={() => handleResolve(t, "dismiss")}
                    >
                      Dismiss
                    </Button>
                  </>
                ) : null}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Delete transcript ${t.id}`}
                  onClick={() => handleDelete(t.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Delete
                </Button>
              </div>
            </div>
          ))}
          {data.transcripts.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">No transcripts recorded yet.</p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
