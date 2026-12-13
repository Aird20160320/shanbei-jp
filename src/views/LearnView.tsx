import { useEffect, useRef, useState, type ReactNode } from 'react';
import { IconBookmark, IconClose, IconVolume } from '../components/Icons';
import { MeaningQuiz } from '../components/MeaningQuiz';
import { Highlight } from '../components/ui';
import { allWords, relatedWords, wordsForBook } from '../lib/catalog';
import { buildMeaningChoices, type MeaningChoice } from '../lib/choices';
import { clozeSentence } from '../lib/cloze';
import { advanceGroupedSession, buildSession, startGroupedSession, withoutWords, type GroupedCursor } from '../lib/session';
import { speak, stopSpeaking } from '../lib/speech';
import { formatChineseDate, previewDelay } from '../lib/srs';
import { dashboard } from '../lib/selectors';
import { useStore } from '../store';
import type { Rating } from '../types';
import { useUi } from '../ui';

const QUIZ_WRONG_PAUSE_MS = 1000;

const RATINGS: { id: Rating; label: string }[] = [
  { id: 'again', label: '不记得' },
  { id: 'good', label: '记得' },
];

export function LearnView({ extra }: { extra: boolean }) {
  const { state, dispatch } = useStore();
  const ui = useUi();
  const [cursor, setCursor] = useState<GroupedCursor>(() => startGroupedSession(buildSession(state, Date.now(), extra), extra));
  const [done, setDone] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [exampleOpen, setExampleOpen] = useState(false);
  const [killConfirming, setKillConfirming] = useState(false);
  const [quiz, setQuiz] = useState<MeaningChoice[] | null>(null);
  const [quizPick, setQuizPick] = useState<number | null>(null);
  const [counts, setCounts] = useState({ again: 0, good: 0, news: 0, reviews: 0 });
  const current = cursor.queue[0];
  const wordTotal = cursor.groups.reduce((sum, group) => sum + group.length, 0);

  const rateRef = useRef<(rating: Rating) => void>(() => undefined);
  const pickRef = useRef<(index: number) => void>(() => undefined);
  const quizRef = useRef<MeaningChoice[] | null>(null);
  const quizPickRef = useRef<number | null>(null);
  const quizLock = useRef(false);
  const quizTimer = useRef<number | null>(null);
  const revealRef = useRef<() => void>(() => undefined);
  revealRef.current = () => setRevealed(true);
  quizRef.current = quiz;
  quizPickRef.current = quizPick;

  useEffect(() => {
    setRevealed(false);
    setExampleOpen(false);
    setKillConfirming(false);
    setQuiz(null);
    setQuizPick(null);
    quizLock.current = false;
    return () => {
      if (quizTimer.current !== null) {
        window.clearTimeout(quizTimer.current);
        quizTimer.current = null;
      }
    };
  }, [current?.word.id, current?.passes, cursor.phase, cursor.groupIndex]);

  useEffect(() => {
    const ids = new Set(Object.entries(state.cards).filter(([, card]) => card.killed).map(([id]) => id));
    if (ids.size === 0) return;
    setCursor((existing) => withoutWords(existing, ids));
  }, [state.cards]);

  useEffect(() => {
    if (!current || !state.settings.autoSpeak) return;
    speak(current.word.reading);
    return () => stopSpeaking();
  }, [current, state.settings.autoSpeak]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
      if (!current) return;
      if (killConfirming) {
        if (event.key === 'Escape') {
          event.preventDefault();
          setKillConfirming(false);
        }
        return;
      }
      if (quizRef.current) {
        if (quizPickRef.current !== null || quizLock.current) return;
        const index = ['1', '2', '3', '4'].indexOf(event.key);
        if (index < 0 || index >= quizRef.current.length) return;
        event.preventDefault();
        pickRef.current(index);
        return;
      }
      if ((event.key === ' ' || event.key === 'Enter') && !revealed) {
        event.preventDefault();
        revealRef.current();
        return;
      }
      if (!revealed) return;
      const map: Record<string, Rating> = { '1': 'again', '2': 'good' };
      const rating = map[event.key];
      if (!rating) return;
      event.preventDefault();
      rateRef.current(rating);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [current, revealed, killConfirming]);

  function applyRating(rating: Rating) {
    if (!current) return null;
    const step = advanceGroupedSession(cursor, rating);
    dispatch({
      type: 'rate',
      wordId: current.word.id,
      rating,
      kind: current.kind,
      firstPass: step.firstPass,
      now: Date.now(),
      schedule: cursor.phase === 'learn' || rating === 'again',
    });
    setCounts((prev) => ({
      ...prev,
      [rating]: prev[rating] + 1,
      news: prev.news + (step.firstPass && current.kind === 'new' ? 1 : 0),
      reviews: prev.reviews + (step.firstPass && current.kind === 'review' ? 1 : 0),
    }));
    if (step.leftQueue) setDone((value) => value + 1);
    return step;
  }

  function commitRating(rating: Rating) {
    const step = applyRating(rating);
    if (step) setCursor(step.cursor);
  }

  function startMeaningQuiz() {
    if (!current) return;
    setQuizPick(null);
    setQuiz(buildMeaningChoices(current.word, wordsForBook(state, state.settings.bookId), allWords(state)));
  }

  function pickMeaning(index: number) {
    if (!quiz || quizLock.current) return;
    const choice = quiz[index];
    if (!choice) return;
    quizLock.current = true;
    if (choice.correct) {
      setQuiz(null);
      commitRating('good');
      return;
    }
    setQuizPick(index);
    const step = applyRating('again');
    if (quizTimer.current !== null) window.clearTimeout(quizTimer.current);
    quizTimer.current = window.setTimeout(() => {
      quizTimer.current = null;
      setQuiz(null);
      setQuizPick(null);
      if (step) setCursor(step.cursor);
    }, QUIZ_WRONG_PAUSE_MS);
  }

  function rate(rating: Rating) {
    if (!current || killConfirming || quiz || quizLock.current) return;
    if (rating === 'good') {
      startMeaningQuiz();
      return;
    }
    commitRating(rating);
  }

  function confirmKill() {
    if (!current) return;
    if (quizTimer.current !== null) {
      window.clearTimeout(quizTimer.current);
      quizTimer.current = null;
    }
    quizLock.current = false;
    setQuiz(null);
    setQuizPick(null);
    const ids = new Set(relatedWords(state, current.word).map((item) => item.id));
    dispatch({ type: 'kill', wordId: current.word.id, now: Date.now() });
    setKillConfirming(false);
    setDone((value) => value + 1);
    setCursor((existing) => withoutWords(existing, ids));
    ui.toast('已斩，这个词不再出现');
  }

  rateRef.current = rate;
  pickRef.current = pickMeaning;

  if (!current) {
    return <Summary total={wordTotal} counts={counts} extra={extra} />;
  }

  const card = state.cards[current.word.id];
  const stage = card?.stage ?? 0;
  const slots = wordTotal * 2;
  const progress = slots === 0 ? 0 : Math.round((done / slots) * 100);
  const before = cursor.groups.slice(0, cursor.groupIndex).reduce((sum, group) => sum + group.length, 0);
  const group = cursor.groups[cursor.groupIndex] ?? [];
  const indexInGroup = Math.max(0, group.findIndex((item) => item.word.id === current.word.id));
  const wordIndex = Math.min(wordTotal, before + indexInGroup + 1);
  const kindLabel = cursor.phase === 'consolidate' || current.passes > 0 ? '巩固' : current.kind === 'new' ? '新词' : '复习';

  return (
    <div className="learn">
      <header className="learn-top">
        <button className="icon-btn" type="button" onClick={() => ui.go('home')} aria-label="结束学习">
          <IconClose />
        </button>
        <div className="learn-progress" aria-hidden="true">
          <div style={{ width: `${progress}%` }} />
        </div>
        <span className="learn-count" aria-label={`第 ${wordIndex} 个，共 ${wordTotal} 个`}>
          {wordIndex}/{wordTotal}
        </span>
        <button className="kill-btn" type="button" onClick={() => setKillConfirming(true)}>
          斩
        </button>
        <button
          className={`icon-btn bookmark ${card?.notebook ? 'on' : ''}`}
          type="button"
          aria-label={card?.notebook ? '移出生词本' : '加入生词本'}
          aria-pressed={!!card?.notebook}
          onClick={() => {
            const next = !card?.notebook;
            dispatch({ type: 'toggle-notebook', wordId: current.word.id, now: Date.now() });
            ui.toast(next ? '已加入生词本' : '已移出生词本');
          }}
        >
          <IconBookmark filled={!!card?.notebook} />
        </button>
      </header>
      {killConfirming ? (
        <div className="kill-confirm">
          <p>斩掉之后这个词不再出现。</p>
          <div className="kill-confirm-actions">
            <button className="text-btn" type="button" onClick={() => setKillConfirming(false)}>
              取消
            </button>
            <button className="danger" type="button" onClick={confirmKill}>
              斩掉
            </button>
          </div>
        </div>
      ) : null}

      <div
        className={`learn-body ${revealed ? '' : 'is-hidden'}`}
        onClick={() => {
          if (!revealed) setRevealed(true);
        }}
      >
        <p className="kind-line">
          <span>{kindLabel}</span>
        </p>
        <h2 className="word-title">{current.word.word}</h2>
        <p className="phonetic-line">
          {revealed && current.word.reading !== current.word.word ? <span>{current.word.reading}</span> : null}
          <button
            className="speak-btn"
            type="button"
            aria-label="朗读"
            onClick={(event) => {
              event.stopPropagation();
              if (!speak(current.word.reading)) ui.toast('这台设备暂时不能朗读');
            }}
          >
            <IconVolume />
          </button>
        </p>

        {quiz ? (
          <MeaningQuiz choices={quiz} picked={quizPick} onPick={pickMeaning} />
        ) : revealed ? (
          <div className="meaning">
            {current.word.senses.map((sense) => (
              <p className="sense" key={sense.pos + sense.def}>
                <span>{sense.pos}</span>
                {sense.def}
              </p>
            ))}
            {current.word.examples.map((example, index) => {
              const cloze = state.settings.clozeExample && index === 0 ? clozeSentence(example.jp, current.word.word) : null;
              const masked = cloze != null && !exampleOpen;
              return (
                <blockquote className="example" key={example.jp}>
                  <p className="example-line">
                    <span className="example-jp">
                      {masked && cloze ? (
                        <ClozeText text={cloze} onReveal={() => setExampleOpen(true)} />
                      ) : (
                        <Highlight text={example.jp} word={current.word.word} />
                      )}
                      {masked ? (
                        <button
                          className="example-reveal"
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            setExampleOpen(true);
                          }}
                        >
                          看原句
                        </button>
                      ) : null}
                    </span>
                    <button
                      className="speak-btn"
                      type="button"
                      aria-label="朗读例句"
                      onClick={(event) => {
                        event.stopPropagation();
                        if (!speak(masked && cloze ? cloze : example.jp)) ui.toast('这台设备暂时不能朗读');
                      }}
                    >
                      <IconVolume />
                    </button>
                  </p>
                  <p>{example.zh}</p>
                </blockquote>
              );
            })}
            {current.word.synonyms.length > 0 ? (
              <p className="synonyms">
                相关
                {current.word.synonyms.map((item) => (
                  <span key={item}>{item}</span>
                ))}
              </p>
            ) : null}
            {current.word.tip ? <p className="tip">{current.word.tip}</p> : null}
          </div>
        ) : (
          <button
            className="recall"
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              setRevealed(true);
            }}
          >
            先回忆读音和意思，再点开
          </button>
        )}
      </div>

      {quiz ? null : revealed ? (
        <footer className="rates">
          <p className="kbd-hint">1 不记得 · 2 记得</p>
          <div className="rate-row">
            {RATINGS.map((item) => (
              <button className={`rate ${item.id}`} type="button" key={item.id} onClick={() => rate(item.id)}>
                <strong>{item.label}</strong>
                <span>{previewDelay(stage, item.id)}</span>
              </button>
            ))}
          </div>
        </footer>
      ) : (
        <footer className="reveal-foot">
          <p className="kbd-hint">空格键也可以显示释义</p>
          <button className="reveal-btn" type="button" onClick={() => setRevealed(true)}>
            显示释义
          </button>
        </footer>
      )}
    </div>
  );
}

function ClozeText({ text, onReveal }: { text: string; onReveal: () => void }) {
  const nodes: ReactNode[] = [];
  let last = 0;
  let index = 0;
  for (const match of text.matchAll(/\u3000+/g)) {
    const start = match.index ?? 0;
    if (start > last) nodes.push(<span key={`t-${index}`}>{text.slice(last, start)}</span>);
    nodes.push(
      <button
        key={`b-${index}`}
        className="cloze-blank"
        type="button"
        aria-label="看原句"
        onClick={(event) => {
          event.stopPropagation();
          onReveal();
        }}
      >
        {match[0]}
      </button>,
    );
    last = start + match[0].length;
    index += 1;
  }
  if (last < text.length) nodes.push(<span key={`t-${index}`}>{text.slice(last)}</span>);
  return <>{nodes}</>;
}

function Summary({
  total,
  counts,
  extra,
}: {
  total: number;
  counts: { again: number; good: number; news: number; reviews: number };
  extra: boolean;
}) {
  const { state } = useStore();
  const ui = useUi();
  const home = dashboard(state);
  const remaining = wordsForBook(state, state.settings.bookId).filter((word) => !state.cards[word.id]?.introduced).length;
  const empty = total === 0;
  const shortfall = Math.max(0, state.settings.dailyNew - home.newCount);

  async function copySummary() {
    const text = `每日日语 ${formatChineseDate()}\n新学 ${home.newCount} · 复习 ${home.reviewCount}\n连续 ${home.streak} 天`;
    try {
      await navigator.clipboard.writeText(text);
      ui.toast('今日小结已复制');
    } catch {
      ui.toast('没能复制，可以手动记一下');
    }
  }

  return (
    <section className="done">
      <div className={`seal ${home.checkedIn ? 'stamped' : ''}`}>{home.checkedIn ? '已打卡' : empty ? '今天' : '完成'}</div>
      <h2>{empty ? '这次暂时没有词' : home.checkedIn ? '今天的计划完成了' : '这次学完了'}</h2>
      <p className="done-lead">
        {empty
          ? extra
            ? '新词已经学完，去换一本词书吧。'
            : '新学名额和到期复习都空着。'
          : `这次新学 ${counts.news} 个，复习 ${counts.reviews} 个。记得会排到下一档，不记得会马上再认。`}
      </p>
      {!empty ? (
        <ul className="done-stats">
          <li>
            <b>{counts.again}</b>
            <span>不记得</span>
          </li>
          <li>
            <b>{counts.good}</b>
            <span>记得</span>
          </li>
        </ul>
      ) : null}
      <p className="done-today">
        今日新学 {home.newCount}/{state.settings.dailyNew}
        {home.checkedIn ? ' · 已计入连续打卡' : shortfall > 0 ? ` · 还差 ${shortfall} 个` : ''}
      </p>
      <button className="primary xl" type="button" onClick={() => ui.go('home')}>
        返回首页
      </button>
      {remaining > 0 ? (
        <button className="text-btn" type="button" onClick={() => ui.startLearn(true)}>
          再学 5 个
        </button>
      ) : null}
      <button className="text-btn quiet" type="button" onClick={() => void copySummary()}>
        复制今日小结
      </button>
    </section>
  );
}
