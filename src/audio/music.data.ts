// Written by tools/assets/music.mjs: the music tracks in public/assets/audio/music/ (all from OpenGameArt; licences and credits in assets/manifest.json).
export type MusicRole = 'explore' | 'safe' | 'tension' | 'hunt' | 'story' | 'prologue';
export interface MusicTrack { role: MusicRole; loop: boolean; duration: number; title: string; author: string }
export const MUSIC_TRACKS: Record<string, MusicTrack> = {
  "explore_searching": {
    "role": "explore",
    "loop": true,
    "duration": 101.66,
    "title": "Searching",
    "author": "yd"
  },
  "explore_drone": {
    "role": "explore",
    "loop": true,
    "duration": 307.21,
    "title": "Dark Ambient Drone",
    "author": "Tsorthan Grove"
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
  }
};
