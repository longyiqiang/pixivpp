import type { AuthorProfile, NovelContent, WorkKind } from "../domain/novel";
import type {
  FeedKind,
  RemoteQuery,
  SearchPage,
} from "../features/search/types";

// Production implementation will invoke Rust; authentication never belongs in the UI.
export interface NovelProvider {
  search(
    query: RemoteQuery,
    cursor: string | null,
    signal: AbortSignal,
  ): Promise<SearchPage>;
  feed(
    kind: FeedKind,
    cursor: string | null,
    signal: AbortSignal,
  ): Promise<SearchPage>;
  read(id: string, signal: AbortSignal): Promise<NovelContent>;
  author(id: string, signal: AbortSignal): Promise<AuthorProfile>;
  authorWorks(
    id: string,
    kind: WorkKind,
    cursor: string | null,
    signal: AbortSignal,
  ): Promise<SearchPage>;
}
