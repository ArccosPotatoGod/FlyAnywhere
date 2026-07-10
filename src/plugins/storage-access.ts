import { registerPlugin } from '@capacitor/core';

export interface StorageAccessPlugin {
  /// Opens the system folder picker. User selects the FlyAnytime folder.
  /// Returns a persistent content URI that can be stored and reused.
  openFolderPicker(): Promise<{ uri: string }>;

  /// Read a text file from a SAF-managed folder tree.
  readFileFromTree(options: { treeUri: string; path: string }): Promise<{ data: string }>;

  /// Write a text file to a SAF-managed folder tree.
  writeFileToTree(options: { treeUri: string; path: string; data: string }): Promise<void>;
}

const StorageAccess = registerPlugin<StorageAccessPlugin>('StorageAccess');

export default StorageAccess;
