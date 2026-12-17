/**
 * Diary attachments — images for a weekly entry.
 *
 * Images stay on the device: the diary sync carries text only, so they are
 * kept in app storage and indexed by entry id here. The picked file is
 * COPIED out of the picker cache so it survives a cache clean.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';

const KEY = 'meridian-diary-attachments-v1';
const DIR_NAME = 'diary';

type AttachmentMap = Record<string, string[]>;

async function readMap(): Promise<AttachmentMap> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as AttachmentMap) : {};
  } catch {
    return {};
  }
}

async function writeMap(map: AttachmentMap): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(map));
}

/** Copy a picked image into app storage and attach it to the entry. */
export async function addDiaryAttachment(entryId: string, sourceUri: string): Promise<string[]> {
  const dir = new Directory(Paths.document, DIR_NAME);
  try {
    dir.create({ intermediates: true });
  } catch {
    /* already exists */
  }
  const ext = (sourceUri.split('.').pop() || 'jpg').slice(0, 5);
  const dest = new File(dir, `${entryId}-${Date.now()}.${ext}`);
  new File(sourceUri).copy(dest);

  const map = await readMap();
  map[entryId] = [...(map[entryId] ?? []), dest.uri];
  await writeMap(map);
  return map[entryId];
}

export async function loadDiaryAttachments(entryId: string): Promise<string[]> {
  return (await readMap())[entryId] ?? [];
}

export async function removeDiaryAttachment(entryId: string, uri: string): Promise<string[]> {
  const map = await readMap();
  map[entryId] = (map[entryId] ?? []).filter((u) => u !== uri);
  if (map[entryId].length === 0) delete map[entryId];
  await writeMap(map);
  try {
    new File(uri).delete();
  } catch {
    /* file already gone */
  }
  return map[entryId] ?? [];
}

/** Called when the entry itself is deleted. */
export async function deleteDiaryAttachments(entryId: string): Promise<void> {
  const map = await readMap();
  for (const uri of map[entryId] ?? []) {
    try {
      new File(uri).delete();
    } catch {
      /* file already gone */
    }
  }
  delete map[entryId];
  await writeMap(map);
}
