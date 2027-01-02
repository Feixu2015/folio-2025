// Default music playlist — task F6 (自选歌单).
//
// Built-in entries are the three CC0 tracks that used to be hard-coded in
// Audio.js (Kounine: Sudo / Boy / Baguira). Paths are intentionally unchanged
// so existing static assets and saved preferences keep working.
//
// We Will Rock You is a *placeholder* only: the repository ships no audio and
// holds no licence for it. It stays visible in the UI (available:false) and is
// skipped by every playback path until the player imports a licensed local
// file through Audio.addLocalEntry().

export const DEFAULT_PLAYLIST = [
    {
        id: 'sudo',
        title: 'Sudo',
        artist: 'Kounine',
        path: 'sounds/musics/Sudo.mp3',
        license: 'CC0',
    },
    {
        id: 'boy',
        title: 'Boy',
        artist: 'Kounine',
        path: 'sounds/musics/Boy.mp3',
        license: 'CC0',
    },
    {
        id: 'baguira',
        title: 'Baguira',
        artist: 'Kounine',
        path: 'sounds/musics/Baguira.mp3',
        license: 'CC0',
    },
    {
        id: 'we-will-rock-you',
        title: 'We Will Rock You',
        artist: 'Queen',
        path: null,
        available: false,
        reason: 'copyright: 需本地导入授权音频',
    },
]

export default DEFAULT_PLAYLIST
