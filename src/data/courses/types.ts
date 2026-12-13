export type Level = '初级Ⅰ' | '初级Ⅱ' | 'A1' | 'A2' | 'B1' | 'B2';

export type Phrase = [japanese: string, kana: string, chinese: string];
export type Question = {
  prompt: string;
  options: [answer: string, distractor: string, distractor: string];
  why: string;
};

export type Lesson = {
  id: string;
  title: string;
  goal: string;
  dialogue: Phrase[];
  words: Phrase[];
  pattern: string;
  note: string;
  example: Phrase;
  questions: [comprehension: Question, application: Question];
  task: string;
  model: Phrase;
};

export type Unit = {
  title: string;
  lessons: Lesson[];
};
