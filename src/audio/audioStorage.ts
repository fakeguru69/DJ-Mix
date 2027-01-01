import { DEMO_TRACKS } from '../data/djCatalog';
import type { Playlist, Track } from '../types/dj';

const STORAGE_TRACKS_KEY = 'cueflow_tracks_v1';
const STORAGE_PLAYLISTS_KEY = 'cueflow_playlists_v1';
const STORAGE_ACTIVE_PLAYLIST_KEY = 'cueflow_active_playlist_v1';

const DB_NAME = 'cueflow_audio_db';
const STORE_NAME = 'blobs';
const META_STORE = 'meta';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
      if (!db.objectStoreNames.contains(META_STORE)) {
        db.createObjectStore(META_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet<T>(store: string, key: string): Promise<T | null> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    const res = await new Promise<T | undefined>((resolve, reject) => {
      const tx = db!.transaction(store, 'readonly');
      const req = tx.objectStore(store).get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => reject(req.error);
    });
    return res ?? null;
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

async function idbPut(store: string, key: string, value: unknown): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(store, 'readwrite');
      tx.objectStore(store).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
    });
  } catch {
    // ignore
  } finally {
    db?.close();
  }
}

export async function saveAudioBlob(trackId: string, arrayBuffer: ArrayBuffer, mimeType: string): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({ data: arrayBuffer, mimeType }, trackId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Audio save transaction aborted'));
    });
  } catch {
    // Gracefully skip if browser storage quota or private mode blocks IndexedDB
  } finally {
    db?.close();
  }
}

export async function loadAudioBlob(trackId: string): Promise<ArrayBuffer | null> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    const res = await new Promise<{ data: ArrayBuffer } | undefined>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(trackId);
      req.onsuccess = () => resolve(req.result as { data: ArrayBuffer } | undefined);
      req.onerror = () => reject(req.error);
    });
    return res ? res.data.slice(0) : null;
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

export async function deleteAudioBlob(trackId: string): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db!.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(trackId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // ignore
  } finally {
    db?.close();
  }
}


/**
 * Returns local track ids whose audio is no longer in storage. It only looks the
 * ids up, without loading the audio. If storage cannot be read, nothing counts as
 * missing: a passing storage error must never remove songs from the library.
 */
export async function findMissingLocalTracks(tracks: { id: string; source: string }[]): Promise<string[]> {
  const local = tracks.filter((t) => t.source === 'local').map((t) => t.id);
  if (local.length === 0) return [];
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
      const req = db!.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).getAllKeys();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const stored = new Set(keys);
    return local.filter((id) => !stored.has(id));
  } catch {
    return [];
  } finally {
    db?.close();
  }
}

export const DEFAULT_PLAYLISTS: Playlist[] = [
  {
    id: 'pl-club-showcase',
    name: 'Late Night Showcase',
    description: 'Cross-genre demo set showcasing scratches, fake-out drops, backspins & bass swaps.',
    trackIds: DEMO_TRACKS.map((t) => t.id),
    orderMode: 'ordered',
    mixPersona: 'adaptive',
    wildness: 'showcase',
    lengthMode: 'quick',
    mixBars: 'auto',
    fxLayers: { riserRoll: true, subBoom: true, reverseSwell: true },
    transitionOverrides: {
      'demo-hiphop->demo-deephouse': {
        technique: 'scratch_cut',
        bars: 2,
        scratchPattern: 'chirp',
        entryPoint: 'beat1',
        fx: { riserRoll: true, subBoom: true, reverseSwell: true },
      },
      'demo-techhouse->demo-festival': {
        technique: 'fakeout_drop',
        bars: 4,
        entryPoint: 'drop',
        fx: { riserRoll: true, subBoom: true, reverseSwell: true },
      },
    },
    createdAt: 1,
  },
  {
    id: 'pl-smooth-flow',
    name: 'Smooth Blends',
    description: 'Longer key-matched house blends & reverb space drops.',
    trackIds: ['demo-deephouse', 'demo-techhouse', 'demo-festival'],
    orderMode: 'harmonic',
    mixPersona: 'chill_harmonic',
    wildness: 'smooth',
    lengthMode: 'full',
    mixBars: 'auto',
    fxLayers: { riserRoll: false, subBoom: true, reverseSwell: true },
    transitionOverrides: {},
    createdAt: 2,
  },
];

export function loadPersistedState(): {
  tracks: Track[];
  playlists: Playlist[];
  activePlaylistId: string;
} {
  let tracks: Track[] = DEMO_TRACKS;
  let playlists: Playlist[] = DEFAULT_PLAYLISTS;
  let activePlaylistId = DEFAULT_PLAYLISTS[0].id;

  try {
    const rawTracks = localStorage.getItem(STORAGE_TRACKS_KEY);
    if (rawTracks) {
      const parsed = JSON.parse(rawTracks) as Track[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        // Ensure demo covers always reflect current bundled asset paths
        const merged = [...DEMO_TRACKS.map((dt) => {
          const saved = parsed.find((p) => p.id === dt.id);
          if (!saved) return dt;
          // Keep the measurements. The catalog still owns the title, art and written cues.
          return {
            ...dt,
            waveformPeaks: saved.waveformPeaks?.length ? saved.waveformPeaks : dt.waveformPeaks,
            analysisVersion: saved.analysisVersion,
            duration: saved.duration || dt.duration,
            barEnergy: saved.barEnergy,
            barBass: saved.barBass,
            barVocal: saved.barVocal,
            gainTrim: saved.gainTrim,
            gridOffsetSec: saved.gridOffsetSec,
            phraseBar: saved.phraseBar,
            hasDrop: saved.hasDrop ?? dt.hasDrop,
          };
        })];
        const locals = parsed.filter((p) => p.source === 'local');
        // Real songs are already measured. The five studio demos are what the
        // counter keeps coming back for, so they leave once a library exists.
        tracks = locals.length > 0 ? locals : merged;
      }
    }
  } catch {
    tracks = DEMO_TRACKS;
  }

  try {
    const rawPl = localStorage.getItem(STORAGE_PLAYLISTS_KEY);
    if (rawPl) {
      const parsed = JSON.parse(rawPl) as Playlist[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        const demoIds = new Set(DEMO_TRACKS.map((t) => t.id));
        const dropDemos = tracks.some((t) => t.source === 'local');
        playlists = parsed.map((pl) =>
          dropDemos ? { ...pl, trackIds: pl.trackIds.filter((id) => !demoIds.has(id)) } : pl
        );
      }
    }
  } catch {
    playlists = DEFAULT_PLAYLISTS;
  }

  try {
    const rawActive = localStorage.getItem(STORAGE_ACTIVE_PLAYLIST_KEY);
    if (rawActive && playlists.some((p) => p.id === rawActive)) {
      activePlaylistId = rawActive;
    } else {
      activePlaylistId = playlists[0].id;
    }
  } catch {
    activePlaylistId = playlists[0].id;
  }

  return { tracks, playlists, activePlaylistId };
}

export function persistTracks(tracks: Track[]): void {
  try {
    localStorage.setItem(STORAGE_TRACKS_KEY, JSON.stringify(tracks));
  } catch {
    // ignore quota errors
  }
  // also write to IndexedDB so a single track can be updated without wiping the library
  void idbPut(META_STORE, 'tracks', tracks);
}

export async function loadTracksFromIdb(): Promise<Track[] | null> {
  return idbGet<Track[]>(META_STORE, 'tracks');
}

export function persistPlaylists(playlists: Playlist[]): void {
  try {
    localStorage.setItem(STORAGE_PLAYLISTS_KEY, JSON.stringify(playlists));
  } catch {
    // ignore quota errors
  }
}

export function persistActivePlaylistId(id: string): void {
  try {
    localStorage.setItem(STORAGE_ACTIVE_PLAYLIST_KEY, id);
  } catch {
    // ignore
  }
}
