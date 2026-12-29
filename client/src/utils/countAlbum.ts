import { BACKEND } from "@/utils/api";

/*
  Tells the server an album page was opened, or a song (songId) was played. The
  server decides what counts: repeats, bots and the artist's own visits don't.
  The token is sent so it can recognise the artist and credit signed-in listeners.
*/
export const countAlbum = (albumId: string, token?: string, songId?: string) =>
  fetch(`${BACKEND}/api/public/album/${albumId}/${songId ? `song/${songId}/` : ""}view`, {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  }).catch(() => {});
