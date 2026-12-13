import type { Word } from '../types';

export type MeaningChoice = {
  wordId: string;
  pos: string;
  def: string;
  correct: boolean;
};

const DISTRACTOR_COUNT = 3;

export function buildMeaningChoices(
  word: Word,
  bookWords: Word[],
  allWords: Word[],
  random: () => number = Math.random,
): MeaningChoice[] {
  const correctSense = firstSense(word);
  const correct: MeaningChoice = {
    wordId: word.id,
    pos: correctSense?.pos ?? '',
    def: correctSense?.def ?? '',
    correct: true,
  };
  const usedIds = new Set<string>([word.id]);
  const usedDefs = new Set<string>();
  if (correct.def) usedDefs.add(correct.def);

  const fromBook = shuffle(distractorsFrom(bookWords, usedIds, usedDefs), random);
  const chosen = fromBook.slice(0, DISTRACTOR_COUNT);
  for (const choice of chosen) {
    usedIds.add(choice.wordId);
    usedDefs.add(choice.def);
  }

  if (chosen.length < DISTRACTOR_COUNT) {
    const fromAll = shuffle(distractorsFrom(allWords, usedIds, usedDefs), random);
    chosen.push(...fromAll.slice(0, DISTRACTOR_COUNT - chosen.length));
  }

  return shuffle([correct, ...chosen], random);
}

function firstSense(word: Word): { pos: string; def: string } | undefined {
  for (const sense of word.senses) {
    const def = sense.def.trim();
    if (!def) continue;
    return { pos: sense.pos.trim(), def };
  }
  return undefined;
}

function distractorsFrom(words: Word[], usedIds: Set<string>, usedDefs: Set<string>): MeaningChoice[] {
  const seenIds = new Set(usedIds);
  const seenDefs = new Set(usedDefs);
  const found: MeaningChoice[] = [];
  for (const item of words) {
    if (seenIds.has(item.id)) continue;
    let picked: { pos: string; def: string } | undefined;
    for (const sense of item.senses) {
      const def = sense.def.trim();
      if (!def || seenDefs.has(def)) continue;
      picked = { pos: sense.pos.trim(), def };
      break;
    }
    if (!picked) continue;
    seenIds.add(item.id);
    seenDefs.add(picked.def);
    found.push({ wordId: item.id, pos: picked.pos, def: picked.def, correct: false });
  }
  return found;
}

export function shuffle<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = randomIndex(random, i + 1);
    const current = copy[i];
    const other = copy[j];
    if (current === undefined || other === undefined) continue;
    copy[i] = other;
    copy[j] = current;
  }
  return copy;
}

function randomIndex(random: () => number, span: number): number {
  const raw = random();
  const value = Number.isFinite(raw) ? raw : 0;
  const index = Math.floor(value * span);
  if (index <= 0) return 0;
  if (index >= span) return span - 1;
  return index;
}
