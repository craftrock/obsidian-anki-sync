import { App } from 'obsidian';
import { AnkiSyncSettings } from '../types';

export interface TagAnalysisResult {
	fullTags: string[];
	languageCodes: string[];
	vocabTagCount: number;
}

export class TagAnalyzer {
	private settings: AnkiSyncSettings;
	private app: App;

	constructor(app: App, settings: AnkiSyncSettings) {
		this.app = app;
		this.settings = settings;
	}

	analyzeTags(file: any): TagAnalysisResult | null {
		const fileCache = this.app.metadataCache.getFileCache(file);
		const tags = fileCache?.frontmatter?.tags;

		if (!tags) {
			return null;
		}

		const tagArray = Array.isArray(tags) ? tags : [tags];
		const vocabTags = tagArray.filter(tag => {
			const tagParts = tag.split('/');
			return tagParts.includes(this.settings.requiredTag);
		});

		if (vocabTags.length === 0) {
			return null;
		}

		const fullTags = vocabTags;
		const languageCodes = vocabTags.map(tag => {
			const parts = tag.split('/');
			const vocabIndex = parts.indexOf(this.settings.requiredTag);
			return vocabIndex > 0 ? parts[vocabIndex - 1] : null;
		}).filter(code => code !== null);

		return {
			fullTags,
			languageCodes,
			vocabTagCount: vocabTags.length
		};
	}

	isNoteSynced(file: any): boolean {
		const fileCache = this.app.metadataCache.getFileCache(file);
		const frontmatter = fileCache?.frontmatter;
		
		// Check if anki_synced is explicitly true
		return frontmatter?.anki_synced === true;
	}

	convertObsidianTagsToAnki(file: any): string[] {
		const fileCache = this.app.metadataCache.getFileCache(file);
		const tags = fileCache?.frontmatter?.tags;

		if (!tags) {
			return [];
		}

		const tagArray = Array.isArray(tags) ? tags : [tags];
		
		// Filter out vocab tags and convert remaining tags to Anki format
		const ankiTags = tagArray
			.filter(tag => {
				// Exclude tags that contain the required vocab tag
				const tagParts = tag.split('/');
				return !tagParts.includes(this.settings.requiredTag);
			})
			.map(tag => {
				// Convert Obsidian hierarchy (/) to Anki hierarchy (::)
				return tag.replace(/\//g, '::');
			})
			.filter(tag => tag.trim() !== ''); // Remove empty tags

		return ankiTags;
	}
}