"use client";

import { fetchServerSentEvents, useChat, type UIMessage } from "@tanstack/ai-react";
import { ArrowUp, Bot, ListTree, Sparkles, Square, Tags, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/feedback";
import { toolVerb } from "@/lib/ai/chat/tool-labels";
import type { JobKind } from "@/lib/ai/jobs/types";
import { cn } from "@/lib/utils";

/**
 * Vault chat.
 *
 * TanStack AI's `useChat` drives an AG-UI stream: text arrives token by token,
 * and each tool call shows up as its own part while it runs, which is what makes
 * a 4s model turn feel like progress instead of a hang.
 *
 * The panel stays mounted while closed so a conversation survives a close/open
 * (and so a running turn is not aborted by dismissing the drawer).
 */

const connection = fetchServerSentEvents("/api/ai/chat");

/**
 * The transport reports bare HTTP failures (`HTTP error! status: 429`), which
 * tells a user nothing about the hourly chat quota. Translate the ones our
 * routes can produce and pass anything else through untouched.
 */
function describeChatError(error: Error | undefined): string | null {
  if (!error) return null;

  const message = error.message ?? "";
  if (message.includes("429"))
    return "You've used all your chat turns for this hour. Try again in a little while.";
  if (message.includes("401")) return "Your session expired. Sign in again to keep chatting.";
  if (message.includes("404")) return "Chat is turned off on this deployment.";
  if (message.includes("502")) return "The assistant is unavailable right now. Try again.";
  if (/abort/i.test(message)) return null; // pressing Stop is not an error
  return message.length > 0 ? message : "The assistant stopped unexpectedly.";
}

const SUGGESTIONS = [
  "What did I save about pricing recently?",
  "Which folders are getting stale?",
  "Summarize my AI/ML folder in 3 bullets",
  "Find bookmarks about cold email that I haven't read",
];

export interface ChatPanelProps {
  open: boolean;
  onClose: () => void;
  threadId: string;
  /** Starts a durable background job (auto-sort / auto-tag). */
  onStartJob: (kind: JobKind, scope: "inbox" | "selection") => void;
  hasSelection: boolean;
  /** Called after a turn finishes, because tools may have changed the vault. */
  onVaultChanged: () => void;
}

export function ChatPanel({
  open,
  onClose,
  threadId,
  onStartJob,
  hasSelection,
  onVaultChanged,
}: ChatPanelProps) {
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const handleFinish = useCallback(() => {
    onVaultChanged();
  }, [onVaultChanged]);

  const { messages, sendMessage, status, stop, error } = useChat({
    connection,
    threadId,
    onFinish: handleFinish,
  });

  const busy = status === "submitted" || status === "streaming";
  const errorText = describeChatError(error);

  // Follow the stream, but only while the reader is already near the bottom.
  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    const nearBottom = node.scrollHeight - node.scrollTop - node.clientHeight < 160;
    if (nearBottom) node.scrollTop = node.scrollHeight;
  }, [messages]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const submit = useCallback(() => {
    const text = input.trim();
    if (!text || busy) return;
    setInput("");
    void sendMessage(text);
  }, [busy, input, sendMessage]);

  return (
    <>
      {open ? (
        <button
          type="button"
          aria-label="Close chat backdrop"
          onClick={onClose}
          className="fixed inset-0 z-40 bg-black/20 backdrop-blur-[1px] lg:hidden"
        />
      ) : null}

      <aside
        aria-label="Vault chat"
        aria-hidden={!open}
        className={cn(
          "fixed inset-y-0 right-0 z-[45] flex w-[min(94vw,26rem)] flex-col border-l bg-[var(--surface)] shadow-2xl",
          "transition-transform duration-200 ease-out motion-reduce:transition-none",
          open ? "translate-x-0" : "pointer-events-none translate-x-full",
        )}
      >
        <header className="flex items-center gap-2 border-b px-3 py-2.5">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand)]">
            <Bot className="h-3.5 w-3.5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-semibold leading-tight">Vault chat</p>
            <p className="truncate text-[10px] text-[var(--muted)]">
              Tools over your own bookmarks · answers can be wrong
            </p>
          </div>
          <Button size="icon-sm" variant="ghost" onClick={onClose} aria-label="Close chat">
            <X className="h-3.5 w-3.5" aria-hidden />
          </Button>
        </header>

        <div className="flex gap-1.5 border-b px-3 py-2">
          <Button
            size="sm"
            variant="secondary"
            className="flex-1"
            onClick={() => onStartJob("auto-tag", hasSelection ? "selection" : "inbox")}
          >
            <Tags className="h-3 w-3" aria-hidden />
            Auto-tag {hasSelection ? "selection" : "inbox"}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            className="flex-1"
            onClick={() => onStartJob("auto-sort", hasSelection ? "selection" : "inbox")}
          >
            <ListTree className="h-3 w-3" aria-hidden />
            Auto-sort {hasSelection ? "selection" : "inbox"}
          </Button>
        </div>

        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
          {messages.length === 0 ? (
            <div className="flex h-full flex-col justify-center gap-3">
              <div className="flex items-center gap-2 text-[var(--muted)]">
                <Sparkles className="h-4 w-4" aria-hidden />
                <p className="text-[11px]">Ask about anything you have saved.</p>
              </div>
              <div className="flex flex-col gap-1.5">
                {SUGGESTIONS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => {
                      setInput("");
                      void sendMessage(suggestion);
                    }}
                    className="rounded-lg border bg-[var(--surface-alt)] px-2.5 py-2 text-left text-[11.5px] leading-snug transition-colors hover:border-[var(--brand)]"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {messages.map((message) => (
                <Message key={message.id} message={message} />
              ))}
              {busy && messages[messages.length - 1]?.role === "user" ? (
                <div className="flex items-center gap-1.5 text-[11px] text-[var(--muted)]">
                  <Spinner className="h-3 w-3" />
                  Reading your vault…
                </div>
              ) : null}
            </div>
          )}
        </div>

        {errorText ? (
          <p className="border-t px-3 py-1.5 text-[11px] text-[var(--danger)]">{errorText}</p>
        ) : null}

        <div className="border-t p-2.5">
          <div className="flex items-end gap-1.5 rounded-lg border bg-[var(--surface-alt)] px-2 py-1.5 focus-within:border-[var(--brand)]">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  submit();
                }
              }}
              rows={1}
              placeholder="Ask about your bookmarks…"
              aria-label="Message the vault assistant"
              className="max-h-32 min-h-6 flex-1 resize-none bg-transparent py-0.5 text-[12.5px] leading-relaxed outline-none placeholder:text-[var(--muted)]"
            />
            {busy ? (
              <Button
                size="icon-sm"
                variant="secondary"
                onClick={() => stop()}
                aria-label="Stop the assistant"
                title="Stop"
              >
                <Square className="h-3 w-3 fill-current" aria-hidden />
              </Button>
            ) : (
              <Button
                size="icon-sm"
                variant="primary"
                onClick={submit}
                disabled={input.trim().length === 0}
                aria-label="Send message"
              >
                <ArrowUp className="h-3 w-3" aria-hidden />
              </Button>
            )}
          </div>
          <p className="mt-1 px-0.5 text-[10px] text-[var(--muted)]">
            Enter to send · Shift+Enter for a new line
          </p>
        </div>
      </aside>
    </>
  );
}

function Message({ message }: { message: UIMessage }) {
  const isUser = message.role === "user";

  if (isUser) {
    const text = message.parts
      .map((part) => (part.type === "text" ? part.content : ""))
      .join("")
      .trim();

    return (
      <div className="flex justify-end">
        <p className="max-w-[85%] whitespace-pre-wrap rounded-lg rounded-br-sm bg-[var(--brand)] px-2.5 py-1.5 text-[12.5px] leading-relaxed text-[var(--brand-fg)]">
          {text}
        </p>
      </div>
    );
  }

  // A tool call is "done" once its result part has arrived in the same message.
  const completedCalls = new Set(
    message.parts
      .filter((part) => part.type === "tool-result")
      .map((part) => part.toolCallId),
  );

  return (
    <div className="space-y-1.5">
      {message.parts.map((part, index) => {
        if (part.type === "text") {
          if (!part.content.trim()) return null;
          return (
            <p key={index} className="whitespace-pre-wrap text-[12.5px] leading-relaxed">
              {part.content}
            </p>
          );
        }

        if (part.type === "thinking") {
          return (
            <details key={index} className="rounded border bg-[var(--surface-alt)] px-2 py-1">
              <summary className="cursor-pointer text-[10.5px] text-[var(--muted)]">Reasoning</summary>
              <p className="mt-1 whitespace-pre-wrap text-[11px] leading-relaxed text-[var(--muted)]">
                {part.content}
              </p>
            </details>
          );
        }

        if (part.type === "tool-call") {
          const done = completedCalls.has(part.id);
          return (
            <div
              key={part.id}
              className="flex items-center gap-1.5 rounded border bg-[var(--surface-alt)] px-2 py-1 text-[10.5px] text-[var(--muted)]"
            >
              {done ? (
                <Sparkles className="h-3 w-3 shrink-0 text-[var(--brand)]" aria-hidden />
              ) : (
                <Spinner className="h-3 w-3 shrink-0" />
              )}
              <span className="truncate">{toolVerb(part.name)}</span>
            </div>
          );
        }

        return null;
      })}
    </div>
  );
}
