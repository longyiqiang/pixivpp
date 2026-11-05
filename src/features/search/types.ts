import type { NovelSummary, WorkKind } from "../../domain/novel";

export interface RemoteQuery {
  keyword: string;
  target: "partial_match_for_tags" | "exact_match_for_tags" | "keyword";
  order: "date_desc" | "date_asc";
  startDate?: string;
  endDate?: string;
}

export type FeedKind = "recommended" | "follow" | "new";
export const feedLabels: Record<FeedKind, string> = {
  recommended: "推荐",
  follow: "关注新作",
  new: "新作",
};
// What a result list currently shows: a search, a feed, or one author's works.
export type Listing =
  | { type: "search"; query: RemoteQuery }
  | { type: "feed"; kind: FeedKind }
  | { type: "works"; authorId: string; kind: WorkKind };

export interface NumberRange {
  min?: number;
  max?: number;
}
export type SortField = "bookmarks" | "views" | "publishedAt";
export interface LocalRules {
  excludedTags: string[];
  excludedKeywords: string[];
  bookmarks: NumberRange;
  views: NumberRange;
  textLength: NumberRange;
  sort: { field: SortField; direction: "asc" | "desc" }[];
}

export interface SearchInput {
  keyword: string;
  target: RemoteQuery["target"];
  startDate?: string;
  endDate?: string;
  local: LocalRules;
}

export interface SearchPlan {
  remote: RemoteQuery;
  local: LocalRules;
}
export interface SearchPage {
  items: NovelSummary[];
  nextCursor: string | null;
}

export function defaultRules(): LocalRules {
  return {
    excludedTags: [],
    excludedKeywords: [],
    bookmarks: {},
    views: {},
    textLength: {},
    sort: [
      { field: "bookmarks", direction: "desc" },
      { field: "publishedAt", direction: "desc" },
    ],
  };
}
