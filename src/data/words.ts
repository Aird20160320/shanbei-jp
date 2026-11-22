import type { Book, Word } from '../types';
import vocab from './vocab.json';

export const books: Book[] = [
  {
    id: 'n5',
    name: 'N5 核心词汇',
    level: 'N5',
    blurb: '入门约 800 词。先把读音和意思一起记住。',
    tint: '#0d9a62',
    ink: '#e9fff4',
  },
  {
    id: 'n4',
    name: 'N4 核心词汇',
    level: 'N4',
    blurb: '含 N5，合计约 1500 词。N5 学过的会直接算已学。',
    tint: '#0f6e8c',
    ink: '#e7f7fb',
  },
  {
    id: 'n3',
    name: 'N3 核心词汇',
    level: 'N3',
    blurb: '含 N5–N4，合计约 3400 词。低级已学会自动带上。',
    tint: '#1f4d3a',
    ink: '#e7f3ec',
  },
  {
    id: 'n2',
    name: 'N2 核心词汇',
    level: 'N2',
    blurb: '含 N5–N3，合计约 6600 词。低级已学会自动带上。',
    tint: '#3d5a80',
    ink: '#edf3fb',
  },
  {
    id: 'n1',
    name: 'N1 核心词汇',
    level: 'N1',
    blurb: '含 N5–N2，合计约 1 万词。低级已学会自动带上。',
    tint: '#5c4b7a',
    ink: '#f3eef8',
  },
  {
    id: 'daily',
    name: '日常会话',
    level: '日常',
    blurb: '打招呼、问路、点餐时可以直接说出口的说法。',
    tint: '#c47b2b',
    ink: '#fff6ea',
  },
];

export function isBookId(id: string): boolean {
  return books.some((book) => book.id === id);
}

export const words: Word[] = vocab as Word[];

export const wordById: Record<string, Word> = Object.fromEntries(words.map((word) => [word.id, word]));

export function wordsInBook(bookId: string): Word[] {
  return words.filter((word) => word.bookId === bookId);
}

export function bookById(bookId: string): Book {
  return books.find((book) => book.id === bookId) ?? books[0];
}
