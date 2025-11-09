import { App, TFile, Modal } from 'obsidian';

export class FileSelectorModal extends Modal {
	private eligibleFiles: TFile[];
	private selectedFiles: Set<string> = new Set();
	private onConfirm: (files: TFile[]) => void;
	
	// UI elements
	private fileListEl: HTMLElement;
	private searchInput: HTMLInputElement;
	private selectAllButton: HTMLButtonElement;
	private deselectAllButton: HTMLButtonElement;
	private confirmButton: HTMLButtonElement;
	private selectedCountEl: HTMLElement;
	
	constructor(app: App, eligibleFiles: TFile[], onConfirm: (files: TFile[]) => void) {
		super(app);
		this.eligibleFiles = eligibleFiles.sort((a, b) => a.basename.localeCompare(b.basename));
		this.onConfirm = onConfirm;
	}
	
	onOpen() {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass('anki-sync-file-selector-modal');
		
		// Create header
		const headerEl = contentEl.createEl('div', { cls: 'anki-sync-file-selector-header' });
		headerEl.createEl('h2', { text: 'Select Notes to Sync' });
		
		// Create search
		const searchEl = contentEl.createEl('div', { cls: 'anki-sync-file-selector-search' });
		this.searchInput = searchEl.createEl('input', {
			type: 'text',
			placeholder: 'Search notes...',
			cls: 'anki-sync-file-selector-search-input'
		});
		
		this.searchInput.addEventListener('input', () => {
			this.filterFiles();
		});
		
		// Create actions
		const actionsEl = contentEl.createEl('div', { cls: 'anki-sync-file-selector-actions' });
		
		this.selectAllButton = actionsEl.createEl('button', {
			text: 'Select All',
			cls: 'mod-cta'
		});
		
		this.deselectAllButton = actionsEl.createEl('button', {
			text: 'Deselect All',
			cls: 'mod-cancel'
		});
		
		// Selected count
		this.selectedCountEl = actionsEl.createEl('span', {
			cls: 'anki-sync-file-selector-count'
		});
		
		// Create file list container
		const listContainerEl = contentEl.createEl('div', { cls: 'anki-sync-file-selector-list-container' });
		
		this.fileListEl = listContainerEl.createEl('div', { 
			cls: 'anki-sync-file-selector-list' 
		});
		
		// Create footer actions
		const footerActionsEl = contentEl.createEl('div', { cls: 'anki-sync-file-selector-footer' });
		
		this.confirmButton = footerActionsEl.createEl('button', {
			text: 'Sync Selected Notes',
			cls: 'mod-cta'
		});
		
		const cancelButton = footerActionsEl.createEl('button', {
			text: 'Cancel',
			cls: 'mod-cancel'
		});
		
		// Setup event handlers
		this.selectAllButton.onclick = () => this.selectAll();
		this.deselectAllButton.onclick = () => this.deselectAll();
		this.confirmButton.onclick = () => this.confirmSelection();
		cancelButton.onclick = () => this.close();
		
		// Render initial file list
		this.renderFileList();
		this.updateSelectedCount();
		this.updateButtonStates();
	}
	
	onClose() {
		// Cleanup
	}
	
	private renderFileList(): void {
		this.fileListEl.empty();
		
		if (this.eligibleFiles.length === 0) {
			this.fileListEl.createEl('div', {
				text: 'No eligible notes found. Notes must have exactly one vocab tag and not be already synced.',
				cls: 'anki-sync-file-selector-empty'
			});
			return;
		}
		
		this.eligibleFiles.forEach(file => {
			const fileItemEl = this.fileListEl.createEl('div', {
				cls: 'anki-sync-file-selector-item'
			});
			
			// Checkbox
			const checkboxEl = fileItemEl.createEl('input', {
				type: 'checkbox',
				cls: 'anki-sync-file-selector-checkbox'
			});
			
			checkboxEl.checked = this.selectedFiles.has(file.path);
			checkboxEl.addEventListener('change', (e) => {
				e.stopPropagation();
				this.toggleFileSelection(file, checkboxEl.checked);
			});
			
			// File info
			const fileInfoEl = fileItemEl.createEl('div', {
				cls: 'anki-sync-file-selector-info'
			});
			
			fileInfoEl.createEl('div', {
				text: file.basename,
				cls: 'anki-sync-file-selector-name'
			});
			
			fileInfoEl.createEl('div', {
				text: file.path,
				cls: 'anki-sync-file-selector-path'
			});
			
			// Click handler for the entire item
			fileItemEl.addEventListener('click', (e) => {
				if (e.target !== checkboxEl) {
					checkboxEl.checked = !checkboxEl.checked;
					this.toggleFileSelection(file, checkboxEl.checked);
				}
			});
		});
	}
	
	private filterFiles(): void {
		const searchTerm = this.searchInput.value.toLowerCase().trim();
		
		if (searchTerm === '') {
			// Show all files
			this.eligibleFiles.forEach((file, index) => {
				const itemEl = this.fileListEl.children[index] as HTMLElement;
				if (itemEl) {
					itemEl.style.display = '';
				}
			});
			return;
		}
		
		// Filter files based on search term
		this.eligibleFiles.forEach((file, index) => {
			const itemEl = this.fileListEl.children[index] as HTMLElement;
			if (itemEl) {
				const matchesSearch = file.basename.toLowerCase().includes(searchTerm) ||
									file.path.toLowerCase().includes(searchTerm);
				itemEl.style.display = matchesSearch ? '' : 'none';
			}
		});
	}
	
	private toggleFileSelection(file: TFile, selected: boolean): void {
		if (selected) {
			this.selectedFiles.add(file.path);
		} else {
			this.selectedFiles.delete(file.path);
		}
		
		this.updateSelectedCount();
		this.updateButtonStates();
	}
	
	private selectAll(): void {
		this.eligibleFiles.forEach(file => {
			this.selectedFiles.add(file.path);
		});
		
		// Update checkboxes
		const checkboxes = this.fileListEl.querySelectorAll('.anki-sync-file-selector-checkbox') as NodeListOf<HTMLInputElement>;
		checkboxes.forEach(checkbox => {
			checkbox.checked = true;
		});
		
		this.updateSelectedCount();
		this.updateButtonStates();
	}
	
	private deselectAll(): void {
		this.selectedFiles.clear();
		
		// Update checkboxes
		const checkboxes = this.fileListEl.querySelectorAll('.anki-sync-file-selector-checkbox') as NodeListOf<HTMLInputElement>;
		checkboxes.forEach(checkbox => {
			checkbox.checked = false;
		});
		
		this.updateSelectedCount();
		this.updateButtonStates();
	}
	
	private updateSelectedCount(): void {
		const count = this.selectedFiles.size;
		const total = this.eligibleFiles.length;
		
		this.selectedCountEl.textContent = `${count} of ${total} selected`;
	}
	
	private updateButtonStates(): void {
		const hasSelection = this.selectedFiles.size > 0;
		const hasAllSelected = this.selectedFiles.size === this.eligibleFiles.length;
		
		this.confirmButton.disabled = !hasSelection;
		this.selectAllButton.disabled = hasAllSelected;
		this.deselectAllButton.disabled = !hasSelection;
	}
	
	private confirmSelection(): void {
		const selectedFiles = this.eligibleFiles.filter(file => 
			this.selectedFiles.has(file.path)
		);
		
		if (selectedFiles.length > 0) {
			this.onConfirm(selectedFiles);
			this.close();
		}
	}
}