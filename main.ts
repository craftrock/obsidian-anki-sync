import { App, Modal, Plugin, PluginSettingTab, Setting } from 'obsidian';
import { AnkiConnectService, AnkiNoteData } from './anki-connect';

interface FieldMapping {
	frontmatterKey: string;
	ankiField: string;
	required: boolean;
}

interface LanguageMapping {
	languageCode: string;
	deckName: string;
	noteType: string;
	fieldMappings: FieldMapping[];
}

interface ErrorModalOptions {
	title: string;
	message: string;
	details?: string;
	actions?: Array<{
		text: string;
		callback: () => void;
		primary?: boolean;
	}>;
}

interface ValidationResult {
	valid: boolean;
	errors: string[];
	missingRequired: string[];
	extractedFields: { [key: string]: any };
	frontmatter?: any;
	isSynced?: boolean;
}

interface AnkiSyncSettings {
	ankiConnectPort: number;
	requiredTag: string;
	languageMappings: LanguageMapping[];
}

class ErrorModal extends Modal {
	private options: ErrorModalOptions;

	constructor(app: App, options: ErrorModalOptions) {
		super(app);
		this.options = options;
	}

	onOpen() {
		const {contentEl} = this;
		contentEl.createEl('h2', { text: this.options.title, cls: 'error-modal-title' });
		contentEl.createEl('p', { text: this.options.message, cls: 'error-modal-message' });
		
		if (this.options.details) {
			const detailsEl = contentEl.createEl('details', { cls: 'error-modal-details' });
			detailsEl.createEl('summary', { text: 'Details' });
			detailsEl.createEl('pre', { text: this.options.details });
		}

		const buttonContainer = contentEl.createDiv('error-modal-actions');
		
		if (this.options.actions && this.options.actions.length > 0) {
			this.options.actions.forEach(action => {
				const button = buttonContainer.createEl('button', { 
					text: action.text,
					cls: action.primary ? 'mod-cta' : ''
				});
				button.addEventListener('click', () => {
					action.callback();
					this.close();
				});
			});
		} else {
			const closeButton = buttonContainer.createEl('button', { text: 'Close' });
			closeButton.addEventListener('click', () => this.close());
		}
	}

	onClose() {
		const {contentEl} = this;
		contentEl.empty();
	}
}

const DEFAULT_SETTINGS: AnkiSyncSettings = {
	ankiConnectPort: 8765,
	requiredTag: 'vocab',
	languageMappings: [],
}

export default class AnkiSync extends Plugin {
	settings: AnkiSyncSettings;

	async onload() {
		await this.loadSettings();

		this.addCommand({
			id: 'anki-sync-current-note',
			name: 'Sync current note',
			checkCallback: (checking: boolean) => {
				const activeFile = this.app.workspace.getActiveFile();
				if (!activeFile) {
					return false;
				}

				const tagAnalysis = this.analyzeTags(activeFile);
				if (!tagAnalysis || tagAnalysis.vocabTagCount !== 1) {
					return false;
				}

				if (!checking) {
					// Check if note is already synced and show appropriate error
					if (this.isNoteSynced(activeFile)) {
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

				const tagAnalysis = this.analyzeTags(activeFile);
				if (!tagAnalysis || tagAnalysis.vocabTagCount !== 1) {
					return false;
				}

				if (!checking) {
					this.forceSyncNote(activeFile, tagAnalysis);
				}

				return true;
			}
		})

		// This adds a settings tab so the user can configure various aspects of the plugin
		this.addSettingTab(new AnkiSyncSettingTab(this.app, this));
	}

	onunload() {

	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}

	analyzeTags(file: any) {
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

	private isNoteSynced(file: any): boolean {
		const fileCache = this.app.metadataCache.getFileCache(file);
		const frontmatter = fileCache?.frontmatter;
		
		// Check if anki_synced is explicitly true
		return frontmatter?.anki_synced === true;
	}

	async syncNote(file: any, tagAnalysis: any) {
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
		const frontmatterValidation = this.validateNoteFrontmatter(file, mapping);
		if (!frontmatterValidation.valid) {
			this.showFrontmatterValidationError(file, frontmatterValidation, mapping);
			return;
		}
		
		console.log('Frontmatter validation passed:', frontmatterValidation.extractedFields);
		
		// Create Anki card
		await this.createAnkiCard(file, mapping, frontmatterValidation.extractedFields);
	}

	async forceSyncNote(file: any, tagAnalysis?: any) {
		console.log('Force syncing note:', file.basename);
		
		const analysis = tagAnalysis || this.analyzeTags(file);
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
		const frontmatterValidation = this.validateNoteFrontmatterForForceSync(file, mapping);
		if (!frontmatterValidation.valid) {
			this.showFrontmatterValidationError(file, frontmatterValidation, mapping);
			return;
		}
		
		console.log('Frontmatter validation passed:', frontmatterValidation.extractedFields);
		
		// Create Anki card
		await this.createAnkiCard(file, mapping, frontmatterValidation.extractedFields);
	}

	private validateNoteFrontmatterForForceSync(file: any, mapping: LanguageMapping): ValidationResult {
		const fileCache = this.app.metadataCache.getFileCache(file);
		const frontmatter = fileCache?.frontmatter;
		
		const result: ValidationResult = {
			valid: true,
			errors: [],
			missingRequired: [],
			extractedFields: {},
			frontmatter,
			isSynced: this.isNoteSynced(file)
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

	private validateNoteFrontmatter(file: any, mapping: LanguageMapping): ValidationResult {
		const fileCache = this.app.metadataCache.getFileCache(file);
		const frontmatter = fileCache?.frontmatter;
		
		const result: ValidationResult = {
			valid: true,
			errors: [],
			missingRequired: [],
			extractedFields: {},
			frontmatter,
			isSynced: this.isNoteSynced(file)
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

			// Prepare note data for Anki
			console.log('Creating Anki card with data:', {
				deckName: mapping.deckName,
				modelName: mapping.noteType,
				extractedFields,
				fieldMappings: mapping.fieldMappings
			});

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
						const tagAnalysis = this.analyzeTags(file);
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
				this.display();
			};

			container.createEl('hr');
		});
	}

	renderFieldMappings(container: Element, languageIndex: number) {
		container.empty();

		const mapping = this.plugin.settings.languageMappings[languageIndex];
		mapping.fieldMappings.forEach((fieldMapping, fieldIndex) => {
			const fieldEl = container.createDiv('field-mapping');

			new Setting(fieldEl)
				.setName('Frontmatter Key')
				.setDesc('Key in note frontmatter')
				.addText(text => text
					.setPlaceholder('question')
					.setValue(fieldMapping.frontmatterKey)
					.onChange(async (value) => {
						this.plugin.settings.languageMappings[languageIndex].fieldMappings[fieldIndex].frontmatterKey = value.trim();
						await this.plugin.saveSettings();
					}));

			new Setting(fieldEl)
				.setName('Anki Field')
				.setDesc('Field name in Anki')
				.addText(text => text
					.setPlaceholder('Front')
					.setValue(fieldMapping.ankiField)
					.onChange(async (value) => {
						this.plugin.settings.languageMappings[languageIndex].fieldMappings[fieldIndex].ankiField = value.trim();
						await this.plugin.saveSettings();
					}));

			new Setting(fieldEl)
				.setName('Required')
				.setDesc('Is this field required?')
				.addToggle(toggle => toggle
					.setValue(fieldMapping.required)
					.onChange(async (value) => {
						this.plugin.settings.languageMappings[languageIndex].fieldMappings[fieldIndex].required = value;
						await this.plugin.saveSettings();
					}));

			const deleteFieldButton = fieldEl.createEl('button', { text: 'Delete', cls: 'mod-warning' });
			deleteFieldButton.onclick = () => {
				this.plugin.settings.languageMappings[languageIndex].fieldMappings.splice(fieldIndex, 1);
				this.plugin.saveSettings();
				this.renderFieldMappings(container, languageIndex);
			};

			container.createEl('hr');
		});
	}
}
