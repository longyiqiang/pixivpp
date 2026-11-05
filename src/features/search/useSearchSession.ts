import { useEffect, useRef, useState } from "react";
import type { NovelSummary, WorkKind } from "../../domain/novel";
import type { NovelProvider } from "../../providers/novel-provider";
import { mergeNovels } from "./filter";
import type { FeedKind, Listing, RemoteQuery } from "./types";

export function useSearchSession(provider: NovelProvider) {
  const [items, setItems] = useState<NovelSummary[]>([]);
  const [listing, setListing] = useState<Listing | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function fetchPage(source: Listing, next: string | null) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError("");
    if (next === null) {
      setItems([]);
      setCursor(null);
      setListing(source);
    }
    try {
      const page =
        source.type === "search"
          ? await provider.search(source.query, next, controller.signal)
          : source.type === "feed"
            ? await provider.feed(source.kind, next, controller.signal)
            : await provider.authorWorks(
                source.authorId,
                source.kind,
                next,
                controller.signal,
              );
      if (request.current !== controller || controller.signal.aborted) return;
      setItems((previous) =>
        mergeNovels(next === null ? [] : previous, page.items),
      );
      setCursor(page.nextCursor);
    } catch (reason) {
      if (!controller.signal.aborted)
        setError(
          reason instanceof Error ? reason.message : "获取失败，请重试。",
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
    setListing(null);
    setBusy(false);
    setError("");
  }
  return {
    items,
    listing,
    cursor,
    busy,
    error,
    setError,
    reset,
    search: (query: RemoteQuery) =>
      void fetchPage({ type: "search", query }, null),
    feed: (kind: FeedKind) => void fetchPage({ type: "feed", kind }, null),
    works: (authorId: string, kind: WorkKind) =>
      void fetchPage({ type: "works", authorId, kind }, null),
    loadMore: () => {
      if (listing && cursor) void fetchPage(listing, cursor);
    },
  };
}
