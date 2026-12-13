import type { Rating, State, Word } from '../types';
import { wordsForBook } from './catalog';
import { dayKey, isDue } from './srs';

export type SessionItem = {
  word: Word;
  kind: 'new' | 'review';
  passes: number;
};

/** 认词是第一遍；巩固是同一组再过一遍，不再计入今日新学/复习。 */
export type GroupPhase = 'learn' | 'consolidate';

export type GroupedCursor = {
  groups: SessionItem[][];
  groupIndex: number;
  phase: GroupPhase;
  queue: SessionItem[];
};

export type GroupedAdvance = {
  cursor: GroupedCursor;
  firstPass: boolean;
  /** 这张卡离开了当前阶段的队列，没有被 again 插回本组。 */
  leftQueue: boolean;
  finished: boolean;
};

const REVIEW_CAP = 30;
export const GROUP_SIZE = 10;

export function buildSession(state: State, now: number, extra: boolean): SessionItem[] {
  const bookId = state.settings.bookId;
  const list = wordsForBook(state, bookId);
  const freshToday = state.today.date === dayKey(new Date(now));
  const log = freshToday ? state.today.books[bookId] : undefined;

  if (extra) {
    return list
      .filter((word) => !state.cards[word.id]?.killed && !state.cards[word.id]?.introduced)
      .slice(0, 5)
      .map((word) => ({ word, kind: 'new' as const, passes: 0 }));
  }

  const reviews = list
    .filter((word) => !state.cards[word.id]?.killed && isDue(state.cards[word.id], now))
    .sort((a, b) => (state.cards[a.id]?.due ?? 0) - (state.cards[b.id]?.due ?? 0))
    .slice(0, REVIEW_CAP)
    .map((word) => ({ word, kind: 'review' as const, passes: 0 }));

  const quota = Math.max(0, state.settings.dailyNew - (log?.newCount ?? 0));
  const news = list
    .filter((word) => !state.cards[word.id]?.killed && !state.cards[word.id]?.introduced)
    .slice(0, quota)
    .map((word) => ({ word, kind: 'new' as const, passes: 0 }));

  return [...reviews, ...news];
}

export function nextQueue(queue: SessionItem[], rating: Rating): SessionItem[] {
  if (queue.length === 0) return [];
  const [item, ...rest] = queue;
  if (rating === 'again' && item.passes < 2) {
    const back = { ...item, passes: item.passes + 1 };
    const at = Math.min(2, rest.length);
    return [...rest.slice(0, at), back, ...rest.slice(at)];
  }
  return rest;
}

/** 今日队列按 10 个切组。加学（extra）整段就是一组，不再切开。 */
export function splitSessionGroups(items: SessionItem[], extra: boolean): SessionItem[][] {
  if (items.length === 0) return [];
  if (extra) return [items.slice()];
  const groups: SessionItem[][] = [];
  for (let index = 0; index < items.length; index += GROUP_SIZE) {
    groups.push(items.slice(index, index + GROUP_SIZE));
  }
  return groups;
}

export function formatGroupLabel(index: number, count: number): string {
  const total = Math.max(count, 1);
  const current = Math.min(Math.max(index, 0) + 1, total);
  return `第 ${current}/${total} 组`;
}

export function isFirstPass(phase: GroupPhase, item: SessionItem): boolean {
  return phase === 'learn' && item.passes === 0;
}

function copyGroup(group: SessionItem[]): SessionItem[] {
  return group.map((item) => ({ word: item.word, kind: item.kind, passes: 0 }));
}

export function startGroupedSession(items: SessionItem[], extra: boolean): GroupedCursor {
  const groups = splitSessionGroups(items, extra);
  if (groups.length === 0) {
    return { groups, groupIndex: 0, phase: 'learn', queue: [] };
  }
  return { groups, groupIndex: 0, phase: 'learn', queue: copyGroup(groups[0]) };
}

function openGroup(groups: SessionItem[][], groupIndex: number): GroupedCursor {
  return {
    groups,
    groupIndex,
    phase: 'learn',
    queue: copyGroup(groups[groupIndex] ?? []),
  };
}

function afterPhase(cursor: GroupedCursor, firstPass: boolean): GroupedAdvance {
  if (cursor.phase === 'learn') {
    const group = cursor.groups[cursor.groupIndex] ?? [];
    if (group.length > 0) {
      return {
        cursor: { ...cursor, phase: 'consolidate', queue: copyGroup(group) },
        firstPass,
        leftQueue: true,
        finished: false,
      };
    }
  }
  for (let nextIndex = cursor.groupIndex + 1; nextIndex < cursor.groups.length; nextIndex += 1) {
    if ((cursor.groups[nextIndex]?.length ?? 0) === 0) continue;
    return { cursor: openGroup(cursor.groups, nextIndex), firstPass, leftQueue: true, finished: false };
  }
  return {
    cursor: { groups: cursor.groups, groupIndex: cursor.groups.length, phase: 'learn', queue: [] },
    firstPass,
    leftQueue: true,
    finished: true,
  };
}

/** 在当前组里推进一张卡。again 只插回本组队列，认完后进入巩固，巩固完才打开下一组。 */
export function advanceGroupedSession(cursor: GroupedCursor, rating: Rating): GroupedAdvance {
  const rated = cursor.queue[0];
  if (!rated) {
    const finished = cursor.groups.length === 0 || cursor.groupIndex >= cursor.groups.length;
    return { cursor, firstPass: false, leftQueue: false, finished };
  }
  const firstPass = isFirstPass(cursor.phase, rated);
  const leftQueue = rating !== 'again' || rated.passes >= 2;
  const queue = nextQueue(cursor.queue, rating);
  if (queue.length > 0) {
    return { cursor: { ...cursor, queue }, firstPass, leftQueue, finished: false };
  }
  return afterPhase(cursor, firstPass);
}

/** 从整次学习里拿掉这些词，包括后面的组和巩固。 */
export function withoutWords(cursor: GroupedCursor, ids: Set<string>): GroupedCursor {
  if (ids.size === 0) return cursor;
  let changed = false;
  const groups = cursor.groups.map((group) => {
    const next = group.filter((item) => !ids.has(item.word.id));
    if (next.length !== group.length) changed = true;
    return next;
  });
  const queue = cursor.queue.filter((item) => !ids.has(item.word.id));
  if (queue.length !== cursor.queue.length) changed = true;
  if (!changed) return cursor;
  const next = { ...cursor, groups, queue };
  if (queue.length > 0) return next;
  return afterPhase(next, false).cursor;
}

/** 斩掉当前词：从本组认词和巩固里都拿掉，本组剩下的词照常继续。 */
export function dropGroupedWord(cursor: GroupedCursor, wordId: string): GroupedCursor {
  return withoutWords(cursor, new Set([wordId]));
}
