export interface NovelSummary {
  id: string;
  title: string;
  author: string;
  authorId: string | null;
  caption: string;
  tags: string[];
  publishedAt: string;
  bookmarks: number | null;
  views: number | null;
  textLength: number | null;
  isBookmarked: boolean;
  series: { id: string; title: string; order: number | null } | null;
}

export interface NovelContent {
  id: string;
  title: string;
  author: string;
  text: string;
  // Marker such as `uploadedimage:123` → address usable as an image source.
  images: Record<string, string>;
}

// Adding manga: extend this union and its labels, add the branch to `work_path` in
// novel.rs, and give the author page a card for the new kind's items.
export type WorkKind = "novel";
export const workLabels: Record<WorkKind, string> = { novel: "小说" };

export interface AuthorProfile {
  id: string;
  name: string;
  comment: string;
  avatar: string | null;
  totalNovels: number | null;
  totalManga: number | null;
}
