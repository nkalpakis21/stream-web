/** Centered title bar matching the Chat tab header: 17px semibold, 52px tall. */
export function PageHeader({ title }: { title: string }) {
  return (
    <div className="page-header">
      <h1 className="page-header-title">{title}</h1>
    </div>
  );
}
