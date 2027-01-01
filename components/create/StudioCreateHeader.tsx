/** Shared Studio create title: STUDIO eyebrow, Figtree title, optional subtitle. */
export function StudioCreateHeader({
  title,
  subtitle,
}: {
  title: string;
  subtitle?: string | null;
}) {
  return (
    <header>
      <p className="text-xs font-medium uppercase tracking-[0.08em] text-logo">Studio</p>
      <h1 className="mt-1 font-playfair text-[27px] font-semibold tracking-tight text-[#F5F4F8] sm:text-[30px]">
        {title}
      </h1>
      {subtitle ? <p className="mt-2 text-sm leading-5 text-[#8B8896]">{subtitle}</p> : null}
    </header>
  );
}
