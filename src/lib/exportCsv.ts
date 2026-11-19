export interface ExportTrack {
  id: string;
  title: string;
  artist: string;
  album?: string;
  hasLyrics?: boolean;
}

// Cells starting with = + - @ get executed as formulas by Excel/Sheets; a
// leading apostrophe makes them plain text.
const cell = (v: unknown): string => {
  let s = String(v ?? '');
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// The BOM makes Excel read the file as UTF-8 (otherwise Cyrillic/accents break).
export function tracksToCsv(tracks: ExportTrack[]): string {
  const rows: unknown[][] = [
    ['#', 'Title', 'Artist', 'Album', 'Spotify URL', 'Lyrics found'],
    ...tracks.map((t, i) => [i + 1, t.title, t.artist, t.album ?? '', `https://open.spotify.com/track/${t.id}`, t.hasLyrics ? 'yes' : 'no']),
  ];
  return '\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n');
}

export function safeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'playlist';
}

export function downloadTextFile(filename: string, content: string, mime = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
