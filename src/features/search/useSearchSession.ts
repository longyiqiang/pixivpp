import { useEffect, useRef, useState } from "react";
import type { NovelSummary } from "../../domain/novel";
import type { NovelProvider } from "../../providers/novel-provider";
import { mergeNovels } from "./filter";
import type { RemoteQuery } from "./types";

export function useSearchSession(provider: NovelProvider) {
  const [items, setItems] = useState<NovelSummary[]>([]);
  const [query, setQuery] = useState<RemoteQuery | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function fetchPage(remote: RemoteQuery, next: string | null) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError("");
    if (next === null) {
      setItems([]);
      setCursor(null);
      setQuery(remote);
    }
    try {
      const page = await provider.search(remote, next, controller.signal);
      if (request.current !== controller || controller.signal.aborted) return;
      setItems((previous) =>
        mergeNovels(next === null ? [] : previous, page.items),
      );
      setCursor(page.nextCursor);
    } catch (reason) {
      if (!controller.signal.aborted)
        setError(
          reason instanceof Error ? reason.message : "搜索失败，请重试。",
        );
    } finally {
      if (request.current === controller) setBusy(false);
    }
  }
  function reset() {
    request.current?.abort();
    request.current = null;
    setItems([]);
    setCursor(null);
    setQuery(null);
    setBusy(false);
    setError("");
  }
  return {
    items,
    query,
    cursor,
    busy,
    error,
    setError,
    reset,
    search: (remote: RemoteQuery) => void fetchPage(remote, null),
    loadMore: () => {
      if (query && cursor) void fetchPage(query, cursor);
    },
  };
}
