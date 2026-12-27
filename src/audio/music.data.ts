// Written by tools/assets/music.mjs: the music tracks in public/assets/audio/music/ (all from OpenGameArt; licences and credits in assets/manifest.json).
export type MusicRole = 'explore' | 'safe' | 'tension' | 'hunt' | 'story' | 'prologue' | 'menu' | 'credits';
export interface MusicTrack { role: MusicRole; loop: boolean; duration: number; title: string; author: string }
export const MUSIC_TRACKS: Record<string, MusicTrack> = {
  "explore_unsolved": {
    "role": "explore",
    "loop": true,
    "duration": 48.01,
    "title": "Unsolved Investigation",
    "author": "isaiah658"
  },
  "explore_echoes": {
    "role": "explore",
    "loop": true,
    "duration": 48,
    "title": "Echoes of the Past",
    "author": "isaiah658"
  },
  "explore_fading": {
    "role": "explore",
    "loop": true,
    "duration": 198.68,
    "title": "Fading Light",
    "author": "Hitctrl"
  },
  "safe_end_of_hope": {
    "role": "safe",
    "loop": true,
    "duration": 72.01,
    "title": "At the end of hope",
    "author": "Emma_MA"
  },
  "tension_insistent": {
    "role": "tension",
    "loop": true,
    "duration": 127.21,
    "title": "Insistent: background loop",
    "author": "yd"
  },
  "hunt_wastelands": {
    "role": "hunt",
    "loop": true,
    "duration": 320.51,
    "title": "Horror Atmosphere",
    "author": "Juhani Junkala (SubspaceAudio)"
  },
  "story_haunting_piano": {
    "role": "story",
    "loop": false,
    "duration": 58.47,
    "title": "Haunting piano",
    "author": "Emma_MA"
  },
  "prologue_amb": {
    "role": "prologue",
    "loop": false,
    "duration": 98.31,
    "title": "PS2 horror / mystery ambient theme",
    "author": "Tarush Singhal"
  },
  "menu_song21": {
    "role": "menu",
    "loop": true,
    "duration": 42.92,
    "title": "Mysterious Ambience (song21)",
    "author": "cynicmusic"
  },
  "credits_home": {
    "role": "credits",
    "loop": false,
    "duration": 194.01,
    "title": "I Want to go Home",
    "author": "Eldritch Grim (after \"Nostalgic Piano\" by Rafael Krux)"
  }
};
