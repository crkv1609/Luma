import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system';
import { EditParams, DEFAULT_PARAMS, cloneParams, Preset } from './edit/params';

export type Flag = 'none' | 'pick' | 'reject';

export interface Photo {
  id: string;
  file: string; // file name inside PHOTO_DIR
  width: number;
  height: number;
  rating: number; // 0..5
  flag: Flag;
  tags: string[];
  edits: EditParams;
  addedAt: number;
}

export interface Album { id: string; name: string; photoIds: string[] }

export const PHOTO_DIR = `${FileSystem.documentDirectory}photos/`;
export const photoUri = (p: Photo) => PHOTO_DIR + p.file;

interface State {
  photos: Photo[];
  albums: Album[];
  presets: Preset[];
  clipboard: EditParams | null;
  addPhotos: (p: Photo[]) => void;
  removePhotos: (ids: string[]) => void;
  setEdits: (id: string, e: EditParams) => void;
  setRating: (ids: string[], r: number) => void;
  setFlag: (ids: string[], f: Flag) => void;
  addTag: (id: string, tag: string) => void;
  removeTag: (id: string, tag: string) => void;
  createAlbum: (name: string) => string;
  deleteAlbum: (id: string) => void;
  toggleInAlbum: (albumId: string, ids: string[]) => void;
  savePreset: (name: string, p: EditParams) => void;
  deletePreset: (name: string) => void;
  copyEdits: (id: string) => void;
  pasteEdits: (ids: string[]) => void;
}

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const newId = uid;

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      photos: [],
      albums: [],
      presets: [],
      clipboard: null,
      addPhotos: (p) => set((s) => ({ photos: [...p, ...s.photos] })),
      removePhotos: (ids) => {
        const gone = get().photos.filter((p) => ids.includes(p.id));
        gone.forEach((p) => FileSystem.deleteAsync(photoUri(p), { idempotent: true }).catch(() => {}));
        set((s) => ({
          photos: s.photos.filter((p) => !ids.includes(p.id)),
          albums: s.albums.map((a) => ({ ...a, photoIds: a.photoIds.filter((i) => !ids.includes(i)) })),
        }));
      },
      setEdits: (id, e) => set((s) => ({ photos: s.photos.map((p) => (p.id === id ? { ...p, edits: e } : p)) })),
      setRating: (ids, r) => set((s) => ({ photos: s.photos.map((p) => (ids.includes(p.id) ? { ...p, rating: r } : p)) })),
      setFlag: (ids, f) => set((s) => ({ photos: s.photos.map((p) => (ids.includes(p.id) ? { ...p, flag: f } : p)) })),
      addTag: (id, tag) => {
        const t = tag.trim().toLowerCase();
        if (!t) return;
        set((s) => ({ photos: s.photos.map((p) => (p.id === id && !p.tags.includes(t) ? { ...p, tags: [...p.tags, t] } : p)) }));
      },
      removeTag: (id, tag) =>
        set((s) => ({ photos: s.photos.map((p) => (p.id === id ? { ...p, tags: p.tags.filter((t) => t !== tag) } : p)) })),
      createAlbum: (name) => {
        const id = uid();
        set((s) => ({ albums: [...s.albums, { id, name: name.trim() || 'Untitled', photoIds: [] }] }));
        return id;
      },
      deleteAlbum: (id) => set((s) => ({ albums: s.albums.filter((a) => a.id !== id) })),
      toggleInAlbum: (albumId, ids) =>
        set((s) => ({
          albums: s.albums.map((a) => {
            if (a.id !== albumId) return a;
            const allIn = ids.every((i) => a.photoIds.includes(i));
            return {
              ...a,
              photoIds: allIn ? a.photoIds.filter((i) => !ids.includes(i)) : Array.from(new Set([...a.photoIds, ...ids])),
            };
          }),
        })),
      savePreset: (name, p) =>
        set((s) => ({
          presets: [
            ...s.presets.filter((x) => x.name !== name),
            { name, values: { ...cloneParams(p), mask: undefined, geo: undefined, spots: undefined } as any },
          ],
        })),
      deletePreset: (name) => set((s) => ({ presets: s.presets.filter((x) => x.name !== name) })),
      copyEdits: (id) => {
        const p = get().photos.find((x) => x.id === id);
        if (p) set({ clipboard: cloneParams(p.edits) });
      },
      pasteEdits: (ids) => {
        const c = get().clipboard;
        if (!c) return;
        set((s) => ({
          photos: s.photos.map((p) =>
            ids.includes(p.id) ? { ...p, edits: { ...cloneParams(c), geo: p.edits.geo, mask: p.edits.mask, spots: p.edits.spots ?? [] } } : p,
          ),
        }));
      },
    }),
    { name: 'lumen-catalog', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

export { DEFAULT_PARAMS };
