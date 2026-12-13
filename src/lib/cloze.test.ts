import { describe, expect, it } from 'vitest';
import { clozeSentence } from './cloze';

const blank = (length: number) => '\u3000'.repeat(length);

describe('例句挖空', () => {
  it('找得到词时换成全角空白', () => {
    expect(clozeSentence('朝はパンを食べる。', '食べる')).toBe(`朝はパンを${blank(3)}。`);
  });

  it('找不到词或没有例句时返回 null', () => {
    expect(clozeSentence('今日は晴れです。', '食べる')).toBeNull();
    expect(clozeSentence('', '食べる')).toBeNull();
    expect(clozeSentence(undefined, '食べる')).toBeNull();
    expect(clozeSentence(null, '〜さん')).toBeNull();
  });

  it('带〜的词按去掉波浪线后的写法挖空', () => {
    expect(clozeSentence('1年は12か月です', '〜か月')).toBe(`1年は12${blank(2)}です`);
    expect(clozeSentence('佐藤さん', '〜さん')).toBe(`佐藤${blank(2)}`);
    expect(clozeSentence('6時頃に起きる', '~頃')).toBe(`6時${blank(1)}に起きる`);
  });
});
