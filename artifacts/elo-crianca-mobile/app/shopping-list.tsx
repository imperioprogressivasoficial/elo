import React, { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { BrandHeader, FadeIn, GlassCard, Pill, Screen } from '@/components/MobileUI';
import { Field, InlineNotice, LoadingState, PrimaryButton } from '@/components/AppUI';
import { useColors } from '@/hooks/useColors';

type ShoppingItem = { id: string; name: string; done: boolean };
const STORAGE_KEY = 'elo-crianca:shopping-list';

export default function ShoppingListScreen() {
  const colors = useColors();
  const router = useRouter();
  const [items, setItems] = useState<ShoppingItem[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then(value => {
      if (value) {
        try { setItems(JSON.parse(value) as ShoppingItem[]); } catch { setItems([]); }
      }
    }).finally(() => setLoading(false));
  }, []);

  const persist = (next: ShoppingItem[]) => {
    setItems(next);
    void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  };
  const addItem = () => {
    const name = draft.trim();
    if (!name) { setNotice('Escreva um item antes de adicionar.'); return; }
    persist([{ id: `${Date.now()}-${name}`, name, done: false }, ...items]);
    setDraft('');
    setNotice('Item adicionado à lista.');
  };
  const toggleItem = (id: string) => persist(items.map(item => item.id === id ? { ...item, done: !item.done } : item));
  const removeItem = (id: string) => persist(items.filter(item => item.id !== id));
  const clearDone = () => persist(items.filter(item => !item.done));

  return <Screen>
    <View style={styles.backRow}><Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Voltar"><Feather name="arrow-left" size={21} color={colors.foreground} /></Pressable><Text style={[styles.backText, { color: colors.mutedForeground }]}>Voltar ao menu</Text></View>
    <FadeIn><BrandHeader eyebrow="ORGANIZAÇÃO DA FAMÍLIA" title="Lista de compras" subtitle="Tudo o que precisa estar por perto, sem depender da memória." /></FadeIn>
    <InlineNotice message={notice} />
    <GlassCard style={styles.addCard}><Field label="Adicionar item" placeholder="Ex.: fraldas, frutas, remédio..." value={draft} onChangeText={setDraft} onSubmitEditing={addItem} returnKeyType="done" /><PrimaryButton title="Adicionar à lista" icon="plus" onPress={addItem} /></GlassCard>
    {loading ? <LoadingState label="Abrindo sua lista..." /> : items.length ? <FadeIn delay={100}><View style={styles.listHeader}><Text style={[styles.count, { color: colors.foreground }]}>{items.filter(item => !item.done).length} pendentes</Text>{items.some(item => item.done) ? <Pressable onPress={clearDone}><Pill color={colors.accent}>Limpar concluídos</Pill></Pressable> : null}</View>{items.map(item => <GlassCard key={item.id} style={[styles.item, item.done && styles.itemDone]}><Pressable onPress={() => toggleItem(item.id)} accessibilityRole="checkbox" accessibilityState={{ checked: item.done }} style={[styles.check, { borderColor: item.done ? colors.primary : colors.border, backgroundColor: item.done ? colors.primary : colors.card }]}>{item.done ? <Feather name="check" size={15} color={colors.primaryForeground} /> : null}</Pressable><Text style={[styles.itemText, { color: colors.foreground }, item.done && styles.doneText]}>{item.name}</Text><Pressable onPress={() => Alert.alert('Remover item?', item.name, [{ text: 'Cancelar' }, { text: 'Remover', style: 'destructive', onPress: () => removeItem(item.id) }])} accessibilityLabel={`Remover ${item.name}`}><Feather name="trash-2" size={17} color={colors.mutedForeground} /></Pressable></GlassCard>)}</FadeIn> : <GlassCard><Text style={[styles.emptyTitle, { color: colors.foreground }]}>Sua lista está vazia</Text><Text style={[styles.emptyText, { color: colors.mutedForeground }]}>Adicione o que a família precisa comprar.</Text></GlassCard>}
  </Screen>;
}

const styles = StyleSheet.create({
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  backText: { fontSize: 13, fontWeight: '700' },
  addCard: { marginBottom: 18 },
  listHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 9 },
  count: { fontSize: 16, fontWeight: '800' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 11, marginBottom: 8, padding: 13 },
  itemDone: { opacity: 0.72 },
  check: { width: 25, height: 25, borderWidth: 1.5, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  itemText: { flex: 1, fontSize: 14, fontWeight: '700' },
  doneText: { textDecorationLine: 'line-through', opacity: 0.6 },
  emptyTitle: { fontSize: 16, fontWeight: '800' },
  emptyText: { marginTop: 5, fontSize: 13 },
});