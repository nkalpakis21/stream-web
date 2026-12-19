import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';

export function BackChevron({
  href,
  className = '',
}: {
  href: string;
  className?: string;
}) {
  return (
    <Link
      href={href}
      aria-label="Back"
      className={`inline-flex h-11 w-11 items-center justify-center border-0 bg-transparent text-current transition-opacity hover:opacity-70 ${className}`.trim()}
    >
      <ChevronLeft className="h-5 w-5" aria-hidden="true" />
    </Link>
  );
}
