// The coloured wash at the top of a page, tinted by --accent (set on a parent
// via themeStyle()). Colour fades smoothly when the accent changes.
export default function ThemeBackdrop({ height = 460 }: { height?: number }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0" style={{ height }}>
      <div
        className="absolute inset-0 transition-colors duration-700 ease-out"
        style={{ backgroundColor: 'var(--accent)', opacity: 0.42 }}
      />
      <div
        className="absolute inset-0"
        style={{ background: 'linear-gradient(to bottom, rgba(18,18,18,0) 0%, #121212 100%)' }}
      />
    </div>
  );
}
