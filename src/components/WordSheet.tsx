import { useEffect, useState } from 'react';
import type { Word } from '../types';
import { books } from '../data/words';
import { findBook } from '../lib/catalog';
import { formatReviewDay, stageLabel } from '../lib/srs';
import { speak } from '../lib/speech';
import { useStore } from '../store';
import { useUi } from '../ui';
import { IconClose, IconVolume } from './Icons';
import { WordMemory } from './MemoryCurve';
import { Highlight } from './ui';

export function WordSheet({ word, onClose }: { word: Word; onClose: () => void }) {
  const { state, dispatch } = useStore();
  const ui = useUi();
  const card = state.cards[word.id];
  const book = findBook(state, word.bookId) ?? books[0];
  const [confirming, setConfirming] = useState(false);
  const [killing, setKilling] = useState(false);

  useEffect(() => {
    setConfirming(false);
    setKilling(false);
  }, [word.id]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="sheet-mask" onClick={onClose}>
      <section
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="word-sheet-title"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="sheet-top">
          <span className="sheet-book" style={{ color: book.tint }}>
            {book.name}
          </span>
          <button className="icon-btn" type="button" onClick={onClose} aria-label="关闭">
            <IconClose />
          </button>
        </header>

        <h2 id="word-sheet-title" className="word-title sheet-word">
          {word.word}
        </h2>
        <p className="phonetic-line">
          {word.reading !== word.word ? <span>{word.reading}</span> : null}
          <button
            className="speak-btn"
            type="button"
            aria-label="朗读"
            onClick={() => {
              if (!speak(word.reading)) ui.toast('这台设备暂时不能朗读');
            }}
          >
            <IconVolume />
          </button>
        </p>
        <p className="sheet-status">
          {card?.killed ? stageLabel(card) : card?.introduced ? `${stageLabel(card)} · ${formatReviewDay(card.due)}` : '还没有学过'}
        </p>
        {word.senses.map((sense) => (
          <p className="sense" key={sense.pos + sense.def}>
            <span>{sense.pos}</span>
            {sense.def}
          </p>
        ))}
        {word.examples.map((example) => (
          <blockquote className="example" key={example.jp}>
            <p className="example-line">
              <span className="example-jp">
                <Highlight text={example.jp} word={word.word} />
              </span>
              <button
                className="speak-btn"
                type="button"
                aria-label="朗读例句"
                onClick={() => {
                  if (!speak(example.jp)) ui.toast('这台设备暂时不能朗读');
                }}
              >
                <IconVolume />
              </button>
            </p>
            <p>{example.zh}</p>
          </blockquote>
        ))}
        {word.synonyms.length > 0 ? (
          <p className="synonyms">
            相关
            {word.synonyms.map((item) => (
              <span key={item}>{item}</span>
            ))}
          </p>
        ) : null}
        {word.tip ? <p className="tip">{word.tip}</p> : null}
        <WordMemory card={card} />
        <div className="spell-actions">
          <button
            className="primary"
            type="button"
            onClick={() => {
              const next = !card?.notebook;
              dispatch({ type: 'toggle-notebook', wordId: word.id, now: Date.now() });
              ui.toast(next ? '已加入生词本' : '已移出生词本');
            }}
          >
            {card?.notebook ? '移出生词本' : '加入生词本'}
          </button>
          {card?.killed ? (
            <button
              className="text-btn"
              type="button"
              onClick={() => {
                dispatch({ type: 'unkill', wordId: word.id, now: Date.now() });
                ui.toast('已撤销斩');
              }}
            >
              撤销斩
            </button>
          ) : (
            <button className="kill-btn" type="button" onClick={() => setKilling(true)}>
              斩
            </button>
          )}
        </div>
        {killing && !card?.killed ? (
          <div className="kill-confirm">
            <p>斩掉之后这个词不再出现。</p>
            <div className="kill-confirm-actions">
              <button className="text-btn" type="button" onClick={() => setKilling(false)}>
                取消
              </button>
              <button
                className="danger"
                type="button"
                onClick={() => {
                  dispatch({ type: 'kill', wordId: word.id, now: Date.now() });
                  setKilling(false);
                  ui.toast('已斩，这个词不再出现');
                }}
              >
                斩掉
              </button>
            </div>
          </div>
        ) : null}
        {book.custom ? (
          confirming ? (
            <div className="delete-confirm">
              <p>这个词和它的学习记录会从词书里消失。</p>
              <div className="spell-actions">
                <button className="text-btn" type="button" onClick={() => setConfirming(false)}>
                  取消
                </button>
                <button
                  className="danger"
                  type="button"
                  onClick={() => {
                    dispatch({ type: 'delete-word', wordId: word.id });
                    ui.toast('已从词书删除');
                    onClose();
                  }}
                >
                  删除
                </button>
              </div>
            </div>
          ) : (
            <button className="quiet-danger" type="button" onClick={() => setConfirming(true)}>
              从这本词书删除
            </button>
          )
        ) : null}
      </section>
    </div>
  );
}
