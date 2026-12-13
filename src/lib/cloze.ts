import { splitHighlight } from './highlight';

const BLANK = '\u3000';

/** 把例句日语里的目标词换成全角空白。没有例句，或句子里找不到这个词时返回 null。 */
export function clozeSentence(sentence: string | undefined | null, word: string): string | null {
  if (!sentence) return null;
  const token = word.replace(/[〜~]/g, '');
  if (!token) return null;
  const parts = splitHighlight(sentence, token);
  if (!parts.some((part) => part.hit)) return null;
  return parts.map((part) => (part.hit ? BLANK.repeat(part.text.length) : part.text)).join('');
}
