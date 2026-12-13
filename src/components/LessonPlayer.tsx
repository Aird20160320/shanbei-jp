import { useEffect, useRef, useState } from 'react';
import type { Lesson, Level, Phrase, Question } from '../data/courses/types';
import { shuffle } from '../lib/choices';
import { jlptOf, lessonNumber, steps } from '../lib/course';
import { speak, stopSpeaking } from '../lib/speech';
import { useStore } from '../store';
import { useUi } from '../ui';
import { IconBack, IconVolume } from './Icons';

function Line({ phrase, kana = true, translation = true }: {
  phrase: Phrase;
  kana?: boolean;
  translation?: boolean;
}) {
  const [jp, reading, zh] = phrase;
  const { toast } = useUi();
  return (
    <div className="lesson-line">
      <div>
        <strong lang="ja">{jp}</strong>
        {kana && jp !== reading ? <small lang="ja">{reading}</small> : null}
        {translation ? <span>{zh}</span> : null}
      </div>
      <button
        type="button"
        className="speak-btn"
        aria-label={`朗读：${jp}`}
        onClick={() => { if (!speak(jp)) toast('当前设备不支持朗读'); }}
      >
        <IconVolume />
      </button>
    </div>
  );
}

function Dialogue({ lesson, level }: { lesson: Lesson; level: Level }) {
  const [kana, setKana] = useState(level !== 'B1' && level !== 'B2');
  const [translation, setTranslation] = useState(false);
  return (
    <>
      <div className="lesson-controls">
        <button type="button" className={`chip${kana ? ' on' : ''}`} aria-pressed={kana} onClick={() => setKana(!kana)}>假名</button>
        <button type="button" className={`chip${translation ? ' on' : ''}`} aria-pressed={translation} onClick={() => setTranslation(!translation)}>中文</button>
      </div>
      {lesson.dialogue.map((phrase, index) => (
        <div className={`lesson-bubble${index % 2 ? ' reply' : ''}`} key={index}>
          <b>{index % 2 ? 'B' : 'A'}</b>
          <Line phrase={phrase} kana={kana} translation={translation} />
        </div>
      ))}
    </>
  );
}

function Quiz({ question, onPass }: { question: Question; onPass: () => void }) {
  const [options] = useState(() => shuffle(question.options));
  const [choice, setChoice] = useState<string>();
  const passed = choice === question.options[0];
  return (
    <>
      <h3>{question.prompt}</h3>
      {options.map((option, index) => (
        <button
          className="lesson-option"
          type="button"
          key={option}
          disabled={passed}
          data-result={choice === option ? (passed ? 'correct' : 'wrong') : undefined}
          onClick={() => {
            setChoice(option);
            if (option === question.options[0]) onPass();
          }}
        >
          <b>{'ABC'[index]}</b>{option}
        </button>
      ))}
      <div role="status">
        {choice ? (
          <p className={`lesson-feedback${passed ? '' : ' wrong'}`}>
            <strong>{passed ? '答对了！' : '再试一次。'}</strong>{question.why}
          </p>
        ) : null}
      </div>
    </>
  );
}

function MatchWords({ words, onPass }: { words: Phrase[]; onPass: () => void }) {
  const [round, setRound] = useState(0);
  const rounds = Math.ceil(words.length / 3);
  return (
    <>
      {rounds > 1 && <p className="eyebrow" role="status">第 {round + 1} / {rounds} 组</p>}
      <MatchRound
        key={round}
        words={words.slice(round * 3, round * 3 + 3)}
        onPass={() => round + 1 === rounds ? onPass() : setRound(round + 1)}
      />
    </>
  );
}

function MatchRound({ words, onPass }: { words: Phrase[]; onPass: () => void }) {
  const [meanings] = useState(() => shuffle(words));
  const [word, setWord] = useState<Phrase>();
  const [matched, setMatched] = useState<Phrase[]>([]);
  const [wrong, setWrong] = useState(false);
  function match(meaning: Phrase) {
    if (word !== meaning) {
      setWrong(true);
      return;
    }
    const updated = [...matched, word];
    setMatched(updated);
    setWord(undefined);
    setWrong(false);
    if (updated.length === words.length) onPass();
  }
  return (
    <>
      <h3>先选日语，再选对应的中文。</h3>
      <div className="lesson-pairs">
        <div>
          {words.map((item) => (
            <button
              key={item[0]}
              type="button"
              lang="ja"
              disabled={matched.includes(item)}
              aria-pressed={word === item}
              onClick={() => { setWord(item); setWrong(false); }}
            >
              {matched.includes(item) ? '✓ ' : ''}{item[0]}
            </button>
          ))}
        </div>
        <div>
          {meanings.map((item) => (
            <button
              key={item[2]}
              type="button"
              disabled={!word || matched.includes(item)}
              data-matched={matched.includes(item)}
              onClick={() => match(item)}
            >
              {matched.includes(item) ? '✓ ' : ''}{item[2]}
            </button>
          ))}
        </div>
      </div>
      <p className={`lesson-feedback${wrong ? ' wrong' : ''}`} role="status">
        {wrong ? `「${word?.[0]}」不是这个意思，再选一次。` :
          matched.length === words.length ? '全部配对正确！' : `已配对 ${matched.length} / ${words.length}`}
      </p>
    </>
  );
}

type PlayerProps = {
  lesson: Lesson;
  level: Level;
  initialStep: number;
  next?: Lesson;
  onOpen: (lesson: Lesson) => void;
  onExit: () => void;
};

export function LessonPlayer({ lesson, level, initialStep, next, onOpen, onExit }: PlayerProps) {
  const { dispatch } = useStore();
  const [step, setStep] = useState(initialStep);
  const [passed, setPassed] = useState(false);
  const heading = useRef<HTMLElement>(null);
  const stage = steps[step];
  const finished = step === steps.length;
  const canContinue = stage === '情景对话' || stage === '词句讲解' || passed;

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'start' });
    return stopSpeaking;
  }, [step]);

  function moveTo(index: number) {
    if (index > step) dispatch({ type: 'course-step', lessonId: lesson.id, count: index });
    setPassed(false);
    setStep(index);
  }

  return (
    <article className="lesson-player">
      <header ref={heading} tabIndex={-1}>
        <button className="lesson-back" type="button" onClick={onExit}><IconBack />课程目录</button>
        <span>{level} · {jlptOf(lesson)} · 第 {lessonNumber(lesson)} 课</span>
      </header>
      <section className="panel">
        <h1>{lesson.title}</h1>
        <p className="page-lead">{lesson.goal}</p>
        <div className="lesson-steps" aria-hidden="true">
          {steps.map((name, i) => <span key={name} className={i <= step ? 'filled' : ''} />)}
        </div>
        {finished ? (
          <div className="lesson-finish">
            <h2>本课已完成</h2>
            <p>记住今天的句型。</p>
            <div className="lesson-note">
              <strong lang="ja">{lesson.pattern}</strong>
              <Line phrase={lesson.example} />
            </div>
            {next ? (
              <button type="button" className="primary" onClick={() => onOpen(next)}>
                继续第 {lessonNumber(next)} 课 · {next.title}
              </button>
            ) : <p>{level} 的课程已全部完成。</p>}
            <button type="button" className="text-btn" onClick={onExit}>返回课程目录</button>
          </div>
        ) : (
          <>
            <div className="lesson-body" key={stage}>
              <h2>{step + 1} / {steps.length} · {stage}</h2>
              {stage === '情景对话' && (
                <>
                  <Dialogue lesson={lesson} level={level} />
                  {lesson.id.startsWith('m2-') && (
                    <details className="course-sources">
                      <summary>预习本课 · {lesson.pattern} · {lesson.words.length} 个重点词</summary>
                      <p>{lesson.note}</p>
                      {lesson.words.map((word) => <Line key={word[0]} phrase={word} />)}
                    </details>
                  )}
                </>
              )}
              {stage === '读懂对话' && <Quiz question={lesson.questions[0]} onPass={() => setPassed(true)} />}
              {stage === '词句讲解' && (
                <>
                  <div className="lesson-note">
                    <strong lang="ja">{lesson.pattern}</strong>
                    <p>{lesson.note}</p>
                    <Line phrase={lesson.example} />
                  </div>
                  {lesson.words.map((word) => <Line key={word[0]} phrase={word} />)}
                </>
              )}
              {stage === '词义配对' && <MatchWords words={lesson.words} onPass={() => setPassed(true)} />}
              {stage === '换个场景' && <Quiz question={lesson.questions[1]} onPass={() => setPassed(true)} />}
            </div>
            <footer>
              {step > 0 && <button type="button" className="lesson-back" onClick={() => moveTo(step - 1)}><IconBack />上一步</button>}
              <button type="button" className="primary" disabled={!canContinue} onClick={() => moveTo(step + 1)}>
                {step === steps.length - 1 ? '完成本课' : '下一步'}
              </button>
            </footer>
          </>
        )}
      </section>
    </article>
  );
}
