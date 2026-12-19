import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';

export function PrimaryButton({ title, onPress, disabled, loading, tone = 'primary', icon }: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  tone?: 'primary' | 'secondary' | 'danger' | 'ghost';
  icon?: React.ComponentProps<typeof Feather>['name'];
}) {
  const colors = useColors();
  const backgroundColor = tone === 'primary' ? colors.primary : tone === 'secondary' ? colors.secondary : tone === 'danger' ? colors.destructive : 'transparent';
  const color = tone === 'primary' ? colors.primaryForeground : colors.foreground;
  return <Pressable
    accessibilityRole="button"
    testID={`button-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
    disabled={disabled || loading}
    onPress={onPress}
    style={({ pressed }) => [styles.button, { backgroundColor, borderColor: tone === 'ghost' ? colors.border : backgroundColor, opacity: disabled ? 0.45 : pressed ? 0.76 : 1 }]}
  >
    {loading ? <ActivityIndicator color={color} /> : <>
      {icon ? <Feather name={icon} size={17} color={color} /> : null}
      <Text style={[styles.buttonText, { color }]}>{title}</Text>
    </>}
  </Pressable>;
}

export function Field({ label, error, multiline, ...props }: TextInputProps & { label: string; error?: string }) {
  const colors = useColors();
  const [focused, setFocused] = useState(false);
  return <View style={styles.fieldWrap}>
    <Text style={[styles.label, { color: colors.foreground }]}>{label}</Text>
    <TextInput
      {...props}
      multiline={multiline}
      placeholderTextColor={colors.mutedForeground}
      onFocus={event => { setFocused(true); props.onFocus?.(event); }}
      onBlur={event => { setFocused(false); props.onBlur?.(event); }}
      style={[
        styles.input,
        multiline && styles.multiline,
        { color: colors.foreground, borderColor: error ? colors.destructive : focused ? colors.primary : colors.input, backgroundColor: colors.card },
        props.style,
      ]}
    />
    {error ? <Text style={[styles.errorText, { color: colors.destructive }]}>{error}</Text> : null}
  </View>;
}

export function FormModal({ visible, title, subtitle, children, onClose }: {
  visible: boolean;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  onClose: () => void;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  return <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
    <View style={[styles.modal, { backgroundColor: colors.background, paddingTop: Math.max(insets.top, 18) }]}>
      <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
        <View style={styles.modalCopy}>
          <Text style={[styles.modalTitle, { color: colors.foreground }]}>{title}</Text>
          {subtitle ? <Text style={[styles.modalSubtitle, { color: colors.mutedForeground }]}>{subtitle}</Text> : null}
        </View>
        <Pressable accessibilityLabel="Fechar" testID="button-close-modal" onPress={onClose} style={[styles.close, { backgroundColor: colors.secondary }]}>
          <Feather name="x" size={20} color={colors.foreground} />
        </Pressable>
      </View>
      <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.modalContent, { paddingBottom: insets.bottom + 30 }]}>
        {children}
      </KeyboardAwareScrollView>
    </View>
  </Modal>;
}

export function LoadingState({ label = 'Carregando...' }: { label?: string }) {
  const colors = useColors();
  return <View style={styles.state}><ActivityIndicator color={colors.primary} /><Text style={[styles.stateText, { color: colors.mutedForeground }]}>{label}</Text></View>;
}

export function EmptyState({ title, detail, action }: { title: string; detail: string; action?: React.ReactNode }) {
  const colors = useColors();
  return <View style={[styles.empty, { backgroundColor: colors.card, borderColor: colors.border }]}>
    <Feather name="inbox" size={25} color={colors.primary} />
    <Text style={[styles.emptyTitle, { color: colors.foreground }]}>{title}</Text>
    <Text style={[styles.emptyDetail, { color: colors.mutedForeground }]}>{detail}</Text>
    {action}
  </View>;
}

export function ErrorState({ onRetry, message = 'Não foi possível carregar agora.' }: { onRetry: () => void; message?: string }) {
  return <EmptyState title="Algo não saiu como esperado" detail={message} action={<PrimaryButton title="Tentar novamente" tone="secondary" onPress={onRetry} />} />;
}

export function InlineNotice({ message, error }: { message: string; error?: boolean }) {
  const colors = useColors();
  if (!message) return null;
  return <View style={[styles.notice, { backgroundColor: error ? colors.destructive : colors.accent }]}>
    <Feather name={error ? 'alert-circle' : 'check-circle'} size={17} color={colors.foreground} />
    <Text style={[styles.noticeText, { color: colors.foreground }]}>{message}</Text>
  </View>;
}

export function SectionHeader({ title, action }: { title: string; action?: React.ReactNode }) {
  const colors = useColors();
  return <View style={styles.sectionHeader}><Text style={[styles.sectionTitle, { color: colors.foreground }]}>{title}</Text>{action}</View>;
}

export function IconAction({ icon, label, onPress, danger }: { icon: React.ComponentProps<typeof Feather>['name']; label: string; onPress: () => void; danger?: boolean }) {
  const colors = useColors();
  return <Pressable accessibilityLabel={label} testID={`button-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`} onPress={onPress} style={({ pressed }) => [styles.iconAction, { backgroundColor: danger ? colors.destructive : colors.secondary, opacity: pressed ? 0.7 : 1 }]}>
    <Feather name={icon} size={17} color={colors.foreground} />
  </Pressable>;
}

export function ChoiceChips({ values, selected, onChange }: { values: string[]; selected: string[]; onChange: (next: string[]) => void }) {
  const colors = useColors();
  return <View style={styles.chips}>{values.map(value => {
    const active = selected.includes(value);
    return <Pressable key={value} onPress={() => onChange(active ? selected.filter(item => item !== value) : [...selected, value])} style={[styles.chip, { backgroundColor: active ? colors.primary : colors.card, borderColor: active ? colors.primary : colors.border }]}>
      <Text style={[styles.chipText, { color: active ? colors.primaryForeground : colors.foreground }]}>{value}</Text>
    </Pressable>;
  })}</View>;
}

export function Surface({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const colors = useColors();
  return <View style={[styles.surface, { backgroundColor: colors.card, borderColor: colors.border }, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  button: { minHeight: 48, paddingHorizontal: 18, borderRadius: 16, borderWidth: 1, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 14, fontWeight: '800' },
  fieldWrap: { marginBottom: 14 },
  label: { marginBottom: 7, fontSize: 13, fontWeight: '700' },
  input: { minHeight: 50, borderWidth: 1, borderRadius: 15, paddingHorizontal: 14, fontSize: 15 },
  multiline: { minHeight: 96, paddingTop: 13, textAlignVertical: 'top' },
  errorText: { marginTop: 5, fontSize: 12 },
  modal: { flex: 1 },
  modalHeader: { minHeight: 78, borderBottomWidth: 1, paddingHorizontal: 20, paddingVertical: 14, flexDirection: 'row', alignItems: 'center' },
  modalCopy: { flex: 1 },
  modalTitle: { fontSize: 23, fontWeight: '800', letterSpacing: -0.5 },
  modalSubtitle: { marginTop: 3, fontSize: 12 },
  close: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  modalContent: { padding: 20 },
  state: { minHeight: 220, alignItems: 'center', justifyContent: 'center', gap: 12 },
  stateText: { fontSize: 13, fontWeight: '600' },
  empty: { borderWidth: 1, borderRadius: 22, padding: 24, alignItems: 'center' },
  emptyTitle: { marginTop: 12, fontSize: 17, fontWeight: '800', textAlign: 'center' },
  emptyDetail: { marginTop: 7, marginBottom: 16, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 9, padding: 12, borderRadius: 14, marginBottom: 14 },
  noticeText: { flex: 1, fontSize: 13, fontWeight: '700' },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 24, marginBottom: 10 },
  sectionTitle: { fontSize: 19, fontWeight: '800', letterSpacing: -0.3 },
  iconAction: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  chip: { borderWidth: 1, borderRadius: 99, paddingHorizontal: 13, paddingVertical: 9 },
  chipText: { fontSize: 12, fontWeight: '700', textTransform: 'capitalize' },
  surface: { borderWidth: 1, borderRadius: 22, padding: 17 },
});