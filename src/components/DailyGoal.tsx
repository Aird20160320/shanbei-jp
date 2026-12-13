import { DAILY_CHOICES } from '../types';
import { useStore } from '../store';
import { useUi } from '../ui';

export function DailyGoal({ hint }: { hint?: string }) {
  const { state, dispatch } = useStore();
  const ui = useUi();
  const current = state.settings.dailyNew;

  function apply(count: number) {
    if (count === current) return;
    dispatch({ type: 'set-daily', dailyNew: count, now: Date.now() });
    ui.toast(`每天新学 ${count} 个`);
  }

  return (
    <div className="daily-goal">
      <div className="meter-top">
        <span>每天新词</span>
        <strong>{current} 个</strong>
      </div>
      <div className="choices" role="group" aria-label="每天新词数量">
        {DAILY_CHOICES.map((count) => (
          <button
            key={count}
            type="button"
            className={current === count ? 'chip on' : 'chip'}
            aria-pressed={current === count}
            onClick={() => apply(count)}
          >
            {count}
          </button>
        ))}
      </div>
      {hint ? <p className="meter-hint">{hint}</p> : null}
    </div>
  );
}
