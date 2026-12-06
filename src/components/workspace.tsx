"use client";

import {
  Bot,
  ChevronDown,
  CreditCard,
  FileText,
  Inbox,
  Layers,
  Link2,
  Menu,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccountSwitcher } from "@/components/sidebar/account-switcher";
import { FolderTree } from "@/components/sidebar/folder-tree";
import { SmartViews } from "@/components/sidebar/smart-views";
import { TagManager } from "@/components/sidebar/tag-manager";
import { BookmarkCard } from "@/components/bookmark-card";
import { BulkActionBar, type ExportFormat } from "@/components/bulk-action-bar";
import { CommandPalette } from "@/components/command-palette";
import { ConnectXDialog } from "@/components/connect-x-dialog";
import { DetailPanel } from "@/components/detail-panel";
import { BriefPanel } from "@/components/brief-panel";
import { ChatPanel } from "@/components/ai/chat-panel";
import { JobCard } from "@/components/ai/job-card";
import { useAiJob } from "@/components/ai/use-ai-job";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState, Spinner } from "@/components/ui/feedback";
import { Input, Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { apiFetch, errorMessage, streamText } from "@/components/lib/client-api";
import { VIEW_LABELS, type ViewKey } from "@/components/lib/views";
import { EISENHOWER_LABELS } from "@/lib/types";
import type { JobKind } from "@/lib/ai/jobs/types";
import type {
  BookmarkWithRelations,
  Brief,
  EisenhowerQuadrant,
  Folder,
  Profile,
  Tag,
  XConnection,
} from "@/lib/types";
import { cn, formatDate, hostnameOf } from "@/lib/utils";

export interface WorkspaceCounts {
  views: Partial<Record<ViewKey, number>>;
}

export interface WorkspaceProps {
  profile: Profile;
  isPro: boolean;
  initialConnections: XConnection[];
  initialFolders: Folder[];
  initialTags: Tag[];
  initialBookmarks: BookmarkWithRelations[];
  initialTotal: number;
  counts: WorkspaceCounts;
  platformConfigured: boolean;
  connectedHandle: string | null;
  oauthError: string | null;
  /** FEATURES_AGENT_CHAT: when false the chat panel is neither rendered nor reachable. */
  agentChatEnabled: boolean;
}

interface BookmarkPatch {
  folderId?: string | null;
  isRead?: boolean;
  isArchived?: boolean;
  quadrant?: EisenhowerQuadrant | null;
}

interface BriefState {
  open: boolean;
  text: string;
  loading: boolean;
  saving: boolean;
  title: string;
  folderId: string | null;
  ids: string[] | null;
  count: number;
}

const EMPTY_BRIEF: BriefState = {
  open: false,
  text: "",
  loading: false,
  saving: false,
  title: "Reading brief",
  folderId: null,
  ids: null,
  count: 0,
};

/** Defensive: the API always joins tags, but a partial row must not crash the UI. */
function normalizeBookmark(row: BookmarkWithRelations): BookmarkWithRelations {
  return { ...row, tags: row.tags ?? [], connection: row.connection ?? null };
}

function patchToRow(patch: BookmarkPatch): Partial<BookmarkWithRelations> {
  return {
    ...(patch.folderId !== undefined ? { folder_id: patch.folderId } : {}),
    ...(patch.quadrant !== undefined ? { eisenhower_quadrant: patch.quadrant } : {}),
    ...(patch.isRead !== undefined ? { is_read: patch.isRead } : {}),
    ...(patch.isArchived !== undefined ? { is_archived: patch.isArchived } : {}),
  };
}

export function Workspace({
  profile,
  isPro,
  initialConnections,
  initialFolders,
  initialTags,
  initialBookmarks,
  initialTotal,
  counts,
  platformConfigured,
  connectedHandle,
  oauthError,
  agentChatEnabled,
}: WorkspaceProps) {
  const toast = useToast();

  const [connections, setConnections] = useState<XConnection[]>(initialConnections);
  const [folders, setFolders] = useState<Folder[]>(initialFolders);
  const [tags, setTags] = useState<Tag[]>(initialTags);

  const [view, setView] = useState<ViewKey>("all");
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [connectionId, setConnectionId] = useState<string | null>(null);
  const [folderId, setFolderId] = useState<string | null>(null);
  const [tagId, setTagId] = useState<string | null>(null);

  const [bookmarks, setBookmarks] = useState<BookmarkWithRelations[]>(
    initialBookmarks.map(normalizeBookmark),
  );
  const [curriculumSort, setCurriculumSort] = useState(true);
  const [total, setTotal] = useState(initialTotal);
  const [loading, setLoading] = useState(false);
  const [focused, setFocused] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);

  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [railOpen, setRailOpen] = useState(false);
  const [disconnecting, setDisconnecting] = useState<XConnection | null>(null);

  const [chatOpen, setChatOpen] = useState(false);
  const threadId = useMemo(() => `vault-${crypto.randomUUID()}`, []);
  const [brief, setBrief] = useState<BriefState>(EMPTY_BRIEF);
  const [briefs, setBriefs] = useState<Brief[]>([]);
  const [banner, setBanner] = useState<string | null>(
    connectedHandle
      ? `Connected @${connectedHandle}. Run a sync to pull your bookmarks.`
      : (oauthError ?? null),
  );

  const abortRef = useRef<AbortController | null>(null);

  // ---------------------------------------------------------------------
  // Data loading
  // ---------------------------------------------------------------------
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query), 300);
    return () => clearTimeout(timer);
  }, [query]);

  const loadBookmarks = useCallback(
    async (signal?: AbortSignal) => {
      const params = new URLSearchParams();
      if (debouncedQuery.trim()) params.set("q", debouncedQuery.trim());
      if (connectionId) params.set("connectionId", connectionId);
      if (folderId) params.set("folderId", folderId);
      if (tagId) params.set("tagId", tagId);
      params.set("view", view === "briefs" ? "all" : view);
      // AI auto-sort writes a curriculum key; folders can be read in that order.
      params.set("sort", folderId && curriculumSort ? "curriculum" : "recent");
      params.set("limit", "100");

      setLoading(true);
      try {
        const data = await apiFetch<{ bookmarks: BookmarkWithRelations[]; total: number }>(
          `/api/bookmarks?${params.toString()}`,
          { signal },
        );
        setBookmarks(data.bookmarks.map(normalizeBookmark));
        setTotal(data.total);
        setFocused(0);
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        toast.push(errorMessage(error), "error");
      } finally {
        setLoading(false);
      }
    },
    [debouncedQuery, connectionId, curriculumSort, folderId, tagId, view, toast],
  );

  useEffect(() => {
    if (view === "briefs") return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    // Defer into a microtask: state updates belong to the async callback, not the effect body.
    Promise.resolve()
      .then(() => loadBookmarks(controller.signal))
      .catch(() => undefined);
    return () => controller.abort();
  }, [loadBookmarks, view]);

  useEffect(() => {
    if (view !== "briefs") return;
    let cancelled = false;
    apiFetch<{ briefs: Brief[] }>("/api/briefs")
      .then((data) => {
        if (!cancelled) setBriefs(data.briefs);
      })
      .catch((error: unknown) => {
        if (!cancelled) toast.push(errorMessage(error), "error");
      });
    return () => {
      cancelled = true;
    };
  }, [view, toast]);

  const reloadConnections = useCallback(async () => {
    try {
      const data = await apiFetch<{ connections: XConnection[] }>("/api/x/connections");
      setConnections(data.connections);
    } catch {
      /* non-critical refresh */
    }
  }, []);

  /** Background jobs can create folders and tags, so refresh the rail after one. */
  const reloadTaxonomy = useCallback(async () => {
    try {
      const [folderData, tagData] = await Promise.all([
        apiFetch<{ folders: Folder[] }>("/api/folders"),
        apiFetch<{ tags: Tag[] }>("/api/tags"),
      ]);
      setFolders(folderData.folders);
      setTags(tagData.tags);
    } catch {
      /* non-critical refresh */
    }
  }, []);

  const aiJob = useAiJob({
    onFinished: () => {
      void reloadTaxonomy();
      void loadBookmarks();
    },
  });
  // A stable handle for callbacks that may adopt a job started elsewhere.
  const aiJobRefresh = aiJob.refresh;

  const startAutoJob = useCallback(
    (kind: JobKind, scope: "inbox" | "selection") => {
      if (scope === "selection" && selected.length > 0) {
        void aiJob.start({ kind, bookmarkIds: selected });
      } else if (folderId) {
        void aiJob.start({ kind, folderId });
      } else {
        void aiJob.start({ kind, view: "inbox" });
      }
      setChatOpen(false);
    },
    [aiJob, folderId, selected],
  );

  // ---------------------------------------------------------------------
  // Navigation helpers
  // ---------------------------------------------------------------------
  const selectView = useCallback((next: ViewKey) => {
    setView(next);
    setFolderId(null);
    setTagId(null);
    setSelected([]);
    setRailOpen(false);
  }, []);

  const selectFolder = useCallback((id: string | null) => {
    setFolderId(id);
    setView("all");
    setTagId(null);
    setSelected([]);
    setRailOpen(false);
  }, []);

  const selectTag = useCallback((id: string | null) => {
    setTagId(id);
    setView("all");
    setFolderId(null);
    setRailOpen(false);
  }, []);

  // ---------------------------------------------------------------------
  // Folder / tag / account mutations
  // ---------------------------------------------------------------------
  const createFolder = useCallback(
    async (input: { name: string; color: string; aiDescription: string | null }) => {
      try {
        const { folder } = await apiFetch<{ folder: Folder }>("/api/folders", {
          method: "POST",
          body: {
            name: input.name,
            color: input.color,
            aiDescription: input.aiDescription,
          },
        });
        setFolders((current) => [...current, folder].sort((a, b) => a.name.localeCompare(b.name)));
        toast.push(`Folder “${folder.name}” created.`, "success");
      } catch (error) {
        toast.push(errorMessage(error), "error");
        throw error;
      }
    },
    [toast],
  );

  const updateFolder = useCallback(
    async (
      id: string,
      patch: { name?: string; color?: string; aiDescription?: string | null },
    ) => {
      try {
        const { folder } = await apiFetch<{ folder: Folder }>(`/api/folders/${id}`, {
          method: "PATCH",
          body: patch,
        });
        setFolders((current) => current.map((item) => (item.id === id ? folder : item)));
      } catch (error) {
        toast.push(errorMessage(error), "error");
        throw error;
      }
    },
    [toast],
  );

  const deleteFolder = useCallback(
    async (id: string) => {
      try {
        await apiFetch<{ ok: true }>(`/api/folders/${id}`, { method: "DELETE" });
        setFolders((current) => current.filter((item) => item.id !== id && item.parent_id !== id));
        if (folderId === id) setFolderId(null);
        toast.push("Folder deleted. Its bookmarks are back in the Inbox.", "success");
        void loadBookmarks();
      } catch (error) {
        toast.push(errorMessage(error), "error");
        throw error;
      }
    },
    [folderId, loadBookmarks, toast],
  );

  const createTag = useCallback(
    async (input: { name: string; color: string }) => {
      try {
        const { tag } = await apiFetch<{ tag: Tag }>("/api/tags", {
          method: "POST",
          body: input,
        });
        setTags((current) => [...current, tag].sort((a, b) => a.name.localeCompare(b.name)));
      } catch (error) {
        toast.push(errorMessage(error), "error");
        throw error;
      }
    },
    [toast],
  );

  const renameTag = useCallback(
    async (id: string, patch: { name?: string; color?: string }) => {
      try {
        const { tag } = await apiFetch<{ tag: Tag }>(`/api/tags/${id}`, {
          method: "PATCH",
          body: patch,
        });
        setTags((current) => current.map((item) => (item.id === id ? tag : item)));
      } catch (error) {
        toast.push(errorMessage(error), "error");
        throw error;
      }
    },
    [toast],
  );

  const deleteTag = useCallback(
    async (id: string) => {
      try {
        await apiFetch<{ ok: true }>(`/api/tags/${id}`, { method: "DELETE" });
        setTags((current) => current.filter((item) => item.id !== id));
        if (tagId === id) setTagId(null);
      } catch (error) {
        toast.push(errorMessage(error), "error");
      }
    },
    [tagId, toast],
  );

  const mergeTags = useCallback(
    async (sourceTagIds: string[], targetTagId: string) => {
      try {
        const { merged } = await apiFetch<{ merged: number }>("/api/tags/merge", {
          method: "POST",
          body: { sourceTagIds, targetTagId },
        });
        setTags((current) => current.filter((tag) => !sourceTagIds.includes(tag.id)));
        toast.push(`Merged ${merged} tag link${merged === 1 ? "" : "s"}.`, "success");
        void loadBookmarks();
      } catch (error) {
        toast.push(errorMessage(error), "error");
        throw error;
      }
    },
    [loadBookmarks, toast],
  );

  const syncConnection = useCallback(
    async (id: string) => {
      setSyncingId(id);
      try {
        const { result, autoOrganizeJobId } = await apiFetch<{
          result: { inserted: number; scanned: number; stoppedReason: string };
          autoOrganizeJobId?: string | null;
        }>(`/api/x/connections/${id}/sync`, { method: "POST", body: { full: false } });

        const reason =
          result.stoppedReason === "cap_reached"
            ? " Sync hit your plan cap."
            : result.stoppedReason === "incremental_stop"
              ? " Already up to date."
              : "";
        toast.push(
          `Synced ${result.inserted} new bookmark${result.inserted === 1 ? "" : "s"}.${reason}${
            autoOrganizeJobId ? " Organizing the Inbox…" : ""
          }`,
          "success",
        );
        await reloadConnections();
        void loadBookmarks();
        // The opt-in follow-up run started on the server; pick up its card.
        if (autoOrganizeJobId) aiJobRefresh();
      } catch (error) {
        toast.push(errorMessage(error), "error");
        await reloadConnections();
      } finally {
        setSyncingId(null);
      }
    },
    [aiJobRefresh, loadBookmarks, reloadConnections, toast],
  );

  const disconnect = useCallback(async () => {
    if (!disconnecting) return;
    setBusy(true);
    try {
      await apiFetch<{ ok: true }>(`/api/x/connections/${disconnecting.id}`, { method: "DELETE" });
      setConnections((current) => current.filter((item) => item.id !== disconnecting.id));
      if (connectionId === disconnecting.id) setConnectionId(null);
      toast.push(`Disconnected @${disconnecting.x_username}.`, "success");
      setDisconnecting(null);
      void loadBookmarks();
    } catch (error) {
      toast.push(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }, [connectionId, disconnecting, loadBookmarks, toast]);

  // ---------------------------------------------------------------------
  // Bookmark mutations
  // ---------------------------------------------------------------------
  const patchBookmark = useCallback(
    async (id: string, patch: BookmarkPatch) => {
      const snapshot = bookmarks;
      setBookmarks((current) =>
        current.map((bookmark) =>
          bookmark.id === id ? { ...bookmark, ...patchToRow(patch) } : bookmark,
        ),
      );
      try {
        const { bookmark } = await apiFetch<{ bookmark: BookmarkWithRelations }>(
          `/api/bookmarks/${id}`,
          { method: "PATCH", body: patch },
        );
        setBookmarks((current) =>
          current.map((item) =>
            item.id === id
              ? {
                  ...item,
                  ...bookmark,
                  tags: bookmark.tags ?? item.tags,
                  connection: bookmark.connection ?? item.connection,
                }
              : item,
          ),
        );
      } catch (error) {
        setBookmarks(snapshot);
        toast.push(errorMessage(error), "error");
      }
    },
    [bookmarks, toast],
  );

  const toggleTagOnBookmark = useCallback(
    async (bookmarkId: string, tagIdToToggle: string) => {
      const bookmark = bookmarks.find((item) => item.id === bookmarkId);
      if (!bookmark) return;
      const has = bookmark.tags.some((tag) => tag.id === tagIdToToggle);
      setBookmarks((current) =>
        current.map((item) =>
          item.id !== bookmarkId
            ? item
            : {
                ...item,
                tags: has
                  ? item.tags.filter((tag) => tag.id !== tagIdToToggle)
                  : [...item.tags, tags.find((tag) => tag.id === tagIdToToggle)].filter(
                      (tag): tag is Tag => Boolean(tag),
                    ),
              },
        ),
      );
      try {
        await apiFetch<{ updated: number }>("/api/bookmarks/bulk", {
          method: "PATCH",
          body: has
            ? { ids: [bookmarkId], removeTagIds: [tagIdToToggle] }
            : { ids: [bookmarkId], addTagIds: [tagIdToToggle] },
        });
      } catch (error) {
        toast.push(errorMessage(error), "error");
        void loadBookmarks();
      }
    },
    [bookmarks, loadBookmarks, tags, toast],
  );

  const bulk = useCallback(
    async (body: Record<string, unknown>, message: string) => {
      if (selected.length === 0) return;
      setBusy(true);
      try {
        await apiFetch<{ updated: number }>("/api/bookmarks/bulk", {
          method: "PATCH",
          body: { ids: selected, ...body },
        });
        toast.push(message, "success");
        setSelected([]);
        void loadBookmarks();
      } catch (error) {
        toast.push(errorMessage(error), "error");
      } finally {
        setBusy(false);
      }
    },
    [loadBookmarks, selected, toast],
  );

  const startBrief = useCallback(
    async (options: { folderId?: string | null; ids?: string[] | null }) => {
      const ids = options.ids ?? null;
      const folder = options.folderId ?? null;
      const title = folder
        ? (folders.find((item) => item.id === folder)?.name ?? "Reading brief")
        : ids
          ? `${ids.length} selected bookmarks`
          : "Reading brief";

      setBrief({
        open: true,
        text: "",
        loading: true,
        saving: false,
        title,
        folderId: folder,
        ids,
        count: ids?.length ?? total,
      });
      setActiveId(null);

      try {
        let buffer = "";
        const text = await streamText(
          "/api/ai/brief",
          { folderId: folder, bookmarkIds: ids ?? undefined },
          (chunk) => {
            buffer += chunk;
            setBrief((current) => ({ ...current, text: buffer }));
          },
        );
        setBrief((current) => ({ ...current, text, loading: false }));
      } catch (error) {
        setBrief((current) => ({ ...current, loading: false }));
        toast.push(errorMessage(error), "error");
      }
    },
    [folders, total, toast],
  );

  const saveBrief = useCallback(async () => {
    setBrief((current) => ({ ...current, saving: true }));
    try {
      const { brief: saved } = await apiFetch<{ brief: Brief }>("/api/briefs", {
        method: "POST",
        body: {
          title: brief.title.trim() || "Reading brief",
          contentMd: brief.text,
          folderId: brief.folderId,
          bookmarkCount: brief.count,
        },
      });
      setBriefs((current) => [saved, ...current]);
      toast.push("Brief saved to Docs.", "success");
      setBrief((current) => ({ ...current, saving: false, open: false }));
    } catch (error) {
      toast.push(errorMessage(error), "error");
      setBrief((current) => ({ ...current, saving: false }));
    }
  }, [brief.count, brief.folderId, brief.text, brief.title, toast]);

  const deleteBrief = useCallback(
    async (id: string) => {
      try {
        await apiFetch<{ ok: true }>(`/api/briefs/${id}`, { method: "DELETE" });
        setBriefs((current) => current.filter((item) => item.id !== id));
      } catch (error) {
        toast.push(errorMessage(error), "error");
      }
    },
    [toast],
  );

  const exportSelection = useCallback(
    (format: ExportFormat) => {
      const params = new URLSearchParams({ format });
      if (selected.length > 0) params.set("ids", selected.join(","));
      else if (folderId) params.set("folderId", folderId);
      // A file response requires a real navigation, not an RSC fetch.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = `/api/bookmarks/export?${params.toString()}`;
    },
    [folderId, selected],
  );

  // ---------------------------------------------------------------------
  // Keyboard shortcuts
  // ---------------------------------------------------------------------
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen(true);
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "j" && agentChatEnabled) {
        event.preventDefault();
        setChatOpen((open) => !open);
        return;
      }

      const target = event.target as HTMLElement | null;
      const typing =
        target !== null &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (typing || paletteOpen) return;

      const current = bookmarks[focused];

      if (event.key === "j" || event.key === "ArrowDown") {
        event.preventDefault();
        setFocused((index) => Math.min(index + 1, Math.max(bookmarks.length - 1, 0)));
      } else if (event.key === "k" || event.key === "ArrowUp") {
        event.preventDefault();
        setFocused((index) => Math.max(index - 1, 0));
      } else if (event.key === "e" && current) {
        event.preventDefault();
        void patchBookmark(current.id, { isArchived: !current.is_archived });
      } else if (event.key === "Enter" && current) {
        event.preventDefault();
        setActiveId(current.id);
      } else if (/^[1-9]$/.test(event.key) && current) {
        const folder = folders[Number(event.key) - 1];
        if (!folder) return;
        event.preventDefault();
        void patchBookmark(current.id, { folderId: folder.id });
        toast.push(`Filed into ${folder.name}.`, "success");
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [agentChatEnabled, bookmarks, focused, folders, paletteOpen, patchBookmark, toast]);

  useEffect(() => {
    const id = bookmarks[focused]?.id;
    if (!id) return;
    const node = document.getElementById(`bookmark-${id}`);
    node?.scrollIntoView({ block: "nearest" });
  }, [focused, bookmarks]);

  // ---------------------------------------------------------------------
  // Derived data
  // ---------------------------------------------------------------------
  const activeBookmark = useMemo(
    () => bookmarks.find((bookmark) => bookmark.id === activeId) ?? null,
    [activeId, bookmarks],
  );

  const allSelected = bookmarks.length > 0 && selected.length === bookmarks.length;
  const activeFolder = folders.find((folder) => folder.id === folderId) ?? null;
  const activeTag = tags.find((tag) => tag.id === tagId) ?? null;
  const activeConnection = connections.find((connection) => connection.id === connectionId) ?? null;

  const groupedLinks = useMemo(() => {
    const groups = new Map<string, BookmarkWithRelations[]>();
    for (const bookmark of bookmarks) {
      for (const link of bookmark.external_urls) {
        const host = link.host ?? hostnameOf(link.url) ?? "other";
        const bucket = groups.get(host) ?? [];
        bucket.push(bookmark);
        groups.set(host, bucket);
      }
    }
    return [...groups.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [bookmarks]);

  const quadrantGroups = useMemo(() => {
    const keys = Object.keys(EISENHOWER_LABELS) as EisenhowerQuadrant[];
    return keys.map((key) => ({
      key,
      label: EISENHOWER_LABELS[key],
      items: bookmarks.filter((bookmark) => bookmark.eisenhower_quadrant === key),
    }));
  }, [bookmarks]);

  const heading = activeFolder
    ? activeFolder.name
    : activeTag
      ? `#${activeTag.name}`
      : activeConnection
        ? `@${activeConnection.x_username}`
        : VIEW_LABELS[view];

  // ---------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------
  const rail = (
    <div className="flex h-full flex-col gap-4 overflow-y-auto pb-6">
      <div className="flex items-center justify-between px-3 pt-3">
        <Link href="/dashboard" className="flex items-baseline gap-1.5">
          <span className="text-[15px] font-semibold tracking-tight">MarkVault</span>
          <span className="text-[10px] font-medium text-[var(--muted)]">
            {isPro ? "PRO" : "FREE"}
          </span>
        </Link>
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <Button
            size="icon-sm"
            variant="ghost"
            onClick={() => setRailOpen(false)}
            aria-label="Close sidebar"
            className="md:hidden"
          >
            <X className="h-3.5 w-3.5" aria-hidden />
          </Button>
        </div>
      </div>

      <AccountSwitcher
        connections={connections}
        activeConnectionId={connectionId}
        bookmarkCounts={{}}
        syncingId={syncingId}
        onSelect={setConnectionId}
        onSync={(id) => void syncConnection(id)}
        onDisconnect={(connection) => setDisconnecting(connection)}
        onConnect={() => setConnectOpen(true)}
      />

      <SmartViews activeView={view} onSelect={selectView} counts={counts.views} />

      <FolderTreeWrapper
        folders={folders}
        activeFolderId={folderId}
        onSelect={selectFolder}
        onCreate={createFolder}
        onUpdate={updateFolder}
        onDelete={deleteFolder}
      />

      <TagManager
        tags={tags}
        activeTagId={tagId}
        onSelect={selectTag}
        onCreate={createTag}
        onRename={renameTag}
        onDelete={deleteTag}
        onMerge={mergeTags}
      />

      <div className="mt-auto space-y-1 px-3 pt-4">
        <Link
          href="/settings"
          className="flex items-center gap-2 rounded-md px-2 py-1.5 text-[12px] text-[var(--muted)] hover:bg-[var(--surface-alt)] hover:text-[var(--foreground)]"
        >
          <Settings className="h-3.5 w-3.5" aria-hidden />
          AI settings
        </Link>
        <Link
          href="/billing"
          className="flex items-center gap-2 rounded-md px-2 py-1.5 text-[12px] text-[var(--muted)] hover:bg-[var(--surface-alt)] hover:text-[var(--foreground)]"
        >
          <CreditCard className="h-3.5 w-3.5" aria-hidden />
          Billing & plan
        </Link>
        <p className="px-2 text-[10px] leading-relaxed text-[var(--muted)]">
          {profile.email}
        </p>
      </div>
    </div>
  );

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[var(--background)]">
      <aside className="hidden w-[252px] shrink-0 border-r bg-[var(--surface-alt)] md:block">
        {rail}
      </aside>

      {railOpen ? (
        <div className="fixed inset-0 z-40 flex md:hidden">
          <div className="h-full w-[276px] bg-[var(--surface-alt)]">{rail}</div>
          <button
            type="button"
            aria-label="Close sidebar overlay"
            className="flex-1 bg-black/40"
            onClick={() => setRailOpen(false)}
          />
        </div>
      ) : null}

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="border-b bg-[var(--surface)] px-4 py-2.5">
          <div className="flex items-center gap-2">
            <Button
              size="icon"
              variant="ghost"
              className="md:hidden"
              onClick={() => setRailOpen(true)}
              aria-label="Open sidebar"
            >
              <Menu className="h-4 w-4" aria-hidden />
            </Button>

            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]"
                aria-hidden
              />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search your vault…  (⌘K for everything)"
                aria-label="Search bookmarks"
                className="h-8 pl-8 pr-8 text-[13px]"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--muted)] hover:text-[var(--foreground)]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden />
                </button>
              ) : null}
            </div>

            <Select
              aria-label="Filter by account"
              value={connectionId ?? ""}
              onChange={(event) => setConnectionId(event.target.value || null)}
              className="hidden sm:block"
            >
              <option value="">All accounts</option>
              {connections.map((connection) => (
                <option key={connection.id} value={connection.id}>
                  @{connection.x_username}
                </option>
              ))}
            </Select>

            <Button
              size="icon"
              variant="secondary"
              onClick={() => setPaletteOpen(true)}
              aria-label="Open command palette"
              className="hidden sm:inline-flex"
            >
              <span className="text-[10px] font-semibold">⌘K</span>
            </Button>
          </div>

          <div className="mt-2 flex items-center gap-2">
            <h1 className="truncate text-sm font-semibold tracking-tight">{heading}</h1>
            <span className="text-[11px] tabular-nums text-[var(--muted)]">
              {loading ? <Spinner /> : `${total} saved`}
            </span>
            {folderId ? (
              <button
                type="button"
                onClick={() => setFolderId(null)}
                className="rounded-full border px-1.5 py-0.5 text-[10px] text-[var(--muted)] hover:text-[var(--foreground)]"
              >
                clear folder
              </button>
            ) : null}
            {tagId ? (
              <button
                type="button"
                onClick={() => setTagId(null)}
                className="rounded-full border px-1.5 py-0.5 text-[10px] text-[var(--muted)] hover:text-[var(--foreground)]"
              >
                clear tag
              </button>
            ) : null}
            {folderId ? (
              <button
                type="button"
                onClick={() => setCurriculumSort((value) => !value)}
                aria-pressed={curriculumSort}
                title="AI auto-sort orders folders as a learning path"
                className={cn(
                  "rounded-full border px-1.5 py-0.5 text-[10px]",
                  curriculumSort
                    ? "border-[var(--brand)] text-[var(--brand)]"
                    : "text-[var(--muted)] hover:text-[var(--foreground)]",
                )}
              >
                {curriculumSort ? "curriculum order" : "recent order"}
              </button>
            ) : null}

            <div className="ml-auto flex items-center gap-1">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void loadBookmarks()}
                aria-label="Refresh bookmarks"
              >
                <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} aria-hidden />
              </Button>
              {agentChatEnabled ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setChatOpen((open) => !open)}
                  aria-pressed={chatOpen}
                  title="Chat with your vault (⌘J)"
                >
                  <Bot className="h-3.5 w-3.5" aria-hidden />
                  Chat
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void startBrief({ folderId })}
              >
                <FileText className="h-3.5 w-3.5" aria-hidden />
                Brief
              </Button>
            </div>
          </div>
        </header>

        {banner ? (
          <div className="flex items-start gap-2 border-b bg-[var(--brand-soft)] px-4 py-2 text-[12px] text-[var(--brand)]">
            <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            <p className="flex-1">{banner}</p>
            <button
              type="button"
              onClick={() => setBanner(null)}
              aria-label="Dismiss message"
              className="rounded p-0.5 hover:bg-black/5"
            >
              <X className="h-3 w-3" aria-hidden />
            </button>
          </div>
        ) : null}

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          {view === "briefs" ? (
            <div className="space-y-2">
              {briefs.length === 0 ? (
                <EmptyState
                  icon={<FileText className="h-6 w-6" aria-hidden />}
                  title="No saved briefs yet"
                  body="Generate a brief from a folder or a selection, then save it here as Markdown."
                />
              ) : (
                briefs.map((item) => (
                  <details
                    key={item.id}
                    className="group rounded-lg border bg-[var(--surface)] px-3.5 py-3"
                  >
                    <summary className="flex cursor-pointer list-none items-center gap-2">
                      <ChevronDown
                        className="h-3.5 w-3.5 text-[var(--muted)] transition-transform group-open:rotate-180"
                        aria-hidden
                      />
                      <span className="flex-1 truncate text-sm font-medium">{item.title}</span>
                      <Badge tone="neutral">{item.bookmark_count} saved</Badge>
                      <span className="text-[11px] text-[var(--muted)]">
                        {formatDate(item.created_at)}
                      </span>
                      <button
                        type="button"
                        onClick={(event) => {
                          event.preventDefault();
                          void deleteBrief(item.id);
                        }}
                        aria-label={`Delete brief ${item.title}`}
                        className="rounded p-1 text-[var(--muted)] hover:text-[var(--danger)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden />
                      </button>
                    </summary>
                    <pre className="mt-3 whitespace-pre-wrap border-t pt-3 font-sans text-[12.5px] leading-relaxed">
                      {item.content_md}
                    </pre>
                  </details>
                ))
              )}
            </div>
          ) : loading && bookmarks.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-24 text-xs text-[var(--muted)]">
              <Spinner /> Loading bookmarks…
            </div>
          ) : bookmarks.length === 0 ? (
            <EmptyState
              icon={<Inbox className="h-6 w-6" aria-hidden />}
              title={
                query
                  ? `Nothing matches “${query}”`
                  : connections.length === 0
                    ? "Connect an X account to begin"
                    : "No bookmarks here yet"
              }
              body={
                connections.length === 0
                  ? "MarkVault reads your bookmarks and archives their media. Nothing is posted."
                  : "Run a sync from the account switcher, or adjust your filters."
              }
              action={
                connections.length === 0 ? (
                  <Button variant="primary" size="sm" onClick={() => setConnectOpen(true)}>
                    <Plus className="h-3.5 w-3.5" aria-hidden />
                    Connect X account
                  </Button>
                ) : null
              }
            />
          ) : view === "links" ? (
            <div className="space-y-5">
              {groupedLinks.map(([host, items]) => (
                <section key={host} aria-label={host}>
                  <h2 className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                    <Link2 className="h-3 w-3" aria-hidden />
                    {host}
                    <span className="font-normal normal-case">({items.length})</span>
                  </h2>
                  <div className="space-y-2">
                    {items.map((bookmark) => (
                      <BookmarkCard
                        key={`${host}-${bookmark.id}`}
                        bookmark={bookmark}
                        folders={folders}
                        allTags={tags}
                        selected={selected.includes(bookmark.id)}
                        focused={bookmarks[focused]?.id === bookmark.id}
                        onToggleSelect={() =>
                          setSelected((current) =>
                            current.includes(bookmark.id)
                              ? current.filter((id) => id !== bookmark.id)
                              : [...current, bookmark.id],
                          )
                        }
                        onFocus={() => setFocused(bookmarks.indexOf(bookmark))}
                        onOpen={() => setActiveId(bookmark.id)}
                        onPatch={(patch) => void patchBookmark(bookmark.id, patch)}
                        onToggleTag={(id) => void toggleTagOnBookmark(bookmark.id, id)}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          ) : view === "matrix" ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
              {quadrantGroups.map((group) => (
                <section key={group.key} className="rounded-lg border bg-[var(--surface-alt)] p-2">
                  <h2 className="mb-2 flex items-center justify-between px-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                    {group.label}
                    <span className="font-normal">{group.items.length}</span>
                  </h2>
                  <div className="space-y-2">
                    {group.items.map((bookmark) => (
                      <BookmarkCard
                        key={bookmark.id}
                        bookmark={bookmark}
                        folders={folders}
                        allTags={tags}
                        selected={selected.includes(bookmark.id)}
                        focused={bookmarks[focused]?.id === bookmark.id}
                        onToggleSelect={() =>
                          setSelected((current) =>
                            current.includes(bookmark.id)
                              ? current.filter((id) => id !== bookmark.id)
                              : [...current, bookmark.id],
                          )
                        }
                        onFocus={() => setFocused(bookmarks.indexOf(bookmark))}
                        onOpen={() => setActiveId(bookmark.id)}
                        onPatch={(patch) => void patchBookmark(bookmark.id, patch)}
                        onToggleTag={(id) => void toggleTagOnBookmark(bookmark.id, id)}
                      />
                    ))}
                    {group.items.length === 0 ? (
                      <p className="px-1 py-4 text-[11px] text-[var(--muted)]">Nothing here.</p>
                    ) : null}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center gap-2 px-1 pb-1">
                <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-[var(--muted)]">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={() =>
                      setSelected(allSelected ? [] : bookmarks.map((bookmark) => bookmark.id))
                    }
                    className="h-3 w-3 accent-[var(--brand)]"
                    aria-label="Select all visible bookmarks"
                  />
                  Select all
                </label>
                <span className="text-[10px] text-[var(--muted)]">
                  j / k to move · 1–9 to file · e to archive · ⌘K to search
                </span>
              </div>

              {bookmarks.map((bookmark, index) => (
                <BookmarkCard
                  key={bookmark.id}
                  bookmark={bookmark}
                  folders={folders}
                  allTags={tags}
                  selected={selected.includes(bookmark.id)}
                  focused={index === focused}
                  onToggleSelect={() =>
                    setSelected((current) =>
                      current.includes(bookmark.id)
                        ? current.filter((id) => id !== bookmark.id)
                        : [...current, bookmark.id],
                    )
                  }
                  onFocus={() => setFocused(index)}
                  onOpen={() => setActiveId(bookmark.id)}
                  onPatch={(patch) => void patchBookmark(bookmark.id, patch)}
                  onToggleTag={(id) => void toggleTagOnBookmark(bookmark.id, id)}
                />
              ))}
            </div>
          )}
        </div>
      </main>

      {brief.open ? (
        <div className="hidden w-[380px] shrink-0 lg:block">
          <BriefPanel
            title={brief.title}
            body={brief.text}
            loading={brief.loading}
            saving={brief.saving}
            onTitleChange={(title) => setBrief((current) => ({ ...current, title }))}
            onSave={() => void saveBrief()}
            onClose={() => setBrief((current) => ({ ...current, open: false }))}
          />
        </div>
      ) : activeBookmark ? (
        <div className="hidden w-[380px] shrink-0 lg:block">
          <DetailPanel
            bookmark={activeBookmark}
            folders={folders}
            onClose={() => setActiveId(null)}
            onPatch={(patch) => void patchBookmark(activeBookmark.id, patch)}
          />
        </div>
      ) : null}

      <BulkActionBar
        count={selected.length}
        folders={folders}
        tags={tags}
        onClear={() => setSelected([])}
        onOrganize={() => startAutoJob("auto-sort", "selection")}
        onAutoTag={() => startAutoJob("auto-tag", "selection")}
        onMove={(id) => void bulk({ folderId: id }, id ? "Moved to folder." : "Moved to Inbox.")}
        onAddTag={(id) => void bulk({ addTagIds: [id] }, "Tag added.")}
        onRemoveTag={(id) => void bulk({ removeTagIds: [id] }, "Tag removed.")}
        onBrief={() => void startBrief({ ids: selected })}
        onExport={exportSelection}
        onArchive={() => void bulk({ isArchived: true }, "Archived.")}
      />

      <ConnectXDialog
        open={connectOpen}
        onClose={() => setConnectOpen(false)}
        platformConfigured={platformConfigured}
      />

      <JobCard
        job={aiJob.job}
        elapsedMs={aiJob.elapsedMs}
        error={aiJob.error}
        canceling={aiJob.canceling}
        acting={aiJob.acting}
        onCancel={() => void aiJob.cancel()}
        onApply={() => void aiJob.apply()}
        onUndo={() => void aiJob.undo()}
        onDismiss={aiJob.dismiss}
      />

      {agentChatEnabled ? (
        <ChatPanel
          open={chatOpen}
          onClose={() => setChatOpen(false)}
          threadId={threadId}
          onStartJob={startAutoJob}
          hasSelection={selected.length > 0}
          onVaultChanged={() => {
            void reloadTaxonomy();
            void loadBookmarks();
            // A chat tool may have started a background job; adopt its card.
            aiJob.refresh();
          }}
        />
      ) : null}

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        folders={folders}
        query={query}
        onSearch={setQuery}
        onSelectView={selectView}
        onSelectFolder={selectFolder}
        onSelectAllAccounts={() => setConnectionId(null)}
        onConnect={() => setConnectOpen(true)}
        onBrief={() => void startBrief({ ids: selected.length > 0 ? selected : null })}
      />

      <Dialog
        open={disconnecting !== null}
        onClose={() => setDisconnecting(null)}
        title="Disconnect account?"
        description="Bookmarks synced from this account are deleted. Nothing is posted to X."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDisconnecting(null)}>
              Cancel
            </Button>
            <Button variant="danger" loading={busy} onClick={() => void disconnect()}>
              Disconnect
            </Button>
          </>
        }
      >
        <p className="flex items-center gap-2 text-sm">
          <Layers className="h-4 w-4 text-[var(--muted)]" aria-hidden />@
          {disconnecting?.x_username}
        </p>
      </Dialog>
    </div>
  );
}

/**
 * Small indirection so the folder tree's counts prop can grow later without
 * touching the rail markup above.
 */
function FolderTreeWrapper({
  folders,
  activeFolderId,
  onSelect,
  onCreate,
  onUpdate,
  onDelete,
}: {
  folders: Folder[];
  activeFolderId: string | null;
  onSelect: (id: string | null) => void;
  onCreate: (input: { name: string; color: string; aiDescription: string | null }) => Promise<void>;
  onUpdate: (
    id: string,
    patch: { name?: string; color?: string; aiDescription?: string | null },
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  return (
    <FolderTree
      folders={folders}
      activeFolderId={activeFolderId}
      counts={{}}
      onSelect={onSelect}
      onCreate={onCreate}
      onUpdate={onUpdate}
      onDelete={onDelete}
    />
  );
}
