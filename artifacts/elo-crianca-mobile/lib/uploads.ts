import { Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { requestUploadUrl } from '@workspace/api-client-react';
import { getSessionToken } from '@/lib/session';

export type PickedFile = {
  uri: string;
  name: string;
  size: number;
  contentType: string;
};

export async function pickImage(): Promise<PickedFile | null> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) throw new Error('Permita o acesso às fotos para continuar.');
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.82,
  });
  if (result.canceled) return null;
  const asset = result.assets[0];
  return {
    uri: asset.uri,
    name: asset.fileName || `foto-${Date.now()}.jpg`,
    size: asset.fileSize || 1,
    contentType: asset.mimeType || 'image/jpeg',
  };
}

export async function pickDocument(): Promise<PickedFile | null> {
  const result = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
  if (result.canceled) return null;
  const asset = result.assets[0];
  return {
    uri: asset.uri,
    name: asset.name,
    size: asset.size || 1,
    contentType: asset.mimeType || 'application/octet-stream',
  };
}

export async function uploadPickedFile(file: PickedFile, onProgress?: (progress: number) => void): Promise<string> {
  if (file.size > 15 * 1024 * 1024) throw new Error('O arquivo precisa ter até 15 MB.');
  onProgress?.(0.1);
  const prepared = await requestUploadUrl({ name: file.name, size: file.size, contentType: file.contentType });
  onProgress?.(0.35);
  const source = await fetch(file.uri);
  const blob = await source.blob();
  const uploaded = await fetch(prepared.uploadURL, {
    method: 'PUT',
    headers: { 'Content-Type': file.contentType },
    body: blob,
  });
  if (!uploaded.ok) throw new Error('Não foi possível enviar o arquivo.');
  onProgress?.(1);
  return prepared.objectPath;
}

export function objectUri(path?: string | null): string | null {
  if (!path) return null;
  if (!path.startsWith('/objects/')) return path;
  const domain = process.env.EXPO_PUBLIC_DOMAIN;
  return domain ? `https://${domain}/api/storage${path}` : `/api/storage${path}`;
}

export function objectSource(path?: string | null) {
  const uri = objectUri(path);
  if (!uri) return undefined;
  const token = getSessionToken();
  return Platform.OS === 'web' || !token ? { uri } : { uri, headers: { Authorization: `Bearer ${token}` } };
}