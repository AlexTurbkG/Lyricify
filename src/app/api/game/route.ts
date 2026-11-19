import { NextResponse } from 'next/server';
import { readDb } from '@/lib/jsonDb';

const wordCount = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

function shuffle<T>(array: T[]): T[] {
  return [...array].sort(() => Math.random() - 0.5);
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const playlistId = searchParams.get('playlistId');
    const exclude = searchParams.get('exclude'); // previous round's track id

    if (!playlistId) {
      return NextResponse.json({ error: 'Playlist ID is required' }, { status: 400 });
    }

    const db = await readDb();
    const playlist = db.playlists.find((p: any) => p.id === playlistId);

    if (!playlist) {
      return NextResponse.json({ error: 'Playlist not found' }, { status: 404 });
    }

    // Filter tracks in this playlist that have at least 4 valid lyric lines
    const validTracks = playlist.tracks.filter(
      (t: any) => Array.isArray(t.lyrics) && t.lyrics.length >= 4
    );

    if (validTracks.length < 4) {
      return NextResponse.json(
        { error: 'Playlist needs at least 4 tracks with lyrics to generate game rounds.' },
        { status: 400 }
      );
    }

    // 1. Select target track from this playlist
    // (don't serve the same song twice in a row when there's a choice)
    const pool = validTracks.filter((t: any) => t.id !== exclude);
    const candidates = pool.length > 0 ? pool : validTracks;
    const targetTrack = candidates[Math.floor(Math.random() * candidates.length)];

    // 2. Select 3 distractor tracks strictly from the same playlist
    const otherTracks = validTracks.filter((t: any) => t.id !== targetTrack.id);
    const distractors = shuffle(otherTracks).slice(0, 3);

    // 3. Create shuffled multiple choice options
    const options = shuffle([
      { title: targetTrack.title, artist: targetTrack.artist },
      ...distractors.map((t: any) => ({ title: t.title, artist: t.artist })),
    ]);

    // 4. Extract snippet for Mode 1 (2 consecutive lines from target track lyrics)
    const lyrics: string[] = targetTrack.lyrics ?? [];
    const snippetIndex = Math.floor(Math.random() * (lyrics.length - 1));
    const snippet = lyrics.slice(snippetIndex, snippetIndex + 2).join(' / ');

    // 5. Extract prompt line & next line for Mode 2 (Finish the Lyric)
    // Prefer lines that make a fair question: a prompt with some substance and
    // an answer of 3-14 words (not a one-word "Yeah" or a whole paragraph).
    const good: number[] = [];
    for (let i = 0; i < lyrics.length - 1; i++) {
      const answerWords = wordCount(lyrics[i + 1]);
      if (answerWords >= 3 && answerWords <= 14 && wordCount(lyrics[i]) >= 2) good.push(i);
    }
    const choices = good.length > 0 ? good : Array.from({ length: lyrics.length - 1 }, (_, i) => i);
    const lineIndex = choices[Math.floor(Math.random() * choices.length)];
    const promptLine = lyrics[lineIndex];
    const nextPhrase = lyrics[lineIndex + 1];
    const contextLines = lyrics.slice(Math.max(0, lineIndex - 2), lineIndex); // up to 2 lines before the prompt

    return NextResponse.json({
      targetTrack: {
        id: targetTrack.id,
        title: targetTrack.title,
        artist: targetTrack.artist,
        albumArt: targetTrack.albumArt,
        previewUrl: targetTrack.previewUrl,
      },
      mode1: {
        snippet,
        options,
      },
      mode2: {
        promptLine,
        nextPhrase,
        contextLines,
      },
    });
  } catch (err: any) {
    console.error('Error in /api/game GET route:', err);
    return NextResponse.json({ error: 'Failed to generate game round' }, { status: 500 });
  }
}