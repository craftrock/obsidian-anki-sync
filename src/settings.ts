import { AnkiSyncSettings, BatchSettings } from './types';

export const DEFAULT_BATCH_SETTINGS: BatchSettings = {
	maxConcurrent: 1,
	showProgress: true,
	skipOnErrors: true,
	batchSize: 1,
	enableTimeEstimates: true
};

export const DEFAULT_SETTINGS: AnkiSyncSettings = {
	ankiConnectPort: 8765,
	requiredTag: 'vocab',
	languageMappings: [],
	batchSettings: DEFAULT_BATCH_SETTINGS
};