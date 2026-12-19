'use client';

import {
  VOCAL_DELIVERIES,
  VOCAL_REGISTERS,
  VOCAL_STYLE_MAX,
  type VocalDelivery,
  type VocalGender,
  type VocalRegister,
} from '@/lib/create/vocalStyle';

export type VocalStyleValue = {
  description: string;
  gender: VocalGender | null;
  register: VocalRegister | null;
  delivery: VocalDelivery | null;
};

export function emptyVocalStyle(): VocalStyleValue {
  return { description: '', gender: null, register: null, delivery: null };
}

export function VocalStyleFields({
  value,
  onChange,
  disabled,
}: {
  value: VocalStyleValue;
  onChange: (value: VocalStyleValue) => void;
  disabled?: boolean;
}) {
  const chip = (on: boolean) =>
    `min-h-10 rounded-[10px] border px-3 text-xs ${
      on ? 'border-[#E8E6F2] bg-[#E8E6F2] text-[#0A0A10]' : 'border-[#2A2A38] text-[#F5F4F8]'
    }`;

  return (
    <div data-vocal-style-fields>
      <label className="text-sm font-medium text-[#F5F4F8]" htmlFor="vocal-style">
        Vocal style
      </label>
      <textarea
        id="vocal-style"
        rows={2}
        maxLength={VOCAL_STYLE_MAX}
        disabled={disabled}
        value={value.description}
        onChange={event => onChange({ ...value, description: event.target.value.slice(0, VOCAL_STYLE_MAX) })}
        placeholder="Smoky, close, a little tired"
        className="mt-2 w-full rounded-[12px] border border-white/10 bg-[#14141C] px-4 py-3 text-sm text-[#F5F4F8] placeholder:text-[#8B8896]"
      />
      <div className="mt-2 flex flex-wrap gap-2">
        {(['female', 'male'] as const).map(gender => (
          <button
            key={gender}
            type="button"
            disabled={disabled}
            aria-pressed={value.gender === gender}
            className={chip(value.gender === gender)}
            onClick={() => onChange({ ...value, gender: value.gender === gender ? null : gender })}
          >
            {gender === 'female' ? 'Female' : 'Male'}
          </button>
        ))}
        {VOCAL_REGISTERS.map(register => (
          <button
            key={register}
            type="button"
            disabled={disabled}
            aria-pressed={value.register === register}
            className={chip(value.register === register)}
            onClick={() => onChange({ ...value, register: value.register === register ? null : register })}
          >
            {register}
          </button>
        ))}
        {VOCAL_DELIVERIES.map(delivery => (
          <button
            key={delivery}
            type="button"
            disabled={disabled}
            aria-pressed={value.delivery === delivery}
            className={chip(value.delivery === delivery)}
            onClick={() => onChange({ ...value, delivery: value.delivery === delivery ? null : delivery })}
          >
            {delivery}
          </button>
        ))}
      </div>
    </div>
  );
}
