import type { MeaningChoice } from '../lib/choices';

export function MeaningQuiz({
  choices,
  picked,
  onPick,
}: {
  choices: MeaningChoice[];
  picked: number | null;
  onPick: (index: number) => void;
}) {
  const locked = picked !== null;
  return (
    <div className="meaning-quiz">
      <p className="quiz-lead">{locked ? '答错了，正确答案已标出' : '选出正确的中文意思'}</p>
      <div className="quiz-options" role="group" aria-label="中文意思">
        {choices.map((choice, index) => {
          const showCorrect = locked && choice.correct;
          const showWrong = locked && index === picked && !choice.correct;
          const className = ['quiz-option', showCorrect ? 'is-correct' : '', showWrong ? 'is-wrong' : ''].filter(Boolean).join(' ');
          return (
            <button
              key={`${choice.wordId}-${index}`}
              className={className}
              type="button"
              disabled={locked}
              onClick={() => onPick(index)}
            >
              <span className="quiz-key">{index + 1}</span>
              {choice.pos ? <span className="quiz-pos">{choice.pos}</span> : null}
              <span className="quiz-def">{choice.def}</span>
            </button>
          );
        })}
      </div>
      <p className="kbd-hint">按 1 到 4 选择</p>
    </div>
  );
}
