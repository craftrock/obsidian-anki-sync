import { App, Plugin, PluginSettingTab, Setting } from 'obsidian';
import { AnkiConnectService, AnkiNoteData } from './anki-connect';
import { AnkiSyncSettings, LanguageMapping, ValidationResult, TagAnalysisResult, BatchOperation } from './src/types';
import { DEFAULT_SETTINGS } from './src/settings';
import { TagAnalyzer } from './src/utils/tag-analyzer';
import { NoteValidator } from './src/utils/validator';
import { ErrorModal } from './src/ui/error-modal';
import { BatchSyncProcessor } from './src/batch-sync';
import { ProgressModal } from './src/ui/progress-modal';
import { FileSelectorModal } from './src/ui/file-selector-modal';
import { BatchResultsModal } from './src/ui/batch-results-modal';

export default class AnkiSync extends Plugin {
	settings: AnkiSyncSettings;
	private tagAnalyzer: TagAnalyzer;
	private noteValidator: NoteValidator;
	private batchProcessor: BatchSyncProcessor;

	async onload() {
		await this.loadSettings();

		// Initialize utility classes
		this.tagAnalyzer = new TagAnalyzer(this.app, this.settings);
		this.noteValidator = new NoteValidator(this.app, this.tagAnalyzer);
		this.batchProcessor = new BatchSyncProcessor(this.app, this.settings);

		this.addCommand({
			id: 'anki-sync-current-note',
			name: 'Sync current note',
			checkCallback: (checking: boolean) => {
				const activeFile = this.app.workspace.getActiveFile();
				if (!activeFile) {
					return false;
				}

				const tagAnalysis = this.tagAnalyzer.analyzeTags(activeFile);
				if (!tagAnalysis || tagAnalysis.vocabTagCount !== 1) {
					return false;
				}

				if (!checking) {
					// Check if note is already synced and show appropriate error
					if (this.tagAnalyzer.isNoteSynced(activeFile)) {
						this.showAlreadySyncedError(activeFile);
					} else {
						this.syncNote(activeFile, tagAnalysis);
					}
				}

				return true;
			}
		})

		this.addCommand({
			id: 'anki-force-sync-current-note',
			name: 'Force sync current note',
			checkCallback: (checking: boolean) => {
				const activeFile = this.app.workspace.getActiveFile();
				if (!activeFile) {
					return false;
				}

				const tagAnalysis = this.tagAnalyzer.analyzeTags(activeFile);
				if (!tagAnalysis || tagAnalysis.vocabTagCount !== 1) {
					return false;
				}

				if (!checking) {
					this.forceSyncNote(activeFile, tagAnalysis);
				}

				return true;
			}
		})

		// Add batch commands
		this.addBatchCommands();

		// This adds a settings tab so the user can configure various aspects of the plugin
		this.addSettingTab(new AnkiSyncSettingTab(this.app, this));
	}

	onunload() {

	}

	private addBatchCommands(): void {
		// Sync all eligible notes
		this.addCommand({
			id: 'anki-sync-all-eligible',
			name: 'Sync all eligible notes',
			callback: () => this.syncAllEligibleNotes()
		});
		
		// Sync selected notes
		this.addCommand({
			id: 'anki-sync-selected-notes',
			name: 'Sync selected notes',
			callback: () => this.syncSelectedNotes()
		});
	}

	private async syncAllEligibleNotes(): Promise<void> {
		try {
			// Create operation
			const operation: BatchOperation = {
				id: `batch_${Date.now()}`,
				type: 'all',
				status: 'pending',
				progress: {
					current: 0,
					total: 0,
					percentage: 0,
					currentFileName: 'Preparing...',
					startTime: Date.now(),
					estimatedTimeRemaining: 0,
					errors: [],
					successes: []
				},
				settings: this.settings.batchSettings
			};
			
			// Show progress modal
			const progressModal = new ProgressModal(this.app, operation, {
				onComplete: (result) => {
					// Show results modal when complete
					new BatchResultsModal(this.app, result).open();
				},
				onCancel: () => {
					// Cancel the operation
					this.batchProcessor.cancelCurrentOperation();
				}
			});
			
			progressModal.open();
			
			// Set up progress callback
			this.batchProcessor.setProgressCallback((progress) => {
				operation.progress = progress;
				progressModal.updateOperation(operation);
			});
			
			// Start the batch operation
			const result = await this.batchProcessor.syncAllEligibleNotes(this.settings.batchSettings);
			
			// Update operation with result
			(operation as any).result = result;
			operation.status = result.failed === 0 ? 'completed' : 'completed';
			
		} catch (error) {
			new ErrorModal(this.app, {
				title: 'Batch Sync Failed',
				message: `Failed to sync all eligible notes: ${error instanceof Error ? error.message : 'Unknown error'}`,
				actions: [
					{
						text: 'Close',
						primary: true,
						callback: () => {}
					}
				]
			}).open();
		}
	}

	private async syncSelectedNotes(): Promise<void> {
		try {
			// Get eligible files
			const eligibleFiles = this.batchProcessor['getEligibleFiles']();
			
			if (eligibleFiles.length === 0) {
				new ErrorModal(this.app, {
					title: 'No Eligible Notes',
					message: 'No notes found that are eligible for syncing. Notes must have exactly one vocab tag and not be already synced.',
					actions: [
						{
							text: 'Close',
							primary: true,
							callback: () => {}
						}
					]
				}).open();
				return;
			}
			
			// Show file selector modal
			const fileSelectorModal = new FileSelectorModal(this.app, eligibleFiles, (selectedFiles) => {
				if (selectedFiles.length === 0) {
					return;
				}
				
				// Create operation
				const operation: BatchOperation = {
					id: `batch_${Date.now()}`,
					type: 'selected',
					status: 'pending',
					progress: {
						current: 0,
						total: selectedFiles.length,
						percentage: 0,
						currentFileName: 'Preparing...',
						startTime: Date.now(),
						estimatedTimeRemaining: 0,
						errors: [],
						successes: []
					},
					settings: this.settings.batchSettings
				};
				
				// Show progress modal
				const progressModal = new ProgressModal(this.app, operation, {
					onComplete: (result) => {
						// Show results modal when complete
						new BatchResultsModal(this.app, result).open();
					},
					onCancel: () => {
						// Cancel the operation
						this.batchProcessor.cancelCurrentOperation();
					}
				});
				
				progressModal.open();
				
				// Set up progress callback
				this.batchProcessor.setProgressCallback((progress) => {
					operation.progress = progress;
					progressModal.updateOperation(operation);
				});
				
				// Start the batch operation
				this.batchProcessor.syncSelectedNotes(selectedFiles, this.settings.batchSettings);
			});
			
			fileSelectorModal.open();
			
		} catch (error) {
			new ErrorModal(this.app, {
				title: 'File Selection Failed',
				message: `Failed to show file selector: ${error instanceof Error ? error.message : 'Unknown error'}`,
				actions: [
					{
						text: 'Close',
						primary: true,
						callback: () => {}
					}
				]
			}).open();
		}
	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
		// Reinitialize utilities with new settings
		this.tagAnalyzer = new TagAnalyzer(this.app, this.settings);
		this.noteValidator = new NoteValidator(this.app, this.tagAnalyzer);
		this.batchProcessor = new BatchSyncProcessor(this.app, this.settings);
	}

	async saveSettings() {
		await this.saveData(this.settings);
		// Reinitialize utilities with new settings
		this.tagAnalyzer = new TagAnalyzer(this.app, this.settings);
		this.noteValidator = new NoteValidator(this.app, this.tagAnalyzer);
		this.batchProcessor = new BatchSyncProcessor(this.app, this.settings);
	}

	async syncNote(file: any, tagAnalysis: TagAnalysisResult) {
		console.log('Syncing note:', file.basename);
		console.log('Tag analysis:', tagAnalysis);

		if (tagAnalysis.vocabTagCount > 1) {
			new ErrorModal(this.app, {
				title: 'Multiple Language Tags',
				message: `Note has multiple language tags: ${tagAnalysis.fullTags.join(', ')}. Please use only one language tag per note.`,
				details: `Found tags: ${tagAnalysis.fullTags.join(', ')}\nLanguage codes: ${tagAnalysis.languageCodes.join(', ')}`,
				actions: [
					{
						text: 'Open Note',
						primary: true,
						callback: () => {
							const activeFile = this.app.workspace.getActiveFile();
							if (activeFile) {
								this.app.workspace.getLeaf().openFile(activeFile);
							}
						}
					},
					{
						text: 'Close',
						callback: () => {}
					}
				]
			}).open();
			return;
		}

		const languageCode = tagAnalysis.languageCodes[0];
		const mapping = this.settings.languageMappings.find(m => m.languageCode === languageCode);

		if (!mapping) {
			new ErrorModal(this.app, {
				title: 'Missing Language Mapping',
				message: `No mapping configured for language: ${languageCode}. Please create a mapping for this language in settings.`,
				details: `Language code extracted from tag: ${languageCode}\nConfigured languages: ${this.settings.languageMappings.map(m => m.languageCode).filter(c => c).join(', ') || 'None'}`,
				actions: [
					{
						text: 'Open Settings',
						primary: true,
						callback: () => {
							(this.app as any).setting.open();
							(this.app as any).setting.openTabById(this.manifest.id);
						}
					},
					{
						text: 'Close',
						callback: () => {}
					}
				]
			}).open();
			return;
		}

		console.log('Found mapping:', mapping);
		
		// Validate frontmatter
		const frontmatterValidation = this.noteValidator.validateNoteFrontmatter(file, mapping);
		if (!frontmatterValidation.valid) {
			this.showFrontmatterValidationError(file, frontmatterValidation, mapping);
			return;
		}
		
		console.log('Frontmatter validation passed:', frontmatterValidation.extractedFields);
		
		// Create Anki card
		await this.createAnkiCard(file, mapping, frontmatterValidation.extractedFields);
	}

	async forceSyncNote(file: any, tagAnalysis?: TagAnalysisResult | null) {
		console.log('Force syncing note:', file.basename);
		
		const analysis = tagAnalysis || this.tagAnalyzer.analyzeTags(file);
		if (!analysis || analysis.vocabTagCount !== 1) {
			new ErrorModal(this.app, {
				title: 'Invalid Note for Sync',
				message: 'This note is not eligible for syncing. It must have exactly one vocab tag.',
				actions: [
					{
						text: 'Close',
						callback: () => {}
					}
				]
			}).open();
			return;
		}

		if (analysis.vocabTagCount > 1) {
			new ErrorModal(this.app, {
				title: 'Multiple Language Tags',
				message: `Note has multiple language tags: ${analysis.fullTags.join(', ')}. Please use only one language tag per note.`,
				details: `Found tags: ${analysis.fullTags.join(', ')}\nLanguage codes: ${analysis.languageCodes.join(', ')}`,
				actions: [
					{
						text: 'Open Note',
						primary: true,
						callback: () => {
							this.app.workspace.getLeaf().openFile(file);
						}
					},
					{
						text: 'Close',
						callback: () => {}
					}
				]
			}).open();
			return;
		}

		const languageCode = analysis.languageCodes[0];
		const mapping = this.settings.languageMappings.find(m => m.languageCode === languageCode);

		if (!mapping) {
			new ErrorModal(this.app, {
				title: 'Missing Language Mapping',
				message: `No mapping configured for language: ${languageCode}. Please create a mapping for this language in settings.`,
				details: `Language code extracted from tag: ${languageCode}\nConfigured languages: ${this.settings.languageMappings.map(m => m.languageCode).filter(c => c).join(', ') || 'None'}`,
				actions: [
					{
						text: 'Open Settings',
						primary: true,
						callback: () => {
							(this.app as any).setting.open();
							(this.app as any).setting.openTabById(this.manifest.id);
						}
					},
					{
						text: 'Close',
						callback: () => {}
					}
				]
			}).open();
			return;
		}

		console.log('Found mapping:', mapping);
		
		// For force sync, we skip the sync status check in validation
		const frontmatterValidation = this.noteValidator.validateNoteFrontmatterForForceSync(file, mapping);
		if (!frontmatterValidation.valid) {
			this.showFrontmatterValidationError(file, frontmatterValidation, mapping);
			return;
		}
		
		console.log('Frontmatter validation passed:', frontmatterValidation.extractedFields);
		
		// Create Anki card
		await this.createAnkiCard(file, mapping, frontmatterValidation.extractedFields);
	}

	private showFrontmatterValidationError(file: any, validation: ValidationResult, mapping: LanguageMapping) {
		const details = [
			`Note: ${file.basename}`,
			`Language: ${mapping.languageCode}`,
			`Deck: ${mapping.deckName}`,
			`Note Type: ${mapping.noteType}`,
			'',
			'Configured field mappings:',
			...mapping.fieldMappings.map(fm => 
				`  ${fm.frontmatterKey} → ${fm.ankiField} ${fm.required ? '(required)' : '(optional)'}`
			),
			'',
			'Current frontmatter:',
			validation.frontmatter ? JSON.stringify(validation.frontmatter, null, 2) : 'None'
		].join('\n');
		
		const actions = [
			{
				text: 'Open Note',
				primary: true,
				callback: () => {
					this.app.workspace.getLeaf().openFile(file);
				}
			},
			{
				text: 'Open Settings',
				callback: () => {
					(this.app as any).setting.open();
					(this.app as any).setting.openTabById(this.manifest.id);
				}
			},
			{
				text: 'Close',
				callback: () => {}
			}
		];
		
		if (validation.missingRequired.length > 0) {
			new ErrorModal(this.app, {
				title: 'Missing Required Frontmatter Fields',
				message: `This note is missing required frontmatter fields for Anki sync: ${validation.missingRequired.join(', ')}. Please add these fields to your note's YAML frontmatter.`,
				details,
				actions
			}).open();
		} else {
			new ErrorModal(this.app, {
				title: 'Frontmatter Validation Error',
				message: `Frontmatter validation failed: ${validation.errors.join(', ')}`,
				details,
				actions
			}).open();
		}
	}

	private async markNoteAsSynced(file: any): Promise<void> {
		try {
			// Use Obsidian's file processing to update frontmatter
			await this.app.fileManager.processFrontMatter(file, (frontmatter: any) => {
				frontmatter.anki_synced = true;
			});
			
			console.log(`Marked ${file.basename} as synced`);
		} catch (error) {
			console.error(`Failed to mark ${file.basename} as synced:`, error);
			// Don't fail the sync operation, just log the error
		}
	}

	private async createAnkiCard(file: any, mapping: LanguageMapping, extractedFields: { [key: string]: any }) {
		const ankiService = new AnkiConnectService(this.settings.ankiConnectPort);
		
		try {
			// Test connection to AnkiConnect
			const hasPermission = await ankiService.requestPermission();
			if (!hasPermission) {
				this.showAnkiConnectError('Connection Failed', 
					'Cannot connect to AnkiConnect. Please ensure Anki is running with AnkiConnect installed.',
					`Port: ${this.settings.ankiConnectPort}\nAnki must be running in the background.`);
				return;
			}

			// Validate deck exists
			const deckExists = await ankiService.validateDeck(mapping.deckName);
			if (!deckExists) {
				const availableDecks = await ankiService.getAvailableDecks();
				this.showAnkiConnectError('Deck Not Found', 
					`Deck '${mapping.deckName}' not found in Anki. Please create this deck in Anki first.`,
					`Requested deck: ${mapping.deckName}\nAvailable decks: ${availableDecks.join(', ') || 'None'}`);
				return;
			}

			// Validate note type exists
			const noteTypeExists = await ankiService.validateNoteType(mapping.noteType);
			if (!noteTypeExists) {
				const availableNoteTypes = await ankiService.getAvailableNoteTypes();
				this.showAnkiConnectError('Note Type Not Found', 
					`Note type '${mapping.noteType}' not found in Anki. Please create this note type in Anki first.`,
					`Requested note type: ${mapping.noteType}\nAvailable note types: ${availableNoteTypes.join(', ') || 'None'}`);
				return;
			}

			// Ensure all fields are strings and not empty
			const ankiFields: { [key: string]: string } = {};
			for (const [ankiField, value] of Object.entries(extractedFields)) {
				ankiFields[ankiField] = String(value || '').trim();
			}

			const noteData: AnkiNoteData = {
				deckName: mapping.deckName,
				modelName: mapping.noteType,
				fields: ankiFields,
				options: {
					allowDuplicate: false,
					duplicateScope: "deck"
				}
			};

			console.log('Final Anki note data:', noteData);

			// Create the card
			const noteId = await ankiService.addNote(noteData);
			
			// Mark note as synced
			await this.markNoteAsSynced(file);
			
			// Show success message
			this.showAnkiConnectSuccess('Card Created Successfully', 
				`Card created in deck '${mapping.deckName}' with note ID: ${noteId}`,
				{
					noteId,
					deckName: mapping.deckName,
					noteType: mapping.noteType,
					fields: extractedFields,
					markedAsSynced: true
				});

		} catch (error) {
			this.showAnkiConnectError('Anki Card Creation Failed', 
				`Failed to create card: ${error instanceof Error ? error.message : 'Unknown error'}`,
				`Note: ${file.basename}\nDeck: ${mapping.deckName}\nNote Type: ${mapping.noteType}\nError: ${error instanceof Error ? error.message : String(error)}`);
		}
	}

	private showAnkiConnectError(title: string, message: string, details?: string) {
		const actions = [
			{
				text: 'Open Settings',
				primary: true,
				callback: () => {
					(this.app as any).setting.open();
					(this.app as any).setting.openTabById(this.manifest.id);
				}
			},
			{
				text: 'Close',
				callback: () => {}
			}
		];

		new ErrorModal(this.app, {
			title,
			message,
			details,
			actions
		}).open();
	}

	private showAnkiConnectSuccess(title: string, message: string, details?: any) {
		const detailsText = details ? [
			`Note ID: ${details.noteId}`,
			`Deck: ${details.deckName}`,
			`Note Type: ${details.noteType}`,
			`Status: ${details.markedAsSynced ? 'Marked as synced' : 'Synced'}`,
			'',
			'Fields:',
			...Object.entries(details.fields).map(([key, value]) => `  ${key}: ${value}`)
		].join('\n') : undefined;

		new ErrorModal(this.app, {
			title,
			message,
			details: detailsText,
			actions: [
				{
					text: 'OK',
					primary: true,
					callback: () => {}
				}
			]
		}).open();
	}

	showErrorModal(title: string, message: string, details?: string) {
		new ErrorModal(this.app, {
			title,
			message,
			details
		}).open();
	}

	private showAlreadySyncedError(file: any) {
		new ErrorModal(this.app, {
			title: 'Note Already Synced',
			message: `This note has already been synced to Anki. Use 'Force sync current note' to re-sync if needed.`,
			details: `Note: ${file.basename}\nSync status: Already synced\nanki_synced: true`,
			actions: [
				{
					text: 'Force Sync',
					primary: true,
					callback: () => {
						const tagAnalysis = this.tagAnalyzer.analyzeTags(file);
						this.forceSyncNote(file, tagAnalysis);
					}
				},
				{
					text: 'Close',
					callback: () => {}
				}
			]
		}).open();
	}
}

class AnkiSyncSettingTab extends PluginSettingTab {
	plugin: AnkiSync;

	constructor(app: App, plugin: AnkiSync) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;

		containerEl.empty();

		new Setting(containerEl)
			.setName('AnkiConnect Port')
			.setDesc('Port number for AnkiConnect')
			.addText(text => text
				.setPlaceholder('8765')
				.setValue(this.plugin.settings.ankiConnectPort.toString())
				.onChange(async (value) => {
					this.plugin.settings.ankiConnectPort = Number.parseInt(value, 10);
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Required Tag')
			.setDesc('Notes must have this tag to be eligible for syncing (e.g., "vocab" or "deu/vocab")')
			.addText(text => text
				.setPlaceholder('vocab')
				.setValue(this.plugin.settings.requiredTag)
				.onChange(async (value) => {
					this.plugin.settings.requiredTag = value.trim();
					await this.plugin.saveSettings();
				}));

		containerEl.createEl('h3', { text: 'Language Mappings' });

		const mappingsContainer = containerEl.createDiv('language-mappings-container');
		this.renderLanguageMappings(mappingsContainer);

		const addMappingButton = containerEl.createEl('button', { text: 'Add Language Mapping' });
		addMappingButton.onclick = () => {
			this.plugin.settings.languageMappings.push({
				languageCode: '',
				deckName: '',
				noteType: '',
				fieldMappings: []
			});
			this.plugin.saveSettings();
			this.renderLanguageMappings(mappingsContainer);
		};

		// Add batch operations settings
		containerEl.createEl('h3', { text: 'Batch Operations Settings' });

		new Setting(containerEl)
			.setName('Processing Mode')
			.setDesc('Notes are processed sequentially (one at a time) to ensure reliability and prevent duplicates')
			.addText(text => text
				.setValue('Sequential (1 note at a time)')
				.setDisabled(true));

		new Setting(containerEl)
			.setName('Skip on Errors')
			.setDesc('Continue processing remaining notes when one fails (recommended for batch operations)')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.batchSettings.skipOnErrors)
				.onChange(async (value) => {
					this.plugin.settings.batchSettings.skipOnErrors = value;
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Show Progress')
			.setDesc('Display progress modal during batch operations')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.batchSettings.showProgress)
				.onChange(async (value) => {
					this.plugin.settings.batchSettings.showProgress = value;
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Enable Time Estimates')
			.setDesc('Show estimated time remaining during batch operations')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.batchSettings.enableTimeEstimates)
				.onChange(async (value) => {
					this.plugin.settings.batchSettings.enableTimeEstimates = value;
					await this.plugin.saveSettings();
				}));
	}

	renderLanguageMappings(container: Element) {
		container.empty();

		this.plugin.settings.languageMappings.forEach((mapping, index) => {
			const mappingEl = container.createDiv('language-mapping');
			mappingEl.createEl('h4', { text: `Language: ${mapping.languageCode || 'Not configured'}` });

			new Setting(mappingEl)
				.setName('Language Code')
				.setDesc('Language code extracted from tags (e.g., "deu", "en")')
				.addText(text => text
					.setPlaceholder('deu')
					.setValue(mapping.languageCode)
					.onChange(async (value) => {
						this.plugin.settings.languageMappings[index].languageCode = value.trim();
						await this.plugin.saveSettings();
						this.display();
					}));

			new Setting(mappingEl)
				.setName('Deck Name')
				.setDesc('Anki deck name for this language')
				.addText(text => text
					.setPlaceholder('German Vocab')
					.setValue(mapping.deckName)
					.onChange(async (value) => {
						this.plugin.settings.languageMappings[index].deckName = value.trim();
						await this.plugin.saveSettings();
					}));

			new Setting(mappingEl)
				.setName('Note Type')
				.setDesc('Anki note type (e.g., "Basic", "Cloze")')
				.addText(text => text
					.setPlaceholder('Basic')
					.setValue(mapping.noteType)
					.onChange(async (value) => {
						this.plugin.settings.languageMappings[index].noteType = value.trim();
						await this.plugin.saveSettings();
					}));

			mappingEl.createEl('h5', { text: 'Field Mappings' });
			const fieldMappingsContainer = mappingEl.createDiv('field-mappings');
			this.renderFieldMappings(fieldMappingsContainer, index);

			const addFieldButton = mappingEl.createEl('button', { text: 'Add Field Mapping' });
			addFieldButton.onclick = () => {
				this.plugin.settings.languageMappings[index].fieldMappings.push({
					frontmatterKey: '',
					ankiField: '',
					required: false
				});
				this.plugin.saveSettings();
				this.renderFieldMappings(fieldMappingsContainer, index);
			};

			const deleteButton = mappingEl.createEl('button', { text: 'Delete Language Mapping', cls: 'mod-warning' });
			deleteButton.onclick = () => {
				this.plugin.settings.languageMappings.splice(index, 1);
				this.plugin.saveSettings();
				this.renderLanguageMappings(container);
			};
		});
	}

	renderFieldMappings(container: Element, languageIndex: number) {
		container.empty();

		const mapping = this.plugin.settings.languageMappings[languageIndex];
		
		mapping.fieldMappings.forEach((fieldMapping, index) => {
			const fieldEl = container.createDiv('field-mapping');

			new Setting(fieldEl)
				.setName('Frontmatter Key')
				.setDesc('Key in note frontmatter (e.g., "question", "answer")')
				.addText(text => text
					.setPlaceholder('question')
					.setValue(fieldMapping.frontmatterKey)
					.onChange(async (value) => {
						this.plugin.settings.languageMappings[languageIndex].fieldMappings[index].frontmatterKey = value.trim();
						await this.plugin.saveSettings();
					}));

			new Setting(fieldEl)
				.setName('Anki Field')
				.setDesc('Corresponding field in Anki (e.g., "Front", "Back")')
				.addText(text => text
					.setPlaceholder('Front')
					.setValue(fieldMapping.ankiField)
					.onChange(async (value) => {
						this.plugin.settings.languageMappings[languageIndex].fieldMappings[index].ankiField = value.trim();
						await this.plugin.saveSettings();
					}));

			new Setting(fieldEl)
				.setName('Required')
				.setDesc('Is this field required for sync?')
				.addToggle(toggle => toggle
					.setValue(fieldMapping.required)
					.onChange(async (value) => {
						this.plugin.settings.languageMappings[languageIndex].fieldMappings[index].required = value;
						await this.plugin.saveSettings();
					}));

			const deleteButton = fieldEl.createEl('button', { text: 'Delete Field Mapping', cls: 'mod-warning' });
			deleteButton.onclick = () => {
				this.plugin.settings.languageMappings[languageIndex].fieldMappings.splice(index, 1);
				this.plugin.saveSettings();
				this.renderFieldMappings(container, languageIndex);
			};
		});
	}
}