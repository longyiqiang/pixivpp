import type { LocalRules, SearchInput, SearchPlan } from "./types";

export function validateRules(local: LocalRules): void {
  for (const range of [local.bookmarks, local.views, local.textLength]) {
    for (const value of [range.min, range.max]) {
      if (value !== undefined && (!Number.isFinite(value) || value < 0)) {
        throw new Error("数值筛选条件必须是非负数字。");
      }
    }
    if (
      range.min !== undefined &&
      range.max !== undefined &&
      range.min > range.max
    ) {
      throw new Error("筛选下限不能大于上限。");
    }
  }
}

// Only supported candidate-retrieval conditions cross the provider boundary.
export function createSearchPlan(input: SearchInput): SearchPlan {
  const keyword = input.keyword.trim();
  if (!keyword) throw new Error("请输入搜索关键词。");
  if (input.startDate && input.endDate && input.startDate > input.endDate) {
    throw new Error("开始日期不能晚于结束日期。");
  }
  validateRules(input.local);
  return {
    remote: {
      keyword,
      target: input.target,
      order: "date_desc",
      startDate: input.startDate,
      endDate: input.endDate,
    },
    local: structuredClone(input.local),
  };
}
