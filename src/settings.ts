import { AnkiSyncSettings } from './types';

export const DEFAULT_SETTINGS: AnkiSyncSettings = {
	ankiConnectPort: 8765,
	requiredTag: 'vocab',
	languageMappings: []
};