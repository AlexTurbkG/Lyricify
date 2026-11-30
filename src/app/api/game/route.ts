
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getPlaylist } from '@/lib/supabaseDb';
import { fetchLyrics } from '@/lib/lyrics';

const wordCount = (s: string) =>
  s.trim().split(/\s+/).filter(Boolean).length;

// Spotify joins credited artists with ", ", so the first one is the main act.
const primaryArtist = (artist: string) => artist.split(',')[0].trim();

function shuffle<T>(array: T[]): T[] {
  return [...array].sort(() => Math.random() - 0.5);
}

export async function GET(req: Request) {
  try {
    // Verify the user is logged in.
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: 'Please log in to play.' },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(req.url);
    const playlistId = searchParams.get('playlistId');
    const exclude = searchParams.get('exclude');

    if (!playlistId) {
      return NextResponse.json(
        { error: 'Playlist ID is required.' },
        { status: 400 }
      );
    }

    // RLS ensures the playlist belongs to the authenticated user.
    const playlist = await getPlaylist(playlistId);

    if (!playlist) {
      return NextResponse.json(
        { error: 'Playlist not found.' },
        { status: 404 }
      );
    }

    // Only use lyric lines that are authorized to be stored and used.
    const validTracks = playlist.tracks.filter(
      (track) => track.hasLyrics
    );

    if (validTracks.length < 4) {
      return NextResponse.json(
        {
          error:
            'This playlist does not have at least 4 tracks with usable authorized lyric data.',
        },
        { status: 400 }
      );
    }

    // 1. Select target track.
    const pool = validTracks.filter((track) => track.id !== exclude);
    const candidates = pool.length > 0 ? pool : validTracks;

    let targetTrack = candidates[
      Math.floor(Math.random() * candidates.length)
    ];

    let lyrics: string[] = [];

    try {
      lyrics = await fetchLyrics(
        targetTrack.title,
        targetTrack.artist
      );
    } catch (error) {
      console.error('Failed to fetch lyrics:', error);
    }

    if (!lyrics || lyrics.length < 4) {
      return NextResponse.json(
        { error: 'Could not retrieve lyrics for this round. Please try again.' },
        { status: 503 }
      );
    }

    // 2. Select 3 distractors from the same playlist.
    const otherTracks = validTracks.filter(
      (track) => track.id !== targetTrack.id
    );

    const distractors = shuffle(otherTracks).slice(0, 3);

    // 3. Create multiple-choice options.
    const options = shuffle([
      {
        title: targetTrack.title,
        artist: targetTrack.artist,
      },
      ...distractors.map((track) => ({
        title: track.title,
        artist: track.artist,
      })),
    ]);

    // 4. Create the Mode 1 snippet.
    const snippetIndex = Math.floor(
      Math.random() * (lyrics.length - 1)
    );

    const snippet = lyrics
      .slice(snippetIndex, snippetIndex + 2)
      .join(' / ');

    // 5. Create the Mode 2 question.
    const good: number[] = [];

    for (let i = 0; i < lyrics.length - 1; i++) {
      const answerWords = wordCount(lyrics[i + 1]);

      if (
        answerWords >= 3 &&
        answerWords <= 14 &&
        wordCount(lyrics[i]) >= 2
      ) {
        good.push(i);
      }
    }

    const choices =
      good.length > 0
        ? good
        : Array.from(
            { length: lyrics.length - 1 },
            (_, i) => i
          );

    const lineIndex =
      choices[Math.floor(Math.random() * choices.length)];

    const promptLine = lyrics[lineIndex];
    const nextPhrase = lyrics[lineIndex + 1];

    const contextLines = lyrics.slice(
      Math.max(0, lineIndex - 2),
      lineIndex
    );

        // 6. Create the Mode 3 question (guess the artist). It needs 4 different
    // main artists among the playable tracks; otherwise it's left out.
    const targetArtist = primaryArtist(targetTrack.artist);
    const otherArtists = new Map<string, string>();

    for (const track of validTracks) {
      const name = primaryArtist(track.artist);
      const key = name.toLowerCase();
      if (name && key !== targetArtist.toLowerCase() && !otherArtists.has(key)) {
        otherArtists.set(key, name);
      }
    }

    const mode3 =
      targetArtist && otherArtists.size >= 3
        ? {
            snippet,
            correctArtist: targetArtist,
            options: shuffle([
              targetArtist,
              ...shuffle([...otherArtists.values()]).slice(0, 3),
            ]),
          }
        : null;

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
      mode3,
    });
  } catch (err) {
    console.error('Error in /api/game GET route:', err);

    return NextResponse.json(
      { error: 'Failed to generate game round.' },
      { status: 500 }
    );
  }
}
