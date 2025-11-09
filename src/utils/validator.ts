import { App } from 'obsidian';
import { ValidationResult, LanguageMapping } from '../types';
import { TagAnalyzer } from './tag-analyzer';

export class NoteValidator {
	private app: App;
	private tagAnalyzer: TagAnalyzer;

	constructor(app: App, tagAnalyzer: TagAnalyzer) {
		this.app = app;
		this.tagAnalyzer = tagAnalyzer;
	}

	validateNoteFrontmatter(file: any, mapping: LanguageMapping): ValidationResult {
		const fileCache = this.app.metadataCache.getFileCache(file);
		const frontmatter = fileCache?.frontmatter;
		
		const result: ValidationResult = {
			valid: true,
			errors: [],
			missingRequired: [],
			extractedFields: {},
			frontmatter,
			isSynced: this.tagAnalyzer.isNoteSynced(file)
		};
		
		// Check if note is already synced
		if (result.isSynced) {
			result.valid = false;
			result.errors.push('Note has already been synced to Anki');
			return result;
		}
		
		// Check if frontmatter exists
		if (!frontmatter) {
			result.valid = false;
			result.errors.push('No frontmatter found in note');
			return result;
		}
		
		// Validate required fields and extract all mapped fields
		for (const fieldMapping of mapping.fieldMappings) {
			const frontmatterKey = fieldMapping.frontmatterKey;
			const value = this.extractFieldValue(frontmatter, frontmatterKey);
			
			// Check if required field is missing or empty
			if (fieldMapping.required && !this.hasValue(value)) {
				result.valid = false;
				result.missingRequired.push(frontmatterKey);
				result.errors.push(`Required field '${frontmatterKey}' is missing or empty`);
			}
			
			// Extract field value for Anki (even if optional)
			result.extractedFields[fieldMapping.ankiField] = this.hasValue(value) ? value : '';
		}
		
		return result;
	}

	validateNoteFrontmatterForForceSync(file: any, mapping: LanguageMapping): ValidationResult {
		const fileCache = this.app.metadataCache.getFileCache(file);
		const frontmatter = fileCache?.frontmatter;
		
		const result: ValidationResult = {
			valid: true,
			errors: [],
			missingRequired: [],
			extractedFields: {},
			frontmatter,
			isSynced: this.tagAnalyzer.isNoteSynced(file)
		};
		
		// Check if frontmatter exists
		if (!frontmatter) {
			result.valid = false;
			result.errors.push('No frontmatter found in note');
			return result;
		}
		
		// Validate required fields and extract all mapped fields
		for (const fieldMapping of mapping.fieldMappings) {
			const frontmatterKey = fieldMapping.frontmatterKey;
			const value = this.extractFieldValue(frontmatter, frontmatterKey);
			
			// Check if required field is missing or empty
			if (fieldMapping.required && !this.hasValue(value)) {
				result.valid = false;
				result.missingRequired.push(frontmatterKey);
				result.errors.push(`Required field '${frontmatterKey}' is missing or empty`);
			}
			
			// Extract field value for Anki (even if optional)
			result.extractedFields[fieldMapping.ankiField] = this.hasValue(value) ? value : '';
		}
		
		return result;
	}
	
	private extractFieldValue(frontmatter: any, key: string): any {
		if (!frontmatter) return null;
		
		const value = frontmatter[key];
		
		// Handle empty strings
		if (typeof value === 'string' && value.trim() === '') {
			return null;
		}
		
		// Handle empty arrays
		if (Array.isArray(value) && value.length === 0) {
			return null;
		}
		
		return value ?? null;
	}
	
	private hasValue(value: any): boolean {
		if (value === null || value === undefined) return false;
		if (typeof value === 'string') return value.trim() !== '';
		if (Array.isArray(value)) return value.length > 0;
		return true;
	}
}