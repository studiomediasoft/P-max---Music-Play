export const COVER_ART = {
  default: '/src/assets/images/album_cover_default_1798564494327.jpg',
  night: '/src/assets/images/playlist_cover_night_1798564493713.jpg',
  acoustic: '/src/assets/images/playlist_cover_acoustic_1798564495337.jpg',
  drive: '/src/assets/images/playlist_cover_drive_1798564494537.jpg',
} as const;

export const COVER_OPTIONS: { id: string; label: string; url: string }[] = [
  { id: 'default', label: 'Estúdio', url: COVER_ART.default },
  { id: 'night', label: 'Noite', url: COVER_ART.night },
  { id: 'acoustic', label: 'Vinil', url: COVER_ART.acoustic },
  { id: 'drive', label: 'Estrada', url: COVER_ART.drive },
];

export function pickCoverByIndex(index: number): string {
  const list = [COVER_ART.default, COVER_ART.acoustic, COVER_ART.night, COVER_ART.drive];
  return list[Math.abs(index) % list.length];
}
