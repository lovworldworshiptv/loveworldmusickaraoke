import { supabase } from "@/integrations/supabase/client";

export const LYRICS_UPDATED_EVENT = "lw-lyrics-updated";

export interface LyricsUpdatedDetail {
  songId: string;
  languageCode: string;
  lyricsLrc?: string | null;
  lyricsText?: string | null;
}

/** Updates an already-open player without interrupting its audio. */
export function announceLyricsUpdate(detail: LyricsUpdatedDetail) {
  window.dispatchEvent(new CustomEvent<LyricsUpdatedDetail>(LYRICS_UPDATED_EVENT, { detail }));
}

/**
 * The songs row supplies the default English lyrics to every song list. Keep its
 * English child row in step so language-aware playback cannot return an older copy.
 */
export async function saveDefaultLyrics(
  songId: string,
  lyricsLrc: string | null,
  lyricsText?: string | null,
  flags?: { isMachineTranslated: boolean; isVerified: boolean },
): Promise<{ message: string } | null> {
  const songValues: { lyrics_lrc: string | null; lyrics_text?: string | null } = { lyrics_lrc: lyricsLrc };
  if (lyricsText !== undefined) songValues.lyrics_text = lyricsText;

  const { error } = await supabase.from("songs").update(songValues).eq("id", songId);
  if (error) return error;

  announceLyricsUpdate({ songId, languageCode: "en", lyricsLrc, lyricsText });

  const childValues: {
    song_id: string;
    language_code: string;
    lyrics_lrc: string | null;
    lyrics_text?: string | null;
    is_machine_translated?: boolean;
    is_verified?: boolean;
    updated_at: string;
  } = {
    song_id: songId,
    language_code: "en",
    lyrics_lrc: lyricsLrc,
    updated_at: new Date().toISOString(),
  };
  if (lyricsText !== undefined) childValues.lyrics_text = lyricsText;
  if (flags) {
    childValues.is_machine_translated = flags.isMachineTranslated;
    childValues.is_verified = flags.isVerified;
  }

  const { error: childError } = await supabase.from("song_lyrics").upsert(childValues, {
    onConflict: "song_id,language_code",
  });
  return childError;
}
