import './sound-wave-loader.css';

export function SoundWaveLoader({
  size = 'md',
  className = '',
}: {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  return (
    <span className={`sound-wave sound-wave-${size} ${className}`.trim()} aria-hidden>
      <span />
      <span />
      <span />
      <span />
    </span>
  );
}
