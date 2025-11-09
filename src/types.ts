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

export interface AnkiSyncSettings {
	ankiConnectPort: number;
	requiredTag: string;
	languageMappings: LanguageMapping[];
}

export interface TagAnalysisResult {
	fullTags: string[];
	languageCodes: string[];
	vocabTagCount: number;
}