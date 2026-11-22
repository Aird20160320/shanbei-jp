import { books, isBookId, wordById, words } from '../data/words';
import type { Book, State, Word } from '../types';

/** 高级词书自动包含更低级别，这样 N5 学过的词在 N4 里会直接算已学。 */
const BOOK_SCOPE: Record<string, string[]> = {
  n5: ['n5'],
  n4: ['n5', 'n4'],
  n3: ['n5', 'n4', 'n3'],
  n2: ['n5', 'n4', 'n3', 'n2'],
  n1: ['n5', 'n4', 'n3', 'n2', 'n1'],
  daily: ['daily'],
};

export function bookScope(bookId: string): string[] {
  return BOOK_SCOPE[bookId] ?? [bookId];
}

export function allBooks(state: State): Book[] {
  return [...books, ...state.customBooks];
}

export function allWords(state: State): Word[] {
  return [...words, ...state.customWords];
}

export function findBook(state: State, id: string): Book | undefined {
  return allBooks(state).find((book) => book.id === id);
}

export function findWord(state: State, id: string): Word | undefined {
  return wordById[id] ?? state.customWords.find((word) => word.id === id);
}

export function wordsForBook(state: State, bookId: string): Word[] {
  const scope = new Set(bookScope(bookId));
  return allWords(state).filter((word) => scope.has(word.bookId));
}

export function relatedWords(state: State, word: Word): Word[] {
  return allWords(state).filter((item) => item.word === word.word && item.reading === word.reading);
}

export function isKnownBook(state: State, id: string): boolean {
  return isBookId(id) || state.customBooks.some((book) => book.id === id);
}

export function isCustomBook(state: State, id: string): boolean {
  return state.customBooks.some((book) => book.id === id);
}
