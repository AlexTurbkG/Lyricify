// The coloured wash at the top of a page, tinted by --accent (set on a parent
// via themeStyle()). Two slow-drifting glows sit on top of a flat wash, and
// every layer fades smoothly when the accent changes between songs.
export default function ThemeBackdrop({ height = 460 }: { height?: number }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 overflow-hidden" style={{ height }}>
      <div
        className="absolute inset-0 transition-colors duration-700 ease-out"
        style={{ backgroundColor: 'var(--accent)', opacity: 0.26 }}
      />
      <div
        className="anim-drift absolute -left-24 -top-32 h-[26rem] w-[26rem] rounded-full blur-3xl transition-colors duration-700 ease-out"
        style={{ backgroundColor: 'var(--accent)', opacity: 0.45 }}
      />
      <div
        className="anim-drift absolute -right-32 top-10 h-80 w-80 rounded-full blur-3xl transition-colors duration-700 ease-out"
        style={{ backgroundColor: 'var(--accent)', opacity: 0.25, animationDelay: '-9s' }}
      />
      <div
        className="absolute inset-0"
        style={{ background: 'linear-gradient(to bottom, rgba(18,18,18,0) 0%, #121212 100%)' }}
      />
    </div>
  );
}