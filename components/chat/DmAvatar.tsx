import { getInitials } from '@/lib/utils/avatar';

/** Surface fill, Ice initial, 1px ring. Same face in the list and the thread. */
export function DmAvatar({ name, size = 24 }: { name: string; size?: number }) {
  return (
    <div
      data-dm-avatar=""
      className="flex flex-shrink-0 items-center justify-center rounded-full font-semibold"
      style={{
        width: size,
        height: size,
        background: '#14141C',
        color: '#E8E6F2',
        boxShadow: '0 0 0 1px #2A2A38',
        fontSize: size <= 24 ? 12 : 14,
      }}
      aria-hidden="true"
    >
      {getInitials(name)}
    </div>
  );
}
