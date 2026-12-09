/**
 * Folders (screen 3) — the Apple-Notes-style library: All notes, every user
 * folder with its note count and Recently deleted. Long-press a folder to
 * rename or delete it. Tags stay below since this is their only home.
 */
import React, { useMemo, useState } from 'react';
import {
  StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { Modal } from '../../../shared/components/KeyboardModal';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';

import { mc, mr, mm } from '../../../shared/theme/meridian';
import {
  Card, Chip, EmptyState, IconTile, Label, PressScale, Rise, Screen, TopBar,
} from '../../../shared/components/meridian';
import { useNotesStore } from '../store';
import { useNotesBootstrap } from '../hooks/useNotesBootstrap';
import type { Folder } from '../types';

interface Row {
  id: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  count: number;
}

export default function NotesFoldersScreen() {
  const navigation = useNavigation();
  const { error } = useNotesBootstrap();
  const notes = useNotesStore((s) => s.notes);
  const folders = useNotesStore((s) => s.folders);
  const tags = useNotesStore((s) => s.tags);
  const noteTags = useNotesStore((s) => s.noteTags);
  const addFolder = useNotesStore((s) => s.addFolder);
  const renameFolder = useNotesStore((s) => s.renameFolder);
  const deleteFolder = useNotesStore((s) => s.deleteFolder);

  const [newFolder, setNewFolder] = useState(false);
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<Folder | null>(null);
  const [editName, setEditName] = useState('');

  const counts = useMemo(() => {
    const alive = notes.filter((n) => !n.deleted_at);
    return {
      all: alive.length,
      trashed: notes.filter((n) => n.deleted_at).length,
      folders: new Map(folders.map((f) => [f.id, alive.filter((n) => n.folder_id === f.id).length])),
      tags: new Map(tags.map((t) => [t.id, noteTags.filter((nt) => nt.tag_id === t.id).length])),
    };
  }, [notes, folders, tags, noteTags]);

  const open = (id: string) => (navigation as any).navigate('NotesV2List', { folder: id });

  const saveFolder = async () => {
    const trimmed = name.trim();
    if (trimmed) await addFolder(trimmed);
    setName('');
    setNewFolder(false);
  };

  const beginEdit = (folder: Folder) => {
    setEditing(folder);
    setEditName(folder.name);
  };

  const saveEdit = async () => {
    if (!editing) return;
    const trimmed = editName.trim();
    if (trimmed && trimmed !== editing.name) await renameFolder(editing.id, trimmed);
    setEditing(null);
  };

  const removeFolder = async () => {
    if (!editing) return;
    await deleteFolder(editing.id);
    setEditing(null);
  };

  return (
    <Screen bottomInset={40}>
      <TopBar
        title="Notes"
        variant="center"
        onBack={() => navigation.goBack()}
        right={
          <PressScale
            onPress={() => setNewFolder(true)}
            scale={0.9}
            accessibilityLabel="New folder"
            style={styles.folderBtn}
          >
            <Ionicons name="folder-outline" size={20} color={mc.amber} />
            <Ionicons name="add" size={12} color={mc.amber} style={styles.folderPlus} />
          </PressScale>
        }
      />

      {error ? (
        <EmptyState icon="alert-circle-outline" title="Couldn't load notes" subtitle={error} />
      ) : (
        <>
          <Card pad={false}>
            <ListRow
              row={{ id: 'all', label: 'All notes', icon: 'documents-outline', color: mc.amber, count: counts.all }}
              index={0}
              onPress={() => open('all')}
            />
            {folders.map((folder, i) => (
              <Rise key={folder.id} index={i} step={mm.stagger} distance={8}>
                <ListRow
                  row={{
                    id: folder.id,
                    label: folder.name,
                    icon: 'folder-outline',
                    color: mc.sky,
                    count: counts.folders.get(folder.id) ?? 0,
                  }}
                  index={i + 1}
                  onPress={() => open(folder.id)}
                  onLongPress={() => beginEdit(folder)}
                />
              </Rise>
            ))}
            <ListRow
              row={{
                id: 'trash', label: 'Recently deleted', icon: 'trash-outline', color: mc.violet, count: counts.trashed,
              }}
              index={folders.length + 1}
              onPress={() => open('trash')}
            />
          </Card>

          <Text style={styles.hint}>
            Long-press a folder to rename it. Deleted notes wait in Recently deleted for 30 days.
          </Text>

          {tags.length > 0 ? (
            <>
              <Label style={styles.section}>TAGS</Label>
              <View style={styles.tags}>
                {tags.map((tag) => (
                  <Chip key={tag.id} color={mc.amber} variant="soft" size="sm">
                    #{tag.name} · {counts.tags.get(tag.id) ?? 0}
                  </Chip>
                ))}
              </View>
            </>
          ) : null}

          <PressScale onPress={() => setNewFolder(true)} scale={0.98} style={styles.newFolder}>
            <Ionicons name="folder-open-outline" size={18} color={mc.amber} />
            <Text style={styles.newFolderText}>New folder</Text>
          </PressScale>
        </>
      )}

      <Modal visible={newFolder} transparent animationType="fade" onRequestClose={() => setNewFolder(false)}>
        <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={() => setNewFolder(false)}>
          <TouchableOpacity activeOpacity={1}>
            <Card style={styles.modal}>
              <Label>NEW FOLDER</Label>
              <TextInput
                style={styles.input}
                value={name}
                onChangeText={setName}
                placeholder="Folder name"
                placeholderTextColor={mc.textGhost}
                autoFocus
              />
              <View style={styles.modalActions}>
                <PressScale onPress={() => setNewFolder(false)} scale={0.97} style={styles.cancel}>
                  <Text style={styles.cancelText}>Cancel</Text>
                </PressScale>
                <PressScale onPress={saveFolder} scale={0.97} style={styles.save}>
                  <Text style={styles.saveText}>Create</Text>
                </PressScale>
              </View>
            </Card>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      <Modal visible={!!editing} transparent animationType="fade" onRequestClose={() => setEditing(null)}>
        <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={() => setEditing(null)}>
          <TouchableOpacity activeOpacity={1}>
            <Card style={styles.modal}>
              <Label>RENAME FOLDER</Label>
              <TextInput
                style={styles.input}
                value={editName}
                onChangeText={setEditName}
                placeholder="Folder name"
                placeholderTextColor={mc.textGhost}
                autoFocus
              />
              <View style={styles.modalActions}>
                <PressScale onPress={removeFolder} scale={0.97} style={styles.deleteBtn}>
                  <Ionicons name="trash-outline" size={15} color={mc.redSoft} />
                  <Text style={styles.deleteText}>Delete</Text>
                </PressScale>
                <PressScale onPress={saveEdit} scale={0.97} style={styles.save}>
                  <Text style={styles.saveText}>Rename</Text>
                </PressScale>
              </View>
            </Card>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </Screen>
  );
}

function ListRow({
  row, index, onPress, onLongPress,
}: {
  row: Row;
  index: number;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  return (
    <PressScale
      onPress={onPress}
      onLongPress={onLongPress}
      scale={0.99}
      style={[styles.row, index > 0 && styles.divider]}
    >
      <IconTile icon={row.icon} color={row.color} size={34} radius={12} />
      <Text style={styles.rowLabel} numberOfLines={1}>{row.label}</Text>
      <Text style={styles.rowCount}>{row.count}</Text>
      <Ionicons name="chevron-forward" size={15} color={mc.textGhost} />
    </PressScale>
  );
}

const styles = StyleSheet.create({
  folderBtn: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  folderPlus: { position: 'absolute', right: 5, bottom: 5 },
  section: { marginTop: 10, marginBottom: 4, marginLeft: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 11, backgroundColor: 'transparent' },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: mc.line },
  rowLabel: { flex: 1, fontSize: 14, color: mc.text },
  rowCount: { fontSize: 13, color: mc.textDim, fontVariant: ['tabular-nums'] },
  hint: { fontSize: 11, lineHeight: 16, color: mc.textGhost, textAlign: 'center', marginTop: 12, paddingHorizontal: 24 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  newFolder: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12, paddingHorizontal: 4 },
  newFolderText: { fontSize: 14, color: mc.amber, fontWeight: '600' },
  backdrop: { flex: 1, backgroundColor: mc.overlay, justifyContent: 'center', padding: 28 },
  modal: { gap: 12 },
  input: {
    backgroundColor: mc.raised, borderRadius: mr.chip, paddingHorizontal: 14,
    paddingVertical: 12, fontSize: 14, color: mc.text,
  },
  modalActions: { flexDirection: 'row', gap: 10 },
  cancel: { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: mr.chip, backgroundColor: mc.raised },
  cancelText: { fontSize: 13, color: mc.textDim },
  save: { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: mr.chip, backgroundColor: mc.red },
  saveText: { fontSize: 13, color: mc.white, fontWeight: '600' },
  deleteBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingVertical: 12, borderRadius: mr.chip, backgroundColor: mc.redDim,
  },
  deleteText: { fontSize: 13, color: mc.redSoft, fontWeight: '600' },
});
