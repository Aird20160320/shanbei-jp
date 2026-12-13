import type { CourseProgress } from './lib/course';

export type Rating = 'again' | 'good';

export const DAILY_CHOICES = [10, 20, 30, 50, 100] as const;

export function isDailyNew(value: number): boolean {
  return (DAILY_CHOICES as readonly number[]).includes(value);
}

export type Sense = { pos: string; def: string };
export type Example = { jp: string; zh: string };

export type Word = {
  id: string;
  bookId: string;
  word: string;
  reading: string;
  tip: string;
  senses: Sense[];
  examples: Example[];
  synonyms: string[];
};

export type Book = {
  id: string;
  name: string;
  level: string;
  blurb: string;
  tint: string;
  ink: string;
  custom?: boolean;
};

export type Card = {
  introduced: boolean;
  stage: number;
  due: number;
  notebook: boolean;
  killed?: boolean;
  lapses: number;
  reviews: number;
  correct: number;
  updatedAt: number;
  reviewedAt: number;
};

export type BookDay = {
  newCount: number;
  reviewCount: number;
  reviewTarget: number;
  checkedIn: boolean;
};

export type DayRecord = {
  date: string;
  books: Record<string, BookDay>;
};

export type Activity = {
  newCount: number;
  reviewCount: number;
  checkedIn: boolean;
  again: number;
  hard: number;
  good: number;
  easy: number;
};

export type Settings = {
  bookId: string;
  dailyNew: number;
  autoSpeak: boolean;
  clozeExample: boolean;
  nickname: string;
};

export type State = {
  settings: Settings;
  course: CourseProgress;
  cards: Record<string, Card>;
  today: DayRecord;
  activity: Record<string, Activity>;
  customBooks: Book[];
  customWords: Word[];
  /** 3 = 按自然日复习。2 是分钟档，更早的档按天数迁移。 */
  srsVersion?: number;
};
