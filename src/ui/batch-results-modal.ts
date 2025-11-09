import { App, Modal, Notice } from 'obsidian';
import { BatchResult } from '../types';

export class BatchResultsModal extends Modal {
	private result: BatchResult;
	
	constructor(app: App, result: BatchResult) {
		super(app);
		this.result = result;
	}
	
	onOpen() {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass('anki-sync-results-modal');
		
		// Create header
		const headerEl = contentEl.createEl('div', { cls: 'anki-sync-results-header' });
		
		if (this.result.failed === 0) {
			headerEl.createEl('h2', { text: '✅ Batch Sync Completed Successfully' });
		} else if (this.result.successful > 0) {
			headerEl.createEl('h2', { text: '⚠️ Batch Sync Completed with Errors' });
		} else {
			headerEl.createEl('h2', { text: '❌ Batch Sync Failed' });
		}
		
		// Create summary
		this.renderSummary(contentEl);
		
		// Create tabs for detailed results
		this.renderTabs(contentEl);
		
		// Create actions
		this.renderActions(contentEl);
	}
	
	onClose() {
		// Cleanup
	}
	
	private renderSummary(containerEl: HTMLElement): void {
		const summaryEl = containerEl.createEl('div', { cls: 'anki-sync-results-summary' });
		
		summaryEl.createEl('h3', { text: 'Operation Summary' });
		
		const statsEl = summaryEl.createEl('div', { cls: 'anki-sync-results-stats' });
		
		// Duration
		const durationSeconds = Math.floor(this.result.duration / 1000);
		statsEl.createEl('div', { 
			text: `Duration: ${durationSeconds}s`,
			cls: 'anki-sync-result-stat'
		});
		
		// Total
		statsEl.createEl('div', { 
			text: `Total: ${this.result.total}`,
			cls: 'anki-sync-result-stat'
		});
		
		// Successful
		statsEl.createEl('div', { 
			text: `Successful: ${this.result.successful}`,
			cls: 'anki-sync-result-stat success'
		});
		
		// Failed
		statsEl.createEl('div', { 
			text: `Failed: ${this.result.failed}`,
			cls: 'anki-sync-result-stat error'
		});
		
		// Skipped
		statsEl.createEl('div', { 
			text: `Skipped: ${this.result.skipped}`,
			cls: 'anki-sync-result-stat skipped'
		});
		
		// Success rate
		const successRate = this.result.total > 0 ? Math.round((this.result.successful / this.result.total) * 100) : 0;
		statsEl.createEl('div', { 
			text: `Success Rate: ${successRate}%`,
			cls: `anki-sync-result-stat ${successRate >= 90 ? 'success' : successRate >= 50 ? 'warning' : 'error'}`
		});
	}
	
	private renderTabs(containerEl: HTMLElement): void {
		const tabsEl = containerEl.createEl('div', { cls: 'anki-sync-results-tabs' });
		
		// Tab buttons
		const tabButtonsEl = tabsEl.createEl('div', { cls: 'anki-sync-results-tab-buttons' });
		
		const successesTabButton = tabButtonsEl.createEl('button', {
			text: `Successful (${this.result.successes.length})`,
			cls: 'anki-sync-results-tab-button active'
		});
		
		const errorsTabButton = tabButtonsEl.createEl('button', {
			text: `Errors (${this.result.errors.length})`,
			cls: 'anki-sync-results-tab-button'
		});
		
		// Tab content
		const tabContentEl = tabsEl.createEl('div', { cls: 'anki-sync-results-tab-content' });
		
		// Successes tab
		const successesTabEl = tabContentEl.createEl('div', { 
			cls: 'anki-sync-results-tab active' 
		});
		this.renderSuccesses(successesTabEl);
		
		// Errors tab
		const errorsTabEl = tabContentEl.createEl('div', { 
			cls: 'anki-sync-results-tab' 
		});
		this.renderErrors(errorsTabEl);
		
		// Tab switching logic
		successesTabButton.onclick = () => {
			// Update buttons
			successesTabButton.addClass('active');
			errorsTabButton.removeClass('active');
			
			// Update content
			successesTabEl.addClass('active');
			errorsTabEl.removeClass('active');
		};
		
		errorsTabButton.onclick = () => {
			// Update buttons
			errorsTabButton.addClass('active');
			successesTabButton.removeClass('active');
			
			// Update content
			errorsTabEl.addClass('active');
			successesTabEl.removeClass('active');
		};
		
		// Auto-select errors tab if there are errors
		if (this.result.errors.length > 0) {
			errorsTabButton.click();
		}
	}
	
	private renderSuccesses(containerEl: HTMLElement): void {
		if (this.result.successes.length === 0) {
			containerEl.createEl('div', {
				text: 'No notes were successfully synced.',
				cls: 'anki-sync-results-empty'
			});
			return;
		}
		
		const successesListEl = containerEl.createEl('div', { 
			cls: 'anki-sync-results-list' 
		});
		
		this.result.successes.forEach(success => {
			const successItemEl = successesListEl.createEl('div', { 
				cls: 'anki-sync-result-item success' 
			});
			
			// Icon
			successItemEl.createEl('span', { 
				text: '✅',
				cls: 'anki-sync-result-icon'
			});
			
			// Content
			const contentEl = successItemEl.createEl('div', { 
				cls: 'anki-sync-result-content' 
			});
			
			// File name
			contentEl.createEl('div', { 
				text: success.fileName,
				cls: 'anki-sync-result-filename'
			});
			
			// Details
			const detailsEl = contentEl.createEl('div', { 
				cls: 'anki-sync-result-details' 
			});
			
			detailsEl.createEl('span', { 
				text: `Deck: ${success.deckName}`,
				cls: 'anki-sync-result-detail'
			});
			
			detailsEl.createEl('span', { 
				text: `Language: ${success.languageCode}`,
				cls: 'anki-sync-result-detail'
			});
			
			detailsEl.createEl('span', { 
				text: `Note ID: ${success.noteId}`,
				cls: 'anki-sync-result-detail'
			});
			
			// Open note button
			const openButtonEl = successItemEl.createEl('button', {
				text: 'Open Note',
				cls: 'anki-sync-result-action'
			});
			
			openButtonEl.onclick = () => {
				this.openNote(success.filePath);
			};
		});
	}
	
	private renderErrors(containerEl: HTMLElement): void {
		if (this.result.errors.length === 0) {
			containerEl.createEl('div', {
				text: 'No errors occurred.',
				cls: 'anki-sync-results-empty'
			});
			return;
		}
		
		const errorsListEl = containerEl.createEl('div', { 
			cls: 'anki-sync-results-list' 
		});
		
		this.result.errors.forEach(error => {
			const errorItemEl = errorsListEl.createEl('div', { 
				cls: 'anki-sync-result-item error' 
			});
			
			// Icon
			errorItemEl.createEl('span', { 
				text: '❌',
				cls: 'anki-sync-result-icon'
			});
			
			// Content
			const contentEl = errorItemEl.createEl('div', { 
				cls: 'anki-sync-result-content' 
			});
			
			// File name
			contentEl.createEl('div', { 
				text: error.fileName,
				cls: 'anki-sync-result-filename'
			});
			
			// Error message
			contentEl.createEl('div', { 
				text: error.error,
				cls: 'anki-sync-result-error-message'
			});
			
			// Details (if available)
			if (error.details) {
				const detailsEl = contentEl.createEl('div', { 
					cls: 'anki-sync-result-error-details' 
				});
				detailsEl.createEl('span', { text: error.details });
			}
			
			// Actions
			const actionsEl = errorItemEl.createEl('div', { 
				cls: 'anki-sync-result-actions' 
			});
			
			// Open note button
			if (error.filePath) {
				const openButtonEl = actionsEl.createEl('button', {
					text: 'Open Note',
					cls: 'anki-sync-result-action'
				});
				
				openButtonEl.onclick = () => {
					this.openNote(error.filePath);
				};
			}
			
			// Copy error button
			const copyButtonEl = actionsEl.createEl('button', {
				text: 'Copy Error',
				cls: 'anki-sync-result-action'
			});
			
			copyButtonEl.onclick = () => {
				this.copyErrorToClipboard(error);
			};
		});
	}
	
	private renderActions(containerEl: HTMLElement): void {
		const actionsEl = containerEl.createEl('div', { cls: 'anki-sync-results-actions' });
		
		// Export results button
		const exportButtonEl = actionsEl.createEl('button', {
			text: 'Export Results',
			cls: 'mod-cta'
		});
		
		exportButtonEl.onclick = () => {
			this.exportResults();
		};
		
		// Close button
		const closeButtonEl = actionsEl.createEl('button', {
			text: 'Close',
			cls: 'mod-cancel'
		});
		
		closeButtonEl.onclick = () => {
			this.close();
		};
	}
	
	private openNote(filePath: string): void {
		const file = this.app.vault.getAbstractFileByPath(filePath);
		if (file instanceof this.app.workspace.constructor) {
			this.app.workspace.openLinkText(filePath, '', false);
		} else {
			new Notice('Could not open note');
		}
	}
	
	private copyErrorToClipboard(error: any): void {
		const errorText = `File: ${error.fileName}\nError: ${error.error}${error.details ? `\nDetails: ${error.details}` : ''}`;
		
		navigator.clipboard.writeText(errorText).then(() => {
			new Notice('Error copied to clipboard');
		}).catch(() => {
			new Notice('Failed to copy error to clipboard');
		});
	}
	
	private exportResults(): void {
		const exportData = {
			timestamp: new Date().toISOString(),
			summary: {
				total: this.result.total,
				successful: this.result.successful,
				failed: this.result.failed,
				skipped: this.result.skipped,
				duration: this.result.duration,
				successRate: this.result.total > 0 ? Math.round((this.result.successful / this.result.total) * 100) : 0
			},
			successes: this.result.successes,
			errors: this.result.errors
		};
		
		const exportText = JSON.stringify(exportData, null, 2);
		const blob = new Blob([exportText], { type: 'application/json' });
		const url = URL.createObjectURL(blob);
		
		const a = document.createElement('a');
		a.href = url;
		a.download = `anki-sync-results-${Date.now()}.json`;
		document.body.appendChild(a);
		a.click();
		document.body.removeChild(a);
		URL.revokeObjectURL(url);
		
		new Notice('Results exported to file');
	}
}