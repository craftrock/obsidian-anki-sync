import { App, TFile } from 'obsidian';
import { 
	AnkiSyncSettings, 
	BatchResult, 
	BatchProgress, 
	BatchOperation, 
	BatchSettings,
	LanguageMapping
} from './types';
import { TagAnalyzer } from './utils/tag-analyzer';
import { NoteValidator } from './utils/validator';
import { AnkiConnectService, AnkiNoteData } from '../anki-connect';

export class BatchSyncProcessor {
	private app: App;
	private settings: AnkiSyncSettings;
	private tagAnalyzer: TagAnalyzer;
	private noteValidator: NoteValidator;
	private ankiService: AnkiConnectService;
	private currentOperation: BatchOperation | null = null;
	private progressCallback?: (progress: BatchProgress) => void;
	
	constructor(app: App, settings: AnkiSyncSettings) {
		this.app = app;
		this.settings = settings;
		this.tagAnalyzer = new TagAnalyzer(app, settings);
		this.noteValidator = new NoteValidator(app, this.tagAnalyzer);
		this.ankiService = new AnkiConnectService(settings.ankiConnectPort);
	}
	
	setProgressCallback(callback: (progress: BatchProgress) => void): void {
		this.progressCallback = callback;
	}
	
	async syncAllEligibleNotes(batchSettings: BatchSettings): Promise<BatchResult> {
		const eligibleFiles = this.getEligibleFiles();
		return await this.processBatch(eligibleFiles, batchSettings, 'all');
	}
	
	async syncSelectedNotes(files: TFile[], batchSettings: BatchSettings): Promise<BatchResult> {
		return await this.processBatch(files, batchSettings, 'selected');
	}
	
	async cancelCurrentOperation(): Promise<void> {
		if (this.currentOperation) {
			this.currentOperation.status = 'cancelled';
		}
	}
	
	private getEligibleFiles(): TFile[] {
		const allFiles = this.app.vault.getMarkdownFiles();
		return allFiles.filter(file => {
			const tagAnalysis = this.tagAnalyzer.analyzeTags(file);
			return tagAnalysis && 
					tagAnalysis.vocabTagCount === 1 && 
					!this.tagAnalyzer.isNoteSynced(file);
		});
	}
	
	private async processBatch(files: TFile[], settings: BatchSettings, type: 'all' | 'selected'): Promise<BatchResult> {
		const operationId = this.generateOperationId();
		const startTime = Date.now();
		
		this.currentOperation = {
			id: operationId,
			type,
			status: 'running',
			progress: {
				current: 0,
				total: files.length,
				percentage: 0,
				currentFileName: '',
				startTime,
				estimatedTimeRemaining: 0,
				errors: [],
				successes: []
			},
			settings
		};
		
		const result: BatchResult = {
			total: files.length,
			successful: 0,
			failed: 0,
			skipped: 0,
			duration: 0,
			errors: [],
			successes: []
		};
		
		try {
			// Test AnkiConnect connection first
			await this.testAnkiConnectConnection();
			
			// Process files sequentially (one by one)
			console.log(`Starting sequential batch processing of ${files.length} files`);
			
			for (let i = 0; i < files.length; i++) {
				if (this.currentOperation?.status === 'cancelled') {
					console.log('Batch processing cancelled');
					break;
				}
				
				const file = files[i];
				console.log(`Processing file ${i + 1}/${files.length}: ${file.basename}`);
				
				// Update current file name before processing
				this.currentOperation.progress.currentFileName = file.basename;
				this.updateProgress(i, files.length);
				
				try {
					const noteResult = await this.processNote(file);
					console.log(`Successfully processed: ${file.basename}`);
					
					if (noteResult instanceof BatchSuccess) {
						result.successful++;
						result.successes.push(noteResult);
						this.currentOperation!.progress.successes.push(noteResult);
					} else if (noteResult instanceof BatchError) {
						result.failed++;
						result.errors.push(noteResult);
						this.currentOperation!.progress.errors.push(noteResult);
						
						if (!settings.skipOnErrors) {
							throw new Error(`Batch processing stopped due to error: ${noteResult.error}`);
						}
					}
				} catch (error) {
					console.error(`Failed to process ${file.basename}:`, error);
					const errorResult = this.createErrorFromRejection(error);
					result.failed++;
					result.errors.push(errorResult);
					this.currentOperation!.progress.errors.push(errorResult);
					
					if (!settings.skipOnErrors) {
						console.log('Stopping batch processing due to error and skipOnErrors=false');
						throw new Error(`Batch processing stopped due to error: ${errorResult.error}`);
					}
				}
			}
			
			console.log(`Batch processing completed. Successful: ${result.successful}, Failed: ${result.failed}`);
			
			// Final progress update
			this.currentOperation.progress.currentFileName = 'Completed';
			this.updateProgress(files.length, files.length);
			
			this.currentOperation.status = 'completed';
			result.duration = Date.now() - startTime;
			
		} catch (error) {
			this.currentOperation!.status = 'failed';
			result.duration = Date.now() - startTime;
			
			// Add the error that caused the failure
			const failureError: BatchError = {
				fileName: 'Batch Operation',
				filePath: '',
				error: error instanceof Error ? error.message : 'Unknown error',
				timestamp: Date.now()
			};
			result.errors.push(failureError);
			this.currentOperation!.progress.errors.push(failureError);
		}
		
		this.currentOperation.result = result;
		return result;
	}
	
	private async processNote(file: TFile): Promise<BatchSuccess | BatchError> {
		try {
			// Tag analysis
			const tagAnalysis = this.tagAnalyzer.analyzeTags(file);
			if (!tagAnalysis || tagAnalysis.vocabTagCount !== 1) {
				throw new Error('Note does not have exactly one vocab tag');
			}
			
			// Get language mapping
			const mapping = this.getLanguageMapping(tagAnalysis.languageCodes[0]);
			if (!mapping) {
				throw new Error(`No mapping configured for language: ${tagAnalysis.languageCodes[0]}`);
			}
			
			// Validate frontmatter
			const validation = this.noteValidator.validateNoteFrontmatter(file, mapping);
			if (!validation.valid) {
				throw new Error(`Validation failed: ${validation.errors.join(', ')}`);
			}
			
			// Validate deck and note type exist
			const deckExists = await this.ankiService.validateDeck(mapping.deckName);
			if (!deckExists) {
				throw new Error(`Deck '${mapping.deckName}' does not exist in Anki`);
			}
			
			const noteTypeExists = await this.ankiService.validateNoteType(mapping.noteType);
			if (!noteTypeExists) {
				throw new Error(`Note type '${mapping.noteType}' does not exist in Anki`);
			}
			
			// Create Anki card
			const noteData: AnkiNoteData = {
				deckName: mapping.deckName,
				modelName: mapping.noteType,
				fields: validation.extractedFields,
				options: {
					allowDuplicate: false,
					duplicateScope: "deck"
				}
			};
			
			const noteId = await this.ankiService.addNote(noteData);
			
			// Mark note as synced
			await this.markNoteAsSynced(file);
			
			return new BatchSuccess(file, noteId, mapping.deckName, tagAnalysis.languageCodes[0]);
			
		} catch (error) {
			return new BatchError(file, error instanceof Error ? error.message : 'Unknown error');
		}
	}
	
	private getLanguageMapping(languageCode: string): LanguageMapping | undefined {
		return this.settings.languageMappings.find(mapping => mapping.languageCode === languageCode);
	}
	
	
	
	private updateProgress(current: number, total: number): void {
		if (!this.currentOperation) return;
		
		const now = Date.now();
		const elapsed = now - this.currentOperation.progress.startTime;
		const avgTimePerNote = current > 0 ? elapsed / current : 0;
		const remainingNotes = total - current;
		const estimatedTimeRemaining = remainingNotes * avgTimePerNote;
		
		this.currentOperation.progress.current = current;
		this.currentOperation.progress.total = total;
		this.currentOperation.progress.percentage = Math.round((current / total) * 100);
		this.currentOperation.progress.estimatedTimeRemaining = estimatedTimeRemaining;
		
		// Notify progress callback
		if (this.progressCallback) {
			this.progressCallback(this.currentOperation.progress);
		}
	}
	
	private async testAnkiConnectConnection(): Promise<void> {
		try {
			const hasPermission = await this.ankiService.requestPermission();
			if (!hasPermission) {
				throw new Error('AnkiConnect permission not granted. Please ensure Anki is running and AnkiConnect is installed.');
			}
		} catch (error) {
			throw new Error(`Failed to connect to AnkiConnect: ${error instanceof Error ? error.message : 'Unknown error'}`);
		}
	}
	
	private async markNoteAsSynced(file: TFile): Promise<void> {
		try {
			const fileContent = await this.app.vault.read(file);
			const frontmatterRegex = /^---\n([\s\S]*?)\n---/;
			const match = fileContent.match(frontmatterRegex);
			
			if (match) {
				const frontmatter = match[1];
				const updatedFrontmatter = frontmatter.includes('anki_synced') 
					? frontmatter.replace(/anki_synced:\s*false/, 'anki_synced: true')
					: frontmatter + '\nanki_synced: true';
				
				const updatedContent = fileContent.replace(frontmatterRegex, `---\n${updatedFrontmatter}\n---`);
				await this.app.vault.modify(file, updatedContent);
			} else {
				// Add frontmatter with anki_synced if none exists
				const newContent = `---\nanki_synced: true\n---\n\n${fileContent}`;
				await this.app.vault.modify(file, newContent);
			}
		} catch (error) {
			// Don't fail the batch operation if we can't mark as synced, but log it
			console.error(`Failed to mark note as synced: ${file.path}`, error);
		}
	}
	
	private createErrorFromRejection(reason: any): BatchError {
		const fileName = reason?.fileName || 'Unknown File';
		const filePath = reason?.filePath || '';
		const errorMessage = reason?.message || reason?.error || 'Unknown error';
		
		return {
			fileName,
			filePath,
			error: errorMessage,
			timestamp: Date.now()
		};
	}
	
	private generateOperationId(): string {
		return `batch_${Date.now()}_${Math.random().toString(36).substring(2, 11)}`;
	}
	
	getCurrentOperation(): BatchOperation | null {
		return this.currentOperation;
	}
}

// Helper classes for batch results
class BatchSuccess {
	fileName: string;
	filePath: string;
	noteId: number;
	deckName: string;
	languageCode: string;
	timestamp: number;
	
	constructor(file: TFile, noteId: number, deckName: string, languageCode: string) {
		this.fileName = file.basename;
		this.filePath = file.path;
		this.noteId = noteId;
		this.deckName = deckName;
		this.languageCode = languageCode;
		this.timestamp = Date.now();
	}
}

class BatchError {
	fileName: string;
	filePath: string;
	error: string;
	details?: string;
	timestamp: number;
	
	constructor(file: TFile, error: string, details?: string) {
		this.fileName = file.basename;
		this.filePath = file.path;
		this.error = error;
		this.details = details;
		this.timestamp = Date.now();
	}
}