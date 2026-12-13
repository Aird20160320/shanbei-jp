import { describe, expect, it } from 'vitest';
import { books, words, wordsInBook } from '../data/words';
import { wordsForBook } from './catalog';
import { splitHighlight } from './highlight';
import { matchesReading } from './kana';
import { freshState, reducer } from './reducer';
import { advanceGroupedSession, buildSession, dropGroupedWord, formatGroupLabel, isFirstPass, nextQueue, splitSessionGroups, startGroupedSession, type GroupedCursor } from './session';
import { sanitize } from './storage';
import { dueBuckets, placeOnLadder, retentionAt, wordRetention } from './memory';
import { applyRating, computeStreak, DAY_MS, dayKey, emptyCard, isBookGoalMet, isDue, isMastered, prevDay, previewDelay, reviewMeter, stageLabel, startOfDay } from './srs';

const now = new Date(2026, 9, 21, 8, 30, 0).getTime();

describe('词库', () => {
  it('每本词书都有足够的词，且编号不重复', () => {
    const ids = words.map((word) => word.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const book of books) {
      expect(wordsInBook(book.id).length).toBeGreaterThanOrEqual(16);
    }
  });

  it('例句里能标出单词本身，读音是假名', () => {
    for (const word of words) {
      expect(word.senses.length).toBeGreaterThan(0);
      expect(word.reading).toMatch(/^[\u3040-\u309fー]+$/);
      const token = word.word.replace(/[〜~]/g, '');
      for (const example of word.examples) {
        expect(token.length === 0 || example.jp.includes(token) || splitHighlight(example.jp, word.word).some((part) => part.hit)).toBe(true);
      }
    }
  });

  it('读音自测接受平假名和片假名', () => {
    expect(matchesReading('たべる', '食べる', 'たべる')).toBe(true);
    expect(matchesReading('タベル', '食べる', 'たべる')).toBe(true);
    expect(matchesReading('のむ', '食べる', 'たべる')).toBe(false);
    expect(splitHighlight('朝はパンを食べる。', '食べる').some((part) => part.hit)).toBe(true);
  });
});

describe('间隔', () => {
  it('记得按天往后排，不记得回到马上', () => {
    expect(previewDelay(0, 'again')).toBe('马上');
    expect(previewDelay(0, 'good')).toBe('明天');
    expect(previewDelay(1, 'good')).toBe('2 天');
    expect(previewDelay(2, 'good')).toBe('4 天');
    const days = [1, 2, 4, 7, 15, 30];
    let card = emptyCard();
    days.forEach((day, index) => {
      card = applyRating(card, 'good', now);
      expect(card.stage).toBe(index + 1);
      expect(card.due).toBe(startOfDay(now) + day * DAY_MS);
    });
    const capped = applyRating(card, 'good', now);
    expect(capped.stage).toBe(6);
    expect(capped.due).toBe(startOfDay(now) + 30 * DAY_MS);
    const missed = applyRating(capped, 'again', now + 1000);
    expect(missed.stage).toBe(0);
    expect(missed.due).toBe(now + 1000);
    expect(missed.lapses).toBe(1);
  });

  it('打卡需要学完当天的新词和复习', () => {
    expect(isBookGoalMet({ newCount: 0, reviewCount: 0, reviewTarget: 0 }, 10, 20)).toBe(false);
    expect(isBookGoalMet({ newCount: 10, reviewCount: 0, reviewTarget: 0 }, 10, 8)).toBe(true);
    expect(isBookGoalMet({ newCount: 3, reviewCount: 2, reviewTarget: 2 }, 10, 0)).toBe(true);
    expect(isBookGoalMet({ newCount: 3, reviewCount: 1, reviewTarget: 2 }, 10, 0)).toBe(false);
  });

  it('刚记错的词会立刻出现在复习进度里', () => {
    expect(reviewMeter(0, 0, 1)).toEqual({ value: 0, total: 1 });
    expect(reviewMeter(3, 2, 1)).toEqual({ value: 2, total: 3 });
    expect(reviewMeter(0, 1, 0)).toEqual({ value: 1, total: 1 });
  });

  it('连续天数遇到空档就停下，今天没打卡仍算昨天', () => {
    expect(computeStreak([], '2026-10-21')).toBe(0);
    expect(computeStreak(['2026-10-20'], '2026-10-21')).toBe(1);
    expect(computeStreak(['2026-10-20', '2026-10-21'], '2026-10-21')).toBe(2);
    expect(computeStreak(['2026-10-18', '2026-10-20', '2026-10-21'], '2026-10-21')).toBe(2);
    expect(prevDay('2026-10-01')).toBe('2026-09-30');
  });
});

describe('一组学习', () => {
  it('每天新词只能是 10、20、30、50、100', () => {
    let state = freshState(now);
    for (const count of [10, 20, 30, 50, 100]) {
      state = reducer(state, { type: 'set-daily', dailyNew: count, now });
      expect(state.settings.dailyNew).toBe(count);
      expect(buildSession(state, now, false)).toHaveLength(count);
    }
    expect(reducer(state, { type: 'set-daily', dailyNew: 8, now }).settings.dailyNew).toBe(100);
    expect(reducer(state, { type: 'set-daily', dailyNew: 15, now }).settings.dailyNew).toBe(100);
    const kept = sanitize({ settings: { bookId: 'n5', dailyNew: 50, autoSpeak: true, nickname: '同学' }, cards: {}, today: { date: '2026-10-21', books: {} }, activity: {} }, now);
    expect(kept.settings.dailyNew).toBe(50);
    expect(kept.settings.clozeExample).toBe(true);
    expect(reducer(kept, { type: 'toggle-cloze' }).settings.clozeExample).toBe(false);
    const dropped = sanitize({ settings: { bookId: 'n5', dailyNew: 80, autoSpeak: true, nickname: '同学' }, cards: {}, today: { date: '2026-10-21', books: {} }, activity: {} }, now);
    expect(dropped.settings.dailyNew).toBe(10);
  });

  it('按每日新词数量组队列，加量最多五个', () => {
    const state = freshState(now);
    expect(buildSession(state, now, false)).toHaveLength(10);
    expect(buildSession(state, now, true)).toHaveLength(5);
    expect(buildSession(state, now, false).every((item) => item.kind === 'new')).toBe(true);
  });

  it('不认识的词插回队列，连错两次后先离开', () => {
    const list = wordsInBook('n5');
    const queue = list.slice(0, 4).map((word) => ({ word, kind: 'new' as const, passes: 0 }));
    const again = nextQueue(queue, 'again');
    expect(again.map((item) => item.word.id)).toEqual([list[1].id, list[2].id, list[0].id, list[3].id]);
    expect(again[2].passes).toBe(1);
    const gone = nextQueue([{ ...queue[0], passes: 2 }], 'again');
    expect(gone).toHaveLength(0);
  });

  it('高级词书包含低级词，学过的不会再当新词', () => {
    let state = freshState(now);
    const n5 = wordsInBook('n5');
    const learned = n5.slice(0, 10);
    expect(wordsForBook(state, 'n4').length).toBe(wordsInBook('n5').length + wordsInBook('n4').length);
    for (const word of learned) {
      state = reducer(state, { type: 'rate', wordId: word.id, rating: 'good', kind: 'new', firstPass: true, now });
    }
    state = reducer(state, { type: 'set-book', bookId: 'n4' });
    const session = buildSession(state, now, false);
    const learnedIds = new Set(learned.map((word) => word.id));
    expect(session.some((item) => learnedIds.has(item.word.id) && item.kind === 'new')).toBe(false);
    expect(wordsForBook(state, 'n4').filter((word) => state.cards[word.id]?.introduced).length).toBe(10);
  });
});

describe('十个一组', () => {
  function items(count: number) {
    return words.slice(0, count).map((word) => ({ word, kind: 'new' as const, passes: 0 }));
  }

  function ids(cursor: GroupedCursor) {
    return cursor.queue.map((item) => item.word.id);
  }

  it('按十个切开，最后一组可以不足十个，加学五个单独成组', () => {
    expect(splitSessionGroups(items(23), false).map((group) => group.length)).toEqual([10, 10, 3]);
    expect(splitSessionGroups(items(10), false).map((group) => group.length)).toEqual([10]);
    expect(splitSessionGroups([], false)).toEqual([]);
    expect(splitSessionGroups(items(12), true).map((group) => group.length)).toEqual([12]);

    const state = freshState(now);
    const today = buildSession(state, now, false);
    const extra = buildSession(state, now, true);
    expect(splitSessionGroups(today, false).map((group) => group.length)).toEqual([10]);
    expect(extra).toHaveLength(5);
    expect(splitSessionGroups(extra, true).map((group) => group.length)).toEqual([5]);
    expect(formatGroupLabel(0, 3)).toBe('第 1/3 组');
    expect(formatGroupLabel(2, 3)).toBe('第 3/3 组');
  });

  it('again 只留在本组，巩固遍不再算第一遍', () => {
    const list = items(12);
    let cursor = startGroupedSession(list, false);
    expect(cursor.groups.map((group) => group.length)).toEqual([10, 2]);
    expect(formatGroupLabel(cursor.groupIndex, cursor.groups.length)).toBe('第 1/2 组');

    for (let index = 0; index < 8; index += 1) {
      const step = advanceGroupedSession(cursor, 'good');
      expect(step.firstPass).toBe(true);
      expect(step.leftQueue).toBe(true);
      cursor = step.cursor;
    }
    expect(ids(cursor)).toEqual([list[8].word.id, list[9].word.id]);

    const again = advanceGroupedSession(cursor, 'again');
    cursor = again.cursor;
    expect(again.firstPass).toBe(true);
    expect(again.leftQueue).toBe(false);
    expect(cursor.phase).toBe('learn');
    expect(cursor.groupIndex).toBe(0);
    expect(ids(cursor)).toEqual([list[9].word.id, list[8].word.id]);
    expect(ids(cursor)).not.toContain(list[10].word.id);

    while (cursor.phase === 'learn') {
      cursor = advanceGroupedSession(cursor, 'good').cursor;
    }
    expect(cursor.phase).toBe('consolidate');
    expect(cursor.groupIndex).toBe(0);
    expect(ids(cursor)).toEqual(list.slice(0, 10).map((item) => item.word.id));
    expect(cursor.queue.every((item) => item.passes === 0)).toBe(true);
    expect(isFirstPass('consolidate', cursor.queue[0])).toBe(false);

    const reinforce = advanceGroupedSession(cursor, 'again');
    cursor = reinforce.cursor;
    expect(reinforce.firstPass).toBe(false);
    expect(cursor.groupIndex).toBe(0);
    expect(cursor.phase).toBe('consolidate');
    expect(ids(cursor)).toContain(list[0].word.id);
    expect(ids(cursor).some((id) => id === list[10].word.id || id === list[11].word.id)).toBe(false);

    let guard = 0;
    while (cursor.groupIndex === 0 && guard < 40) {
      const step = advanceGroupedSession(cursor, 'good');
      expect(step.firstPass).toBe(false);
      cursor = step.cursor;
      guard += 1;
    }
    expect(cursor.groupIndex).toBe(1);
    expect(cursor.phase).toBe('learn');
    expect(ids(cursor)).toEqual([list[10].word.id, list[11].word.id]);

    const seen = new Set<string>();
    guard = 0;
    let finished = false;
    while (!finished && guard < 20) {
      const step = advanceGroupedSession(cursor, 'good');
      if (cursor.phase === 'learn') {
        expect(step.firstPass).toBe(true);
        seen.add(cursor.queue[0].word.id);
      } else {
        expect(step.firstPass).toBe(false);
      }
      finished = step.finished;
      cursor = step.cursor;
      guard += 1;
    }
    expect(finished).toBe(true);
    expect(cursor.queue).toEqual([]);
    expect([...seen]).toEqual([list[10].word.id, list[11].word.id]);
  });

  it('加学五个认完并巩固后直接结束', () => {
    const list = items(5);
    let cursor = startGroupedSession(list, true);
    expect(cursor.groups).toHaveLength(1);
    let finished = false;
    let learnPasses = 0;
    let consolidatePasses = 0;
    let guard = 0;
    while (!finished && guard < 20) {
      const step = advanceGroupedSession(cursor, 'good');
      if (cursor.phase === 'learn') learnPasses += 1;
      else consolidatePasses += 1;
      expect(step.firstPass).toBe(cursor.phase === 'learn');
      finished = step.finished;
      cursor = step.cursor;
      guard += 1;
    }
    expect(finished).toBe(true);
    expect(learnPasses).toBe(5);
    expect(consolidatePasses).toBe(5);
    expect(cursor.queue).toEqual([]);
  });

  it('斩掉的词不会在本组巩固里再出现', () => {
    const list = items(2);
    let cursor = startGroupedSession(list, true);
    cursor = dropGroupedWord(cursor, list[0].word.id);
    expect(ids(cursor)).toEqual([list[1].word.id]);
    expect(cursor.phase).toBe('learn');
    cursor = advanceGroupedSession(cursor, 'good').cursor;
    expect(cursor.phase).toBe('consolidate');
    expect(ids(cursor)).toEqual([list[1].word.id]);
  });

  it('斩掉的词不会出现在后面一组', () => {
    const list = items(12);
    let cursor = startGroupedSession(list, false);
    cursor = dropGroupedWord(cursor, list[0].word.id);
    while (cursor.phase === 'learn' && cursor.groupIndex === 0) {
      cursor = advanceGroupedSession(cursor, 'good').cursor;
    }
    expect(cursor.phase).toBe('consolidate');
    expect(ids(cursor)).not.toContain(list[0].word.id);
    while (cursor.groupIndex === 0) {
      cursor = advanceGroupedSession(cursor, 'good').cursor;
    }
    expect(cursor.groupIndex).toBe(1);
    expect(ids(cursor)).toEqual([list[10].word.id, list[11].word.id]);
  });
});

describe('进度', () => {
  it('学满目标后打卡，调高目标会取消当天打卡', () => {
    let state = freshState(now);
    const list = wordsInBook('n5');
    for (let index = 0; index < 9; index += 1) {
      state = reducer(state, { type: 'rate', wordId: list[index].id, rating: 'good', kind: 'new', firstPass: true, now });
    }
    expect(state.today.books.n5.checkedIn).toBe(false);
    const missed = list[9];
    state = reducer(state, { type: 'rate', wordId: missed.id, rating: 'again', kind: 'new', firstPass: true, now });
    expect(state.today.books.n5.newCount).toBe(10);
    expect(state.today.books.n5.checkedIn).toBe(true);
    expect(state.cards[missed.id].due).toBe(now);
    expect(state.activity[dayKey(new Date(now))].checkedIn).toBe(true);

    const review = buildSession(state, now, false);
    expect(review.some((item) => item.word.id === missed.id && item.kind === 'review')).toBe(true);
    expect(review.some((item) => item.kind === 'new')).toBe(false);

    state = reducer(state, { type: 'set-daily', dailyNew: 20, now });
    expect(state.today.books.n5.checkedIn).toBe(false);
    state = reducer(state, { type: 'set-daily', dailyNew: 10, now });
    expect(state.today.books.n5.checkedIn).toBe(true);

    state = reducer(state, { type: 'toggle-notebook', wordId: list[10].id, now });
    expect(state.cards[list[10].id].notebook).toBe(true);
    expect(state.cards[list[10].id].introduced).toBe(false);
    state = reducer(state, { type: 'rate', wordId: list[10].id, rating: 'good', kind: 'new', firstPass: true, now });
    expect(state.cards[list[10].id].notebook).toBe(true);
    expect(state.cards[list[10].id].introduced).toBe(true);
  });

  it('跨天后保留昨天的打卡', () => {
    let state = freshState(now);
    const list = wordsInBook('n5');
    for (const word of list.slice(0, 10)) {
      state = reducer(state, { type: 'rate', wordId: word.id, rating: 'good', kind: 'new', firstPass: true, now });
    }
    const tomorrow = now + DAY_MS;
    state = reducer(state, { type: 'tick', now: tomorrow });
    expect(state.today.date).toBe(dayKey(new Date(tomorrow)));
    expect(state.today.books.n5).toBeUndefined();
    expect(state.activity[dayKey(new Date(now))].checkedIn).toBe(true);
    expect(computeStreak(Object.keys(state.activity).filter((day) => state.activity[day].checkedIn), state.today.date)).toBe(1);
  });

  it('损坏的存档会回到干净的初始状态', () => {
    expect(sanitize(null, now).settings.bookId).toBe('n5');
    const sample = wordsInBook('n5')[0];
    const kept = sanitize(
      {
        settings: { bookId: 'n3', dailyNew: 20, autoSpeak: false, nickname: '  埃里克同学超出了 ' },
        cards: {
          [sample.id]: { introduced: false, stage: 6, due: 1, notebook: true, lapses: 0, reviews: 0, correct: 0, updatedAt: 1 },
          missing: { introduced: true },
        },
        today: { date: '2026-10-21', books: { cet4: { newCount: 1, reviewCount: 0, reviewTarget: 0, checkedIn: true } } },
        activity: {},
      },
      now,
    );
    expect(kept.settings.bookId).toBe('n3');
    expect(kept.settings.dailyNew).toBe(20);
    expect(kept.settings.nickname).toBe('埃里克同学超出了');
    expect(kept.cards[sample.id].stage).toBe(0);
    expect(kept.cards[sample.id].notebook).toBe(true);
    expect(kept.cards.missing).toBeUndefined();
    expect(kept.today.books.cet4).toBeUndefined();
    expect(kept.customBooks).toEqual([]);
    expect(kept.customWords).toEqual([]);
  });
});

describe('记忆曲线', () => {
  it('到了复习日，记忆大约降到 80%', () => {
    expect(retentionAt(0, 2)).toBe(1);
    expect(retentionAt(2, 2)).toBeCloseTo(0.8, 5);
    expect(retentionAt(4, 2)).toBeLessThan(0.8);
  });

  it('记得之后落在第一档，到点时大约还剩 80%', () => {
    const card = applyRating(emptyCard(), 'good', now);
    expect(card.reviewedAt).toBe(now);
    expect(card.due).toBe(startOfDay(now) + DAY_MS);
    const fresh = placeOnLadder(card, now);
    expect(fresh?.y).toBeCloseTo(1, 2);
    const due = placeOnLadder(card, card.due);
    expect(due?.y).toBeCloseTo(0.8, 2);
    const late = placeOnLadder(card, card.due + DAY_MS);
    expect(late && late.y).toBeLessThan(0.8);
  });

  it('今天到期和两天后到期会落进不同的格子', () => {
    let later = emptyCard();
    for (let step = 0; step < 2; step += 1) later = applyRating(later, 'good', now);
    const missed = applyRating(emptyCard(), 'again', now - DAY_MS);
    expect(dueBuckets([later, missed, emptyCard(), { ...emptyCard(), introduced: true, killed: true }], now, 7)).toEqual([1, 0, 1, 0, 0, 0, 0]);
    expect(wordRetention(missed, now)).toBeLessThan(0.8);
  });

  it('旧存档没有复习时间时，按到期日反推', () => {
    const sample = wordsInBook('n5')[0];
    const kept = sanitize(
      {
        settings: { bookId: 'n5', dailyNew: 10, autoSpeak: true, nickname: '同学' },
        cards: {
          [sample.id]: { introduced: true, stage: 2, due: now + 2 * DAY_MS, notebook: false, lapses: 0, reviews: 1, correct: 1, updatedAt: now },
        },
        today: { date: '2026-10-21', books: {} },
        activity: {},
      },
      now,
    );
    expect(kept.cards[sample.id].reviewedAt).toBe(now);
    expect(wordRetention(kept.cards[sample.id], now)).toBeCloseTo(1, 2);
  });
});

describe('自建词书', () => {
  function withBook(name = '机场日语') {
    return reducer(freshState(now), { type: 'create-book', name, blurb: '  出发前要会的词  ', now });
  }

  it('可以建词书并加入单词，片假名会收成平假名', () => {
    let state = withBook('  机场日语  ');
    expect(state.customBooks).toHaveLength(1);
    expect(state.customBooks[0].name).toBe('机场日语');
    expect(state.customBooks[0].level).toBe('自建');
    expect(state.customBooks[0].blurb).toBe('出发前要会的词');
    const bookId = state.customBooks[0].id;

    state = reducer(state, {
      type: 'add-word',
      bookId,
      word: ' 切符 ',
      reading: 'キップ',
      pos: '名',
      def: '车票',
      exampleJp: '切符を買います。',
      exampleZh: '买车票。',
      tip: '',
      now,
    });
    state = reducer(state, {
      type: 'add-word',
      bookId,
      word: '出口',
      reading: 'でぐち',
      pos: '名',
      def: '出口',
      now: now + 1,
    });
    expect(state.customWords[0].reading).toBe('きっぷ');
    expect(wordsForBook(state, bookId)).toHaveLength(2);
    expect(reducer(freshState(now), { type: 'create-book', name: '   ', now }).customBooks).toHaveLength(0);
    expect(reducer(state, { type: 'add-word', bookId: 'n5', word: '猫', reading: 'ねこ', pos: '名', def: '猫', now }).customWords).toHaveLength(2);
    expect(reducer(state, { type: 'add-word', bookId, word: '猫', reading: 'neko', pos: '名', def: '猫', now }).customWords).toHaveLength(2);
  });

  it('自建的词能进入学习，清空进度后词书还在', () => {
    let state = withBook();
    const bookId = state.customBooks[0].id;
    state = reducer(state, { type: 'add-word', bookId, word: '切符', reading: 'きっぷ', pos: '名', def: '车票', now });
    const wordId = state.customWords[0].id;
    state = reducer(state, { type: 'set-book', bookId });
    const session = buildSession(state, now, false);
    expect(session.map((item) => item.word.id)).toEqual([wordId]);
    state = reducer(state, { type: 'rate', wordId, rating: 'good', kind: 'new', firstPass: true, now });
    expect(state.cards[wordId].introduced).toBe(true);
    expect(state.today.books[bookId].newCount).toBe(1);

    const wiped = reducer(state, { type: 'reset', now: now + 5 });
    expect(wiped.customWords.map((word) => word.id)).toEqual([wordId]);
    expect(wiped.cards[wordId]).toBeUndefined();
    expect(wiped.settings.bookId).toBe('n5');

    const round = sanitize(state, now);
    expect(round.settings.bookId).toBe(bookId);
    expect(round.customWords[0].reading).toBe('きっぷ');
    expect(round.cards[wordId].introduced).toBe(true);

    state = reducer(state, { type: 'delete-word', wordId });
    expect(state.customWords).toHaveLength(0);
    expect(state.cards[wordId]).toBeUndefined();
    state = reducer(round, { type: 'delete-book', bookId });
    expect(state.customBooks).toHaveLength(0);
    expect(state.customWords).toHaveLength(0);
    expect(state.settings.bookId).toBe('n5');
    expect(state.today.books[bookId]).toBeUndefined();
    expect(reducer(freshState(now), { type: 'delete-book', bookId: 'n5' }).settings.bookId).toBe('n5');
  });

  it('坏掉的自建单词不会进存档', () => {
    const kept = sanitize(
      {
        settings: { bookId: 'cb-abc-0', dailyNew: 10, autoSpeak: true, nickname: '同学' },
        cards: { 'cw-abc-0': { introduced: true, stage: 2, due: 1, notebook: false, lapses: 0, reviews: 1, correct: 1, updatedAt: 1 } },
        today: { date: '2026-10-21', books: { 'cb-abc-0': { newCount: 1, reviewCount: 0, reviewTarget: 0, checkedIn: false } } },
        activity: {},
        customBooks: [{ id: 'cb-abc-0', name: '旅行', blurb: '', tint: '#7a4e9a', ink: '#f7eefe' }],
        customWords: [
          { id: 'cw-abc-0', bookId: 'cb-abc-0', word: '切符', reading: 'きっぷ', senses: [{ pos: '名', def: '车票' }], examples: [], tip: '', synonyms: [] },
          { id: 'cw-bad', bookId: 'cb-abc-0', word: '猫', reading: 'neko', senses: [{ pos: '名', def: '猫' }], examples: [], tip: '', synonyms: [] },
          { id: 'cw-gone', bookId: 'cb-missing', word: '水', reading: 'みず', senses: [{ pos: '名', def: '水' }], examples: [], tip: '', synonyms: [] },
        ],
      },
      now,
    );
    expect(kept.settings.bookId).toBe('cb-abc-0');
    expect(kept.customWords.map((word) => word.word)).toEqual(['切符']);
    expect(kept.cards['cw-abc-0'].introduced).toBe(true);
    expect(kept.today.books['cb-abc-0'].newCount).toBe(1);
  });
});

describe('斩', () => {
  it('斩掉后本组和新学、复习里都没有这个词', () => {
    let state = freshState(now);
    const word = wordsInBook('n5')[0];
    expect(buildSession(state, now, false).some((item) => item.word.id === word.id)).toBe(true);
    state = reducer(state, { type: 'kill', wordId: word.id, now });
    expect(state.cards[word.id].introduced).toBe(true);
    expect(state.cards[word.id].killed).toBe(true);
    expect(state.cards[word.id].reviews).toBe(0);
    expect(isDue(state.cards[word.id], now)).toBe(false);
    expect(isMastered(state.cards[word.id])).toBe(true);
    expect(stageLabel(state.cards[word.id])).toBe('已斩');
    expect(emptyCard().killed).toBeFalsy();
    expect(buildSession(state, now, false).some((item) => item.word.id === word.id)).toBe(false);
    expect(buildSession(state, now, true).some((item) => item.word.id === word.id)).toBe(false);
    expect(state.today.books.n5.newCount).toBe(1);
    state = reducer(state, { type: 'kill', wordId: word.id, now: now + 1 });
    expect(state.today.books.n5.newCount).toBe(1);

    const learned = reducer(freshState(now), { type: 'rate', wordId: word.id, rating: 'again', kind: 'new', firstPass: true, now });
    expect(isDue(learned.cards[word.id], now)).toBe(true);
    const killed = reducer(learned, { type: 'kill', wordId: word.id, now: now + 1 });
    expect(isDue(killed.cards[word.id], now + 1)).toBe(false);
    expect(buildSession(killed, now + 1, false).some((item) => item.word.id === word.id)).toBe(false);
    expect(killed.cards[word.id].stage).toBe(0);
    expect(killed.today.books.n5.newCount).toBe(1);
  });

  it('相同读音的关联词一起斩，各自的生词本还在', () => {
    let state = reducer(freshState(now), { type: 'create-book', name: '斩词', now });
    const bookId = state.customBooks[0].id;
    state = reducer(state, { type: 'add-word', bookId, word: '猫', reading: 'ねこ', pos: '名', def: '猫', now });
    state = reducer(state, { type: 'add-word', bookId, word: '猫', reading: 'ねこ', pos: '名', def: '猫咪', now: now + 1 });
    const [first, second] = state.customWords;
    state = reducer(state, { type: 'set-book', bookId });
    state = {
      ...state,
      cards: {
        [first.id]: { ...emptyCard(), introduced: true, stage: 3, due: now - DAY_MS, notebook: true, reviews: 2, updatedAt: now },
        [second.id]: { ...emptyCard(), notebook: false },
      },
    };
    expect(buildSession(state, now, false).some((item) => item.word.id === first.id && item.kind === 'review')).toBe(true);

    state = reducer(state, { type: 'kill', wordId: second.id, now: now + 2 });
    expect(state.cards[first.id]).toMatchObject({ introduced: true, killed: true, notebook: true, stage: 3, reviews: 2 });
    expect(state.cards[second.id]).toMatchObject({ introduced: true, killed: true, notebook: false, stage: 0, reviews: 0 });
    expect(isDue(state.cards[first.id], now + 2)).toBe(false);
    expect(isDue(state.cards[second.id], now + 2)).toBe(false);
    expect(isMastered(state.cards[second.id])).toBe(true);
    expect(stageLabel(state.cards[second.id])).toBe('已斩');
    const ids = buildSession(state, now + 2, false).map((item) => item.word.id);
    expect(ids).not.toContain(first.id);
    expect(ids).not.toContain(second.id);

    const rated = reducer(state, { type: 'rate', wordId: second.id, rating: 'good', kind: 'review', firstPass: false, now: now + 2 });
    expect(rated.cards[first.id].killed).toBe(true);
    expect(rated.cards[second.id].killed).toBe(true);

    const restored = reducer(state, { type: 'unkill', wordId: first.id, now: now + 3 });
    expect(restored.cards[first.id].killed).toBe(false);
    expect(restored.cards[second.id].killed).toBe(false);
    expect(restored.cards[first.id].introduced).toBe(true);
    expect(restored.cards[first.id].stage).toBe(3);
    expect(restored.cards[first.id].notebook).toBe(true);
    expect(restored.cards[second.id].notebook).toBe(false);
    expect(isDue(restored.cards[first.id], now + 3)).toBe(true);
    expect(buildSession(restored, now + 3, false).some((item) => item.word.id === first.id && item.kind === 'review')).toBe(true);
  });

  it('读档时保住斩掉的标记', () => {
    const sample = wordsInBook('n5')[0];
    const kept = sanitize(
      {
        settings: { bookId: 'n5', dailyNew: 10, autoSpeak: true, nickname: '同学' },
        srsVersion: 3,
        cards: {
          [sample.id]: {
            introduced: true,
            stage: 2,
            due: now,
            notebook: true,
            killed: true,
            lapses: 1,
            reviews: 2,
            correct: 1,
            updatedAt: now,
          },
        },
        today: { date: '2026-10-21', books: {} },
        activity: {},
      },
      now,
    );
    expect(kept.cards[sample.id].killed).toBe(true);
    expect(kept.cards[sample.id].notebook).toBe(true);
    expect(kept.cards[sample.id].stage).toBe(2);
    expect(kept.cards[sample.id].introduced).toBe(true);
    expect(isDue(kept.cards[sample.id], now)).toBe(false);

    const plain = sanitize(
      {
        settings: { bookId: 'n5', dailyNew: 10, autoSpeak: true, nickname: '同学' },
        cards: {
          [sample.id]: { introduced: true, stage: 2, due: now + DAY_MS, notebook: false, lapses: 0, reviews: 1, correct: 1, updatedAt: now },
        },
        today: { date: '2026-10-21', books: {} },
        activity: {},
      },
      now,
    );
    expect(plain.cards[sample.id].killed).toBe(false);
    expect(plain.cards[sample.id].stage).toBe(2);
    expect(plain.srsVersion).toBe(3);
  });

  it('巩固时再点记得，不会把间隔再推一档', () => {
    const word = wordsInBook('n5')[0];
    let state = reducer(freshState(now), { type: 'rate', wordId: word.id, rating: 'good', kind: 'new', firstPass: true, now });
    const due = state.cards[word.id].due;
    state = reducer(state, { type: 'rate', wordId: word.id, rating: 'good', kind: 'new', firstPass: false, schedule: false, now: now + 1000 });
    expect(state.cards[word.id].stage).toBe(1);
    expect(state.cards[word.id].due).toBe(due);
    state = reducer(state, { type: 'rate', wordId: word.id, rating: 'again', kind: 'new', firstPass: false, schedule: true, now: now + 2000 });
    expect(state.cards[word.id].stage).toBe(0);
    expect(state.cards[word.id].due).toBe(now + 2000);
  });
});
