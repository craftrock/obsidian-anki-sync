export interface FieldMapping {
	frontmatterKey: string;
	ankiField: string;
	required: boolean;
}

export interface LanguageMapping {
	languageCode: string;
	deckName: string;
	noteType: string;
	fieldMappings: FieldMapping[];
}

export interface ErrorModalOptions {
	title: string;
	message: string;
	details?: string;
	actions?: Array<{
		text: string;
		callback: () => void;
		primary?: boolean;
	}>;
}

export interface ValidationResult {
	valid: boolean;
	errors: string[];
	missingRequired: string[];
	extractedFields: { [key: string]: any };
	frontmatter?: any;
	isSynced?: boolean;
}

export interface BatchSettings {
	maxConcurrent: number;
	showProgress: boolean;
	skipOnErrors: boolean;
	batchSize: number;
	enableTimeEstimates: boolean;
}

export interface AnkiSyncSettings {
	ankiConnectPort: number;
	requiredTag: string;
	languageMappings: LanguageMapping[];
	batchSettings: BatchSettings;
}

export interface TagAnalysisResult {
	fullTags: string[];
	languageCodes: string[];
	vocabTagCount: number;
}

export interface BatchResult {
	total: number;
	successful: number;
	failed: number;
	skipped: number;
	duration: number;
	errors: BatchError[];
	successes: BatchSuccess[];
}

export interface BatchError {
	fileName: string;
	filePath: string;
	error: string;
	details?: string;
	timestamp: number;
}

export interface BatchSuccess {
	fileName: string;
	filePath: string;
	noteId: number;
	deckName: string;
	languageCode: string;
	timestamp: number;
}

export interface BatchProgress {
	current: number;
	total: number;
	percentage: number;
	currentFileName: string;
	startTime: number;
	estimatedTimeRemaining: number;
	errors: BatchError[];
	successes: BatchSuccess[];
}

export interface BatchOperation {
	id: string;
	type: 'all' | 'selected';
	status: 'pending' | 'running' | 'completed' | 'cancelled' | 'failed';
	progress: BatchProgress;
	result?: BatchResult;
	settings: BatchSettings;
}