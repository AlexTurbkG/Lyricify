// Shared song pool for the daily challenge. Playlists are private per user,
// so the daily needs a pool everybody can draw from.
//
// APPEND ONLY: the daily shuffle depends on this list's order and length.
// Adding to the END is safe for future days (it changes which songs the
// shuffle can pick, so only add before a day starts, never mid-day).
// Reordering or removing entries changes today's challenge for everyone.

export interface PoolTrack {
  id: string;
  title: string;
  artist: string;
}

const RAW: [title: string, artist: string][] = [
  ['Bohemian Rhapsody', 'Queen'],
  ["Don't Stop Me Now", 'Queen'],
  ['Somebody to Love', 'Queen'],
  ['Blinding Lights', 'The Weeknd'],
  ['Starboy', 'The Weeknd'],
  ['Save Your Tears', 'The Weeknd'],
  ['Rolling in the Deep', 'Adele'],
  ['Someone Like You', 'Adele'],
  ['Hello', 'Adele'],
  ['Shape of You', 'Ed Sheeran'],
  ['Perfect', 'Ed Sheeran'],
  ['Thinking Out Loud', 'Ed Sheeran'],
  ['Shake It Off', 'Taylor Swift'],
  ['Blank Space', 'Taylor Swift'],
  ['Love Story', 'Taylor Swift'],
  ['bad guy', 'Billie Eilish'],
  ['Happier Than Ever', 'Billie Eilish'],
  ['Levitating', 'Dua Lipa'],
  ["Don't Start Now", 'Dua Lipa'],
  ['New Rules', 'Dua Lipa'],
  ['As It Was', 'Harry Styles'],
  ['Watermelon Sugar', 'Harry Styles'],
  ['Poker Face', 'Lady Gaga'],
  ['Bad Romance', 'Lady Gaga'],
  ['Yellow', 'Coldplay'],
  ['Viva la Vida', 'Coldplay'],
  ['Fix You', 'Coldplay'],
  ['Believer', 'Imagine Dragons'],
  ['Radioactive', 'Imagine Dragons'],
  ['Demons', 'Imagine Dragons'],
  ['Sugar', 'Maroon 5'],
  ['Memories', 'Maroon 5'],
  ['Uptown Funk', 'Mark Ronson'],
  ['Just the Way You Are', 'Bruno Mars'],
  ['Locked Out of Heaven', 'Bruno Mars'],
  ['Firework', 'Katy Perry'],
  ['Roar', 'Katy Perry'],
  ['Umbrella', 'Rihanna'],
  ['Diamonds', 'Rihanna'],
  ['Lose Yourself', 'Eminem'],
  ['Billie Jean', 'Michael Jackson'],
  ['Thriller', 'Michael Jackson'],
  ['Beat It', 'Michael Jackson'],
  ['Dancing Queen', 'ABBA'],
  ['Mamma Mia', 'ABBA'],
  ['Waterloo', 'ABBA'],
  ['Wonderwall', 'Oasis'],
  ["Don't Look Back in Anger", 'Oasis'],
  ['Smells Like Teen Spirit', 'Nirvana'],
  ['Come as You Are', 'Nirvana'],
  ['In the End', 'Linkin Park'],
  ['Numb', 'Linkin Park'],
  ['Basket Case', 'Green Day'],
  ['Boulevard of Broken Dreams', 'Green Day'],
  ["Don't Stop Believin'", 'Journey'],
  ['Rocket Man', 'Elton John'],
  ['Tiny Dancer', 'Elton John'],
  ['Let It Be', 'The Beatles'],
  ['Yesterday', 'The Beatles'],
  ['Hey Jude', 'The Beatles'],
  ['Stitches', 'Shawn Mendes'],
  ['Chandelier', 'Sia'],
  ['Circles', 'Post Malone'],
  ['Sunflower', 'Post Malone'],
  ['Someone You Loved', 'Lewis Capaldi'],
  ['drivers license', 'Olivia Rodrigo'],
  ['good 4 u', 'Olivia Rodrigo'],
  ['Say So', 'Doja Cat'],
  ['Flowers', 'Miley Cyrus'],
  ['Stay With Me', 'Sam Smith'],
  ['Somebody That I Used to Know', 'Gotye'],
  ['Let Her Go', 'Passenger'],
  ['Royals', 'Lorde'],
  ['Wake Me Up', 'Avicii'],
  ['Dreams', 'Fleetwood Mac'],
  ['Eye of the Tiger', 'Survivor'],
  ['Take On Me', 'a-ha'],
  ["Sweet Child o' Mine", "Guns N' Roses"],
  ["Livin' on a Prayer", 'Bon Jovi'],
  ['Wish You Were Here', 'Pink Floyd'],
  ['Hotel California', 'Eagles'],
  ['Girls Just Want to Have Fun', 'Cyndi Lauper'],
  ['Halo', 'Beyoncé'],
  ['Single Ladies', 'Beyoncé'],
  ["Hips Don't Lie", 'Shakira'],
  ['Sorry', 'Justin Bieber'],
  ['Love Yourself', 'Justin Bieber'],
  ['7 rings', 'Ariana Grande'],
  ['thank u, next', 'Ariana Grande'],
  ['Mr. Brightside', 'The Killers'],
  ['Do I Wanna Know', 'Arctic Monkeys'],
  ['Creep', 'Radiohead'],
  ['Californication', 'Red Hot Chili Peppers'],
  ['Stressed Out', 'Twenty One Pilots'],
  ['Dance Monkey', 'Tones and I'],
  ['Good as Hell', 'Lizzo'],
];

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export const DAILY_POOL: PoolTrack[] = RAW.map(([title, artist]) => ({
  id: `${slug(artist)}--${slug(title)}`,
  title,
  artist,
}));