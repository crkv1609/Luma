import React, { useMemo, useState } from 'react';
import {
  View, Text, FlatList, Pressable, Image, StyleSheet, Alert, TextInput, ScrollView, useWindowDimensions, ActivityIndicator,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system';
import { useStore, Photo, photoUri, PHOTO_DIR, newId } from '../store';
import { DEFAULT_PARAMS, cloneParams, isEdited } from '../edit/params';
import { C } from '../ui/theme';

const COLS = 3;

export function Library({ onOpen }: { onOpen: (id: string) => void }) {
  const { photos, albums, clipboard } = useStore();
  const st = useStore.getState;
  const { width } = useWindowDimensions();
  const size = width / COLS;

  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [minRating, setMinRating] = useState(0);
  const [flagFilter, setFlagFilter] = useState<'all' | 'pick' | 'reject'>('all');
  const [albumFilter, setAlbumFilter] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^#/, '');
    const album = albums.find((a) => a.id === albumFilter);
    return photos.filter((p) => {
      if (p.rating < minRating) return false;
      if (flagFilter !== 'all' && p.flag !== flagFilter) return false;
      if (album && !album.photoIds.includes(p.id)) return false;
      if (q && !p.tags.some((t) => t.includes(q))) return false;
      return true;
    });
  }, [photos, albums, query, minRating, flagFilter, albumFilter]);

  const importPhotos = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: true,
      selectionLimit: 50,
      quality: 1,
    });
    if (res.canceled) return;
    setImporting(true);
    try {
      await FileSystem.makeDirectoryAsync(PHOTO_DIR, { intermediates: true }).catch(() => {});
      const added: Photo[] = [];
      for (const a of res.assets) {
        // Re-encoding bakes EXIF orientation into the pixels so geometry math is correct.
        const out = await ImageManipulator.manipulateAsync(a.uri, [], { compress: 1, format: ImageManipulator.SaveFormat.JPEG });
        const id = newId();
        const file = `${id}.jpg`;
        await FileSystem.moveAsync({ from: out.uri, to: PHOTO_DIR + file });
        added.push({
          id, file, width: out.width, height: out.height, rating: 0, flag: 'none', tags: [],
          edits: cloneParams(DEFAULT_PARAMS), addedAt: Date.now(),
        });
      }
      st().addPhotos(added);
    } catch (e: any) {
      Alert.alert('Import failed', String(e?.message || e));
    } finally {
      setImporting(false);
    }
  };

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const selecting = selected.length > 0;

  const rateSelected = () =>
    Alert.alert('Rate', undefined, [
      ...[1, 2, 3, 4, 5].map((n) => ({ text: '★'.repeat(n), onPress: () => st().setRating(selected, n) })),
      { text: 'Clear', onPress: () => st().setRating(selected, 0) },
      { text: 'Cancel', style: 'cancel' as const },
    ]);

  const flagSelected = () =>
    Alert.alert('Flag', undefined, [
      { text: 'Pick', onPress: () => st().setFlag(selected, 'pick') },
      { text: 'Reject', onPress: () => st().setFlag(selected, 'reject') },
      { text: 'Unflag', onPress: () => st().setFlag(selected, 'none') },
      { text: 'Cancel', style: 'cancel' },
    ]);

  const albumSelected = () =>
    Alert.alert('Add / remove from album', undefined, [
      ...albums.slice(0, 6).map((a) => ({ text: a.name, onPress: () => st().toggleInAlbum(a.id, selected) })),
      {
        text: 'New album…',
        onPress: () =>
          Alert.prompt?.('New album', 'Name', (name) => {
            const id = st().createAlbum(name || 'Untitled');
            st().toggleInAlbum(id, selected);
          }),
      },
      { text: 'Cancel', style: 'cancel' },
    ]);

  const deleteSelected = () =>
    Alert.alert(`Delete ${selected.length} photo(s)?`, 'This removes them from Lumen (your camera roll is untouched).', [
      { text: 'Delete', style: 'destructive', onPress: () => { st().removePhotos(selected); setSelected([]); } },
      { text: 'Cancel', style: 'cancel' },
    ]);

  const newAlbum = () =>
    Alert.prompt
      ? Alert.prompt('New album', 'Name', (name) => st().createAlbum(name || 'Untitled'))
      : st().createAlbum(`Album ${albums.length + 1}`);

  const renderItem = ({ item }: { item: Photo }) => {
    const on = selected.includes(item.id);
    return (
      <Pressable
        onPress={() => (selecting ? toggle(item.id) : onOpen(item.id))}
        onLongPress={() => toggle(item.id)}
        style={{ width: size, height: size, padding: 1 }}
      >
        <Image source={{ uri: photoUri(item) }} style={{ flex: 1, backgroundColor: C.card }} resizeMode="cover" />
        {item.flag !== 'none' && (
          <Text style={[s.flag, { color: item.flag === 'pick' ? C.ok : C.warn }]}>{item.flag === 'pick' ? '⚑' : '✕'}</Text>
        )}
        {isEdited(item.edits) && <Text style={s.edited}>◐</Text>}
        {item.rating > 0 && <Text style={s.stars}>{'★'.repeat(item.rating)}</Text>}
        {on && <View style={s.sel}><Text style={{ color: '#fff', fontSize: 22 }}>✓</Text></View>}
      </Pressable>
    );
  };

  return (
    <View style={s.root}>
      <View style={s.header}>
        <Text style={s.title}>{selecting ? `${selected.length} selected` : 'Lumen'}</Text>
        {selecting ? (
          <Pressable onPress={() => setSelected([])}><Text style={s.link}>Done</Text></Pressable>
        ) : (
          <Pressable onPress={importPhotos} style={s.add}><Text style={{ color: '#fff', fontWeight: '700' }}>＋ Import</Text></Pressable>
        )}
      </View>

      <TextInput
        style={s.search} placeholder="Search tags (#travel)" placeholderTextColor={C.dim}
        value={query} onChangeText={setQuery} autoCapitalize="none"
      />

      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filters}>
          <Pill label="All photos" on={!albumFilter} onPress={() => setAlbumFilter(null)} />
          {albums.map((a) => (
            <Pill key={a.id} label={`${a.name} (${a.photoIds.length})`} on={albumFilter === a.id} onPress={() => setAlbumFilter(albumFilter === a.id ? null : a.id)}
              onLongPress={() => Alert.alert('Delete album?', a.name, [
                { text: 'Delete', style: 'destructive', onPress: () => { st().deleteAlbum(a.id); if (albumFilter === a.id) setAlbumFilter(null); } },
                { text: 'Cancel', style: 'cancel' },
              ])} />
          ))}
          <Pill label="＋ Album" on={false} onPress={newAlbum} />
          <View style={{ width: 10 }} />
          {[0, 3, 4, 5].map((n) => (
            <Pill key={n} label={n === 0 ? 'Any ★' : `${n}★+`} on={minRating === n} onPress={() => setMinRating(n)} />
          ))}
          <View style={{ width: 10 }} />
          <Pill label="⚑ Picks" on={flagFilter === 'pick'} onPress={() => setFlagFilter(flagFilter === 'pick' ? 'all' : 'pick')} />
          <Pill label="✕ Rejects" on={flagFilter === 'reject'} onPress={() => setFlagFilter(flagFilter === 'reject' ? 'all' : 'reject')} />
        </ScrollView>
      </View>

      {photos.length === 0 && !importing ? (
        <View style={s.empty}>
          <Text style={{ color: C.text, fontSize: 18, marginBottom: 6 }}>No photos yet</Text>
          <Text style={{ color: C.dim }}>Tap “Import” to add photos and start editing.</Text>
        </View>
      ) : (
        <FlatList data={visible} keyExtractor={(p) => p.id} numColumns={COLS} renderItem={renderItem}
          contentContainerStyle={{ paddingBottom: selecting ? 90 : 20 }} />
      )}

      {importing && (
        <View style={s.overlay}><ActivityIndicator color="#fff" size="large" /><Text style={{ color: '#fff', marginTop: 8 }}>Importing…</Text></View>
      )}

      {selecting && (
        <View style={s.bar}>
          <Act label="★ Rate" onPress={rateSelected} />
          <Act label="⚑ Flag" onPress={flagSelected} />
          <Act label="Album" onPress={albumSelected} />
          <Act label="Paste edits" dim={!clipboard} onPress={() => { st().pasteEdits(selected); }} />
          <Act label="Delete" danger onPress={deleteSelected} />
        </View>
      )}
    </View>
  );
}

function Pill({ label, on, onPress, onLongPress }: { label: string; on: boolean; onPress: () => void; onLongPress?: () => void }) {
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} style={[s.pill, on && { backgroundColor: C.accent }]}>
      <Text style={{ color: on ? '#fff' : C.text, fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}

function Act({ label, onPress, danger, dim }: { label: string; onPress: () => void; danger?: boolean; dim?: boolean }) {
  return (
    <Pressable onPress={onPress} style={{ padding: 8, opacity: dim ? 0.35 : 1 }}>
      <Text style={{ color: danger ? C.warn : C.text, fontSize: 14, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingTop: 58, paddingBottom: 10 },
  title: { color: C.text, fontSize: 26, fontWeight: '800' },
  link: { color: C.accent, fontSize: 17 },
  add: { backgroundColor: C.accent, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18 },
  search: { backgroundColor: C.card, color: C.text, marginHorizontal: 16, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 15 },
  filters: { paddingHorizontal: 12, paddingVertical: 10, gap: 8, alignItems: 'center' },
  pill: { backgroundColor: C.card, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  flag: { position: 'absolute', top: 4, left: 6, fontSize: 16, fontWeight: '800', textShadowColor: '#000', textShadowRadius: 3 },
  edited: { position: 'absolute', top: 4, right: 6, color: '#fff', fontSize: 14, textShadowColor: '#000', textShadowRadius: 3 },
  stars: { position: 'absolute', bottom: 4, left: 6, color: C.gold, fontSize: 11, textShadowColor: '#000', textShadowRadius: 3 },
  sel: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(74,163,255,0.45)', alignItems: 'center', justifyContent: 'center' },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', justifyContent: 'space-around', backgroundColor: C.panel, paddingTop: 8, paddingBottom: 28, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
});
