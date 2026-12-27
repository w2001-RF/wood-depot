import { useState } from 'react';
import { useT } from '../../i18n';
import { formatNumber } from '../../utils/format';

interface NumberFieldProps {
  id: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (value: number) => void;
}

/**
 * Number input that lets people type freely. The raw text is kept while typing
 * and limits apply on blur: clamping each keystroke turned "15" into "45" (min 4).
 */
export function NumberField({ id, value, min, max, step, unit, onChange }: NumberFieldProps) {
  const { t, lang } = useT();
  const [draft, setDraft] = useState<string | null>(null);
  const parsed = draft === null || draft.trim() === '' ? null : Number(draft);
  const outOfRange = parsed !== null && (parsed < min || parsed > max);

  const type = (text: string) => {
    setDraft(text);
    const n = Number(text);
    if (text.trim() !== '' && n >= min && n <= max) onChange(n);
  };
  const commit = () => {
    if (parsed !== null && Number.isFinite(parsed)) onChange(Math.min(max, Math.max(min, parsed)));
    setDraft(null);
  };

  return (
    <>
      <div className="flex items-baseline gap-2">
        <input
          id={id}
          type="number"
          min={min}
          max={max}
          step={step}
          value={draft ?? value}
          onChange={(e) => type(e.target.value)}
          onBlur={commit}
          aria-invalid={outOfRange}
          aria-describedby={`${id}-range`}
          className="w-36 border-b-2 border-[#1c130d] bg-transparent font-display text-6xl font-black tabular-nums outline-none"
        />
        <span className="font-display text-3xl font-bold text-[#6b4428]">{unit}</span>
      </div>
      <p id={`${id}-range`} className={`mt-2 text-xs ${outOfRange ? 'font-bold text-[#a3392b]' : 'text-[#6b4428]'}`}>
        {t('config.range', { min: formatNumber(min, lang), max: `${formatNumber(max, lang)} ${unit}`.trim() })}
      </p>
    </>
  );
}
