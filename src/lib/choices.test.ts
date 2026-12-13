import { describe, expect, it } from 'vitest';
import type { Word } from '../types';
import { buildMeaningChoices } from './choices';

function word(id: string, bookId: string, senses: { pos: string; def: string }[]): Word {
  return {
    id,
    bookId,
    word: id,
    reading: 'あ',
    tip: '',
    senses,
    examples: [],
    synonyms: [],
  };
}

const sense = (def: string, pos = '名') => ({ pos, def });

/** Fisher-Yates 在 random 恒为 1 时保持原顺序。 */
const keepOrder = () => 1;

describe('中文释义四选一', () => {
  it('同一本词书够用时给出一个正确答案和三个不同释义', () => {
    const target = word('t', 'b', [sense('吃', '动'), sense('食物')]);
    const book = [
      target,
      word('a', 'b', [sense('喝', '动')]),
      word('b', 'b', [sense('看')]),
      word('c', 'b', [sense('听')]),
      word('d', 'b', [sense('走')]),
    ];
    const outside = word('z', 'o', [sense('外来')]);
    const choices = buildMeaningChoices(target, book, [outside, ...book], keepOrder);

    expect(choices.map((choice) => choice.def)).toEqual(['吃', '喝', '看', '听']);
    expect(choices.map((choice) => choice.wordId)).toEqual(['t', 'a', 'b', 'c']);
    expect(choices.filter((choice) => choice.correct)).toEqual([
      { wordId: 't', pos: '动', def: '吃', correct: true },
    ]);
    expect(new Set(choices.map((choice) => choice.def)).size).toBe(4);
    expect(choices.some((choice) => choice.wordId === 'z' || choice.wordId === 'd')).toBe(false);
  });

  it('跳过相同释义，并从词的其他义项里找干扰项', () => {
    const target = word('t', 'b', [sense('吃')]);
    const book = [
      target,
      word('a', 'b', [sense(' 吃 '), sense('餐', '动')]),
      word('a2', 'b', [sense('吃'), sense('餐')]),
      word('b', 'b', [sense('喝')]),
      word('c', 'b', [sense('看')]),
    ];
    const choices = buildMeaningChoices(target, book, book, keepOrder);

    expect(choices.map((choice) => ({ id: choice.wordId, pos: choice.pos, def: choice.def }))).toEqual([
      { id: 't', pos: '名', def: '吃' },
      { id: 'a', pos: '动', def: '餐' },
      { id: 'b', pos: '名', def: '喝' },
      { id: 'c', pos: '名', def: '看' },
    ]);
  });

  it('词书里不够三个不同释义时，从全部词补足', () => {
    const target = word('t', 'b', [sense('正')]);
    const same = word('d', 'b', [sense('正')]);
    const bookOnly = word('a', 'b', [sense('甲')]);
    const book = [target, same, bookOnly];
    const outside = [
      word('o1', 'o', [sense('甲')]),
      word('o2', 'o', [sense('外二')]),
      word('o3', 'o', [sense('外三')]),
    ];
    const choices = buildMeaningChoices(target, book, [...outside, ...book], keepOrder);

    expect(choices.map((choice) => choice.def)).toEqual(['正', '甲', '外二', '外三']);
    expect(choices.map((choice) => choice.wordId)).toEqual(['t', 'a', 'o2', 'o3']);
    expect(choices.filter((choice) => choice.correct).map((choice) => choice.wordId)).toEqual(['t']);
  });

  it('全部词也不够时只返回现有的不同释义', () => {
    const target = word('t', 'b', [sense('正')]);
    const all = [target, word('a', 'o', [sense('正')]), word('b', 'o', [sense('甲')])];
    const choices = buildMeaningChoices(target, [target], all, keepOrder);

    expect(choices.map((choice) => choice.def)).toEqual(['正', '甲']);
    expect(choices[0]?.correct).toBe(true);
    expect(choices[1]?.correct).toBe(false);
  });

  it('一个词只贡献一个干扰项', () => {
    const target = word('t', 'b', [sense('正')]);
    const multi = word('a', 'b', [sense('甲'), sense('乙'), sense('丙')]);
    const choices = buildMeaningChoices(target, [target, multi], [target, multi], keepOrder);

    expect(choices.map((choice) => choice.def)).toEqual(['正', '甲']);
  });

  it('注入的随机函数决定干扰项和选项顺序', () => {
    const target = word('t', 'b', [sense('正')]);
    const book = [
      target,
      word('a', 'b', [sense('甲')]),
      word('b', 'b', [sense('乙')]),
      word('c', 'b', [sense('丙')]),
    ];
    const calls: number[] = [];
    const choices = buildMeaningChoices(target, book, book, () => {
      calls.push(0);
      return 0;
    });

    expect(calls.length).toBeGreaterThan(0);
    expect(choices.map((choice) => choice.wordId)).toEqual(['b', 'c', 'a', 't']);
    expect(choices.map((choice) => choice.correct)).toEqual([false, false, false, true]);
  });

  it('不改动传入的词表', () => {
    const target = word('t', 'b', [sense('正')]);
    const book = [target, word('a', 'b', [sense('甲')]), word('b', 'b', [sense('乙')]), word('c', 'b', [sense('丙')])];
    const snapshot = book.map((item) => item.id);
    buildMeaningChoices(target, book, book, () => 0);
    expect(book.map((item) => item.id)).toEqual(snapshot);
  });
});
