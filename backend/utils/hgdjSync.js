/**
 * hgdjSync.js
 * ─────────────────────────────────────────────────────────────
 * Shared helpers to sync playlists and songs to HGDJLive API.
 * All functions are fail-safe: errors are logged but NEVER
 * bubble up to the calling controller so the main app response
 * is never affected.
 *
 * On the DJ panel the library is three levels deep:
 *   DJ name (playlist) → album (folder) → songs
 *
 * Playlist endpoint: https://hgdjlive.com/api/v1/noauth/playlist
 *   { _id, title, description, artist?, album?, cover?, coverEx?, isTemp? }
 *
 * Folder endpoint:   https://hgdjlive.com/api/v1/noauth/folder
 *   { playlistId, _id, name, cover?, coverEx?, songs? }
 *
 * Song endpoint:     https://hgdjlive.com/api/v1/noauth/song
 *   { _id, title, audio, audioEx, cover, coverEx, size, type,
 *     artist?, description?, duration?, album?, playlistId, folderId? }
 *
 * Playlists and songs live on DIFFERENT endpoints — posting a song
 * body to the playlist endpoint silently drops the track.
 * ─────────────────────────────────────────────────────────────
 */

const PLAYLIST_API =
  process.env.HGDJ_PLAYLIST_API || "https://hgdjlive.com/api/v1/noauth/playlist";

// Derived from the playlist URL so a single env override keeps both in sync.
const SONG_API =
  process.env.HGDJ_SONG_API || PLAYLIST_API.replace(/\/playlist\/?$/, "/song");

const FOLDER_API =
  process.env.HGDJ_FOLDER_API || PLAYLIST_API.replace(/\/playlist\/?$/, "/folder");

const DEFAULT_COVER = "/upload/cover/default.jpg";

// ─── Low-level POST helper ───────────────────────────────────
async function hgdjPost(url, body) {
  const resp = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  let payload = null;
  try {
    payload = await resp.json();
  } catch {
    /* non-JSON response */
  }

  // 409 means the record is already present — the desired end state, not a failure.
  if (resp.status === 409) {
    return { ...payload, alreadyExists: true };
  }

  if (!resp.ok) {
    const details = payload?.message || JSON.stringify(payload) || "";
    throw new Error(`HGDJLive API error ${resp.status}: ${details}`);
  }

  return payload;
}

// ─── Create / upsert a playlist on HGDJLive ──────────────────
/**
 * @param {object} data
 * @param {string} data._id         - MongoDB ObjectId string (used as playlist ID)
 * @param {string} data.title       - Playlist title
 * @param {string} data.description - Playlist description
 * @param {string} [data.artist]    - Artist name (optional)
 * @param {string} [data.album]     - Album name (optional)
 * @param {string} [data.cover]     - Cover image URL (optional)
 * @param {string} [data.coverEx]   - Cover extension e.g. "jpg" (optional)
 * @param {boolean} [data.isTemp]   - Temporary playlist flag (optional)
 * @returns {Promise<boolean>} true when the playlist exists on HGDJLive afterwards
 */
export async function syncPlaylist(data) {
  try {
    const body = {
      _id: String(data._id),
      title: data.title,
      // HGDJLive rejects a blank description, so never send one.
      description: data.description || data.title || "Synced from HGC Radio",
      ...(data.artist && { artist: data.artist }),
      ...(data.album && { album: data.album }),
      ...(data.cover && { cover: data.cover }),
      ...(data.coverEx && { coverEx: data.coverEx }),
      isTemp: data.isTemp ?? false,
    };

    const result = await hgdjPost(PLAYLIST_API, body);
    console.log(
      `[hgdjSync] Playlist synced${result?.alreadyExists ? " (already existed)" : ""}: ${data._id} — ${data.title}`
    );
    return true;
  } catch (err) {
    console.error(
      `[hgdjSync] syncPlaylist failed for ${data._id}:`,
      err?.message || err
    );
    return false;
  }
}

// ─── Add a song to a playlist on HGDJLive ────────────────────
/**
 * @param {object} data
 * @param {string} data._id        - Song ObjectId string
 * @param {string} data.title      - Song title
 * @param {string} data.audio      - Public audio URL
 * @param {string} [data.audioEx]  - Audio extension e.g. "mp3"
 * @param {string} data.cover      - Cover image URL
 * @param {string} [data.coverEx]  - Cover extension e.g. "jpg"
 * @param {number} [data.size]     - File size in bytes
 * @param {string} [data.type]     - MIME type e.g. "audio/mpeg"
 * @param {string} [data.artist]   - Artist name
 * @param {string} [data.description]
 * @param {number} [data.duration] - Duration in seconds
 * @param {string} [data.album]    - Album name
 * @param {string} data.playlistId - DJ playlist ObjectId string
 * @param {string} [data.folderId] - Album folder ObjectId inside that playlist
 * @returns {Promise<boolean>} true when the song exists on HGDJLive afterwards
 */
export async function syncSong(data) {
  try {
    if (!data.audio) {
      throw new Error("song has no audio URL");
    }

    const body = {
      _id: String(data._id),
      title: data.title,
      audio: data.audio,
      audioEx: data.audioEx || "mp3",
      cover: data.cover || DEFAULT_COVER,
      coverEx: data.coverEx || "jpg",
      // HGDJLive validates size/type as truthy, so fall back to non-zero values.
      size: data.size || 1,
      type: data.type || "audio/mpeg",
      description: data.description || data.title || "Synced from HGC Radio",
      playlistId: String(data.playlistId),
      ...(data.folderId && { folderId: String(data.folderId) }),
      ...(data.artist && { artist: data.artist }),
      ...(data.duration && { duration: data.duration }),
      ...(data.album && { album: data.album }),
    };

    const result = await hgdjPost(SONG_API, body);
    console.log(
      `[hgdjSync] Song synced${result?.alreadyExists ? " (already existed)" : ""}: ${data._id} — ${data.title} → playlist ${data.playlistId}${data.folderId ? ` / folder ${data.folderId}` : ""}`
    );
    return true;
  } catch (err) {
    console.error(
      `[hgdjSync] syncSong failed for ${data._id}:`,
      err?.message || err
    );
    return false;
  }
}

// ─── Remove a song from HGDJLive ─────────────────────────────
/**
 * Deletes a synced song so it disappears from the DJ panel, Go Live and Auto DJ.
 *
 * @param {string} songId - Song ObjectId string
 * @returns {Promise<boolean>} true when the song is absent on HGDJLive afterwards
 */
export async function deleteSongFromHGDJ(songId) {
  try {
    const url = `${SONG_API}?_id=${encodeURIComponent(String(songId))}`;
    const resp = await fetch(url, { method: "DELETE" });

    // 404 means it is already gone — the desired end state.
    if (!resp.ok && resp.status !== 404) {
      let details = "";
      try {
        details = (await resp.json())?.message || "";
      } catch {
        /* non-JSON response */
      }
      throw new Error(`HGDJLive API error ${resp.status}: ${details}`);
    }

    console.log(`[hgdjSync] Song removed: ${songId}`);
    return true;
  } catch (err) {
    console.error(
      `[hgdjSync] deleteSongFromHGDJ failed for ${songId}:`,
      err?.message || err
    );
    return false;
  }
}

// ─── Read a synced playlist back from HGDJLive ───────────────
/**
 * @param {string} playlistId
 * @returns {Promise<object|null>} the playlist with populated songs, or null
 */
async function fetchHGDJPlaylist(playlistId) {
  const url = `${PLAYLIST_API}?id=${encodeURIComponent(String(playlistId))}`;
  const resp = await fetch(url);

  if (resp.status === 404) return null;
  if (!resp.ok) {
    throw new Error(`HGDJLive API error ${resp.status}`);
  }

  const payload = await resp.json();
  return payload?.playlist || null;
}

const isObjectId = (value) => /^[a-fA-F0-9]{24}$/.test(String(value || ""));

// Artist may arrive as a user document, an ObjectId, or just a display name.
function readId(value) {
  if (!value) return "";
  if (typeof value === "string") return isObjectId(value) ? value : "";
  if (typeof value === "object") {
    if (value._id && isObjectId(value._id)) return String(value._id);
    if (isObjectId(value)) return String(value);
  }
  return "";
}

function readName(artist, album) {
  if (typeof artist === "string" && artist.trim() && !isObjectId(artist)) {
    return artist.trim();
  }
  if (artist && typeof artist === "object" && artist.name) {
    const name = String(artist.name).trim();
    if (name) return name;
  }
  if (album?.artist && typeof album.artist === "object" && album.artist.name) {
    const name = String(album.artist.name).trim();
    if (name) return name;
  }
  return "Artist";
}

// ─── Create / upsert an album folder inside a DJ playlist ───
/**
 * @param {object} data
 * @param {string} data.playlistId - DJ playlist ObjectId
 * @param {string} data._id        - Album ObjectId, used as the folder id
 * @param {string} data.name       - Album title
 * @param {string} [data.cover]
 * @param {string} [data.coverEx]
 * @returns {Promise<boolean>}
 */
export async function syncFolder(data) {
  try {
    const body = {
      playlistId: String(data.playlistId),
      _id: String(data._id),
      name: data.name,
      ...(data.cover && { cover: data.cover }),
      ...(data.coverEx && { coverEx: data.coverEx }),
    };

    await hgdjPost(FOLDER_API, body);
    console.log(
      `[hgdjSync] Folder synced: ${data._id} — ${data.name} → playlist ${data.playlistId}`
    );
    return true;
  } catch (err) {
    console.error(
      `[hgdjSync] syncFolder failed for ${data._id}:`,
      err?.message || err
    );
    return false;
  }
}

// ─── Remove a leftover album-level playlist ──────────────────
/**
 * Older syncs created one playlist per album. Once that album lives as a
 * folder under the DJ, the old playlist is removed. Songs are not deleted.
 * A playlist that already contains folders is left alone.
 *
 * @param {string} playlistId
 * @returns {Promise<boolean>}
 */
async function deletePlaylistFromHGDJ(playlistId) {
  try {
    const url = `${PLAYLIST_API}?id=${encodeURIComponent(String(playlistId))}`;
    const resp = await fetch(url, { method: "DELETE" });

    if (resp.status === 404) return true;
    if (!resp.ok) {
      let details = "";
      try {
        details = (await resp.json())?.message || "";
      } catch {
        /* non-JSON response */
      }
      throw new Error(`HGDJLive API error ${resp.status}: ${details}`);
    }

    console.log(`[hgdjSync] Legacy album playlist removed: ${playlistId}`);
    return true;
  } catch (err) {
    console.error(
      `[hgdjSync] deletePlaylistFromHGDJ failed for ${playlistId}:`,
      err?.message || err
    );
    return false;
  }
}

// ─── Sync a full album under its DJ ──────────────────────────
/**
 * Called when admin approves an album, and again whenever an approved album's
 * songs or details change, so the HGC DJ panel and Go Live stay in step.
 *
 * Layout on the panel:
 *   DJ name (playlist) → this album (folder) → its songs
 *
 * 1. Creates/updates the DJ's playlist (id = artist user id, title = DJ name).
 * 2. Creates/updates this album as a folder inside that playlist.
 * 3. Creates/updates every song in that folder.
 * 4. Removes songs from the folder that are no longer in the album.
 * 5. Deletes the old standalone album playlist, once the move succeeded,
 *    so existing albums stop showing as their own top-level playlists.
 *
 * @param {object} album - Mongoose Album document
 * @param {object|string} [artist] - Artist user, or a display name
 * @returns {Promise<{playlist: boolean, folder: boolean, synced: number, failed: number, removed: number}>}
 */
export async function syncAlbumToHGDJ(album, artist) {
  // Albums imported FROM the DJ panel are already there. Pushing them back
  // would duplicate them for DJs, or take over the original panel playlist.
  if (album?.source === "panel") {
    console.log(`[hgdjSync] Skipped ${album._id} — imported from the DJ panel, already there`);
    return { playlist: true, folder: true, synced: 0, failed: 0, removed: 0, skipped: "imported from DJ panel" };
  }

  const artistId = readId(artist) || readId(album?.artist);
  const artistName = readName(artist, album);
  const folderId = String(album._id);
  const songs = Array.isArray(album.songs) ? album.songs : [];

  if (!artistId) {
    console.error(
      `[hgdjSync] Album sync aborted for ${folderId} — artist id missing`
    );
    return { playlist: false, folder: false, synced: 0, failed: songs.length, removed: 0 };
  }

  const playlistOk = await syncPlaylist({
    _id: artistId,
    title: artistName,
    description: `Albums by ${artistName}`,
    artist: artistName,
    isTemp: false,
  });

  if (!playlistOk) {
    console.error(
      `[hgdjSync] Album sync aborted for ${folderId} — DJ playlist could not be created`
    );
    return { playlist: false, folder: false, synced: 0, failed: songs.length, removed: 0 };
  }

  const folderOk = await syncFolder({
    playlistId: artistId,
    _id: folderId,
    name: album.title,
    cover: album.coverImg || "",
    coverEx: "jpg",
  });

  // Without the folder the songs would land loose on the DJ playlist.
  if (!folderOk) {
    console.error(
      `[hgdjSync] Album sync aborted for ${folderId} — album folder could not be created under ${artistName}`
    );
    return { playlist: false, folder: false, synced: 0, failed: songs.length, removed: 0 };
  }

  let synced = 0;
  let failed = 0;

  for (const song of songs) {
    const ok = await syncSong({
      _id: String(song._id),
      title: song.name || song.title || "Untitled",
      audio: song.url,
      audioEx: "mp3",
      cover: album.coverImg || "",
      coverEx: "jpg",
      type: "audio/mpeg",
      duration: song.duration || 0,
      artist: artistName,
      album: album.title,
      playlistId: artistId,
      folderId,
    });
    ok ? synced++ : failed++;
  }

  const removed = await pruneRemovedSongs(
    artistId,
    folderId,
    songs.map((s) => String(s._id))
  );

  // The previous layout was one playlist per album. Drop it only after every
  // track made it into the DJ's folder, so a partial sync cannot hide songs.
  if (failed === 0 && artistId !== folderId) {
    await deletePlaylistFromHGDJ(folderId);
  }

  console.log(
    `[hgdjSync] Album sync complete for ${folderId} under ${artistName}: ${synced} synced, ${failed} failed, ${removed} removed of ${songs.length} song(s)`
  );

  return { playlist: true, folder: true, synced, failed, removed };
}

// ─── Drop synced songs the album no longer contains ──────────
/**
 * Only this album's folder is pruned. The DJ playlist holds every album, so
 * comparing against the whole playlist would delete other albums' tracks.
 *
 * @param {string} playlistId
 * @param {string} folderId
 * @param {string[]} keepIds - Song ids the album currently contains
 * @returns {Promise<number>} count of songs removed
 */
async function pruneRemovedSongs(playlistId, folderId, keepIds) {
  try {
    const playlist = await fetchHGDJPlaylist(playlistId);
    const folder = (playlist?.folders || []).find(
      (item) => String(item?._id) === String(folderId)
    );
    if (!folder || !Array.isArray(folder.songs)) return 0;

    const keep = new Set(keepIds.map(String));
    const stale = folder.songs
      .map((song) => String(song?._id || song))
      .filter((id) => id && !keep.has(id));

    let removed = 0;
    for (const id of stale) {
      if (await deleteSongFromHGDJ(id)) removed++;
    }
    return removed;
  } catch (err) {
    console.error(
      `[hgdjSync] pruneRemovedSongs failed for ${playlistId}/${folderId}:`,
      err?.message || err
    );
    return 0;
  }
}
