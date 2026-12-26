# SOH Stories

- SOH Stories live in their own tables (soh_stories, soh_story_sources for the Premium-only film link, soh_story_comments/likes, soh_story_plays), never in song_videos; wording and rules come from src/lib/sohStories.ts; films play in the StoryPlayerProvider overlay (src/components/soh/StoryPlayer.tsx), which pauses the song and is not a PlayerContext mode — why: film plays must never touch song counters, queues or daily limits, and the film link must stay unreadable to free listeners.
