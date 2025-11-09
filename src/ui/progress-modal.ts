import { App, Modal, Notice } from 'obsidian';
import { BatchOperation } from '../types';

export class ProgressModal extends Modal {
	private operation: BatchOperation;
	private progressInterval: number | null = null;
	private onComplete?: (result: any) => void;
	private onCancel?: () => void;
	
	// UI elements
	private progressEl: HTMLElement;
	private statusEl: HTMLElement;
	private currentFileEl: HTMLElement;
	private percentageEl: HTMLElement;
	private timeRemainingEl: HTMLElement;
	private successCountEl: HTMLElement;
	private errorCountEl: HTMLElement;
	private cancelButton: HTMLButtonElement;
	
	constructor(app: App, operation: BatchOperation, options?: {
		onComplete?: (result: any) => void;
		onCancel?: () => void;
	}) {
		super(app);
		this.operation = operation;
		this.onComplete = options?.onComplete;
		this.onCancel = options?.onCancel;
	}
	
	onOpen() {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass('anki-sync-progress-modal');
		
		// Create header
		const headerEl = contentEl.createEl('div', { cls: 'anki-sync-progress-header' });
		headerEl.createEl('h2', { text: 'Batch Sync Progress' });
		
		// Create status
		this.statusEl = headerEl.createEl('div', { cls: 'anki-sync-progress-status' });
		this.updateStatusDisplay();
		
		// Create progress container
		const progressContainerEl = contentEl.createEl('div', { cls: 'anki-sync-progress-container' });
		
		// Progress bar
		this.progressEl = progressContainerEl.createEl('div', { cls: 'anki-sync-progress-bar' });
		this.progressEl.createEl('div', { cls: 'anki-sync-progress-fill' });
		
		// Progress details
		const detailsEl = progressContainerEl.createEl('div', { cls: 'anki-sync-progress-details' });
		
		// Current file
		const currentFileRowEl = detailsEl.createEl('div', { cls: 'anki-sync-progress-row' });
		currentFileRowEl.createEl('span', { text: 'Current File:', cls: 'anki-sync-progress-label' });
		this.currentFileEl = currentFileRowEl.createEl('span', { cls: 'anki-sync-progress-value' });
		
		// Percentage
		const percentageRowEl = detailsEl.createEl('div', { cls: 'anki-sync-progress-row' });
		percentageRowEl.createEl('span', { text: 'Progress:', cls: 'anki-sync-progress-label' });
		this.percentageEl = percentageRowEl.createEl('span', { cls: 'anki-sync-progress-value' });
		
		// Time remaining
		const timeRowEl = detailsEl.createEl('div', { cls: 'anki-sync-progress-row' });
		timeRowEl.createEl('span', { text: 'Time Remaining:', cls: 'anki-sync-progress-label' });
		this.timeRemainingEl = timeRowEl.createEl('span', { cls: 'anki-sync-progress-value' });
		
		// Statistics
		const statsEl = contentEl.createEl('div', { cls: 'anki-sync-progress-stats' });
		
		// Success count
		const successRowEl = statsEl.createEl('div', { cls: 'anki-sync-progress-row' });
		successRowEl.createEl('span', { text: 'Successful:', cls: 'anki-sync-progress-label success' });
		this.successCountEl = successRowEl.createEl('span', { cls: 'anki-sync-progress-value success' });
		
		// Error count
		const errorRowEl = statsEl.createEl('div', { cls: 'anki-sync-progress-row' });
		errorRowEl.createEl('span', { text: 'Errors:', cls: 'anki-sync-progress-label error' });
		this.errorCountEl = errorRowEl.createEl('span', { cls: 'anki-sync-progress-value error' });
		
		// Actions
		const actionsEl = contentEl.createEl('div', { cls: 'anki-sync-progress-actions' });
		
		this.cancelButton = actionsEl.createEl('button', { 
			text: 'Cancel',
			cls: 'mod-cancel'
		});
		
		this.cancelButton.onclick = () => {
			this.handleCancel();
		};
		
		// Start progress updates
		this.startProgressUpdates();
		this.updateProgressDisplay();
	}
	
	onClose() {
		this.stopProgressUpdates();
	}
	
	private startProgressUpdates(): void {
		// Update progress every 500ms
		this.progressInterval = window.setInterval(() => {
			this.updateProgressDisplay();
			this.checkCompletion();
		}, 500);
	}
	
	private stopProgressUpdates(): void {
		if (this.progressInterval) {
			window.clearInterval(this.progressInterval);
			this.progressInterval = null;
		}
	}
	
	private updateProgressDisplay(): void {
		const progress = this.operation.progress;
		
		// Update progress bar
		const progressFillEl = this.progressEl.querySelector('.anki-sync-progress-fill') as HTMLElement;
		if (progressFillEl) {
			progressFillEl.style.width = `${progress.percentage}%`;
		}
		
		// Update current file
		this.currentFileEl.textContent = progress.currentFileName || 'Preparing...';
		
		// Update percentage
		this.percentageEl.textContent = `${progress.current}/${progress.total} (${progress.percentage}%)`;
		
		// Update time remaining
		if (progress.estimatedTimeRemaining > 0) {
			const remainingMinutes = Math.floor(progress.estimatedTimeRemaining / 60000);
			const remainingSeconds = Math.floor((progress.estimatedTimeRemaining % 60000) / 1000);
			this.timeRemainingEl.textContent = `${remainingMinutes}m ${remainingSeconds}s`;
		} else {
			this.timeRemainingEl.textContent = 'Calculating...';
		}
		
		// Update counts
		this.successCountEl.textContent = progress.successes.length.toString();
		this.errorCountEl.textContent = progress.errors.length.toString();
		
		// Update status
		this.updateStatusDisplay();
	}
	
	private updateStatusDisplay(): void {
		this.statusEl.empty();
		this.statusEl.removeClass('pending', 'running', 'completed', 'cancelled', 'failed');
		this.statusEl.addClass(this.operation.status);
		
		switch (this.operation.status) {
			case 'pending':
				this.statusEl.textContent = 'Preparing...';
				break;
			case 'running':
				this.statusEl.textContent = 'Processing notes...';
				break;
			case 'completed':
				this.statusEl.textContent = 'Completed successfully!';
				break;
			case 'cancelled':
				this.statusEl.textContent = 'Operation cancelled';
				break;
			case 'failed':
				this.statusEl.textContent = 'Operation failed';
				break;
		}
	}
	
	private checkCompletion(): void {
		if (this.operation.status === 'completed' || 
			this.operation.status === 'cancelled' || 
			this.operation.status === 'failed') {
			
			this.stopProgressUpdates();
			this.cancelButton.textContent = 'Close';
			this.cancelButton.onclick = () => {
				this.close();
			};
			
			// Show completion details
			if (this.operation.result) {
				this.showCompletionDetails();
			}
			
			// Call completion callback
			if (this.onComplete && this.operation.result) {
				this.onComplete(this.operation.result);
			}
		}
	}
	
	private showCompletionDetails(): void {
		if (!this.operation.result) return;
		
		const result = this.operation.result;
		const { contentEl } = this;
		
		// Create completion summary
		const summaryEl = contentEl.createEl('div', { cls: 'anki-sync-progress-summary' });
		
		summaryEl.createEl('h3', { text: 'Operation Summary' });
		
		const summaryStatsEl = summaryEl.createEl('div', { cls: 'anki-sync-summary-stats' });
		
		// Duration
		const durationSeconds = Math.floor(result.duration / 1000);
		summaryStatsEl.createEl('div', { 
			text: `Duration: ${durationSeconds}s`,
			cls: 'anki-sync-summary-stat'
		});
		
		// Results breakdown
		summaryStatsEl.createEl('div', { 
			text: `Total: ${result.total}`,
			cls: 'anki-sync-summary-stat'
		});
		
		summaryStatsEl.createEl('div', { 
			text: `Successful: ${result.successful}`,
			cls: 'anki-sync-summary-stat success'
		});
		
		summaryStatsEl.createEl('div', { 
			text: `Failed: ${result.failed}`,
			cls: 'anki-sync-summary-stat error'
		});
		
		summaryStatsEl.createEl('div', { 
			text: `Skipped: ${result.skipped}`,
			cls: 'anki-sync-summary-stat skipped'
		});
		
		// Show errors if any
		if (result.errors.length > 0) {
			this.showErrorsSummary(result.errors);
		}
	}
	
	private showErrorsSummary(errors: any[]): void {
		const { contentEl } = this;
		
		const errorsEl = contentEl.createEl('div', { cls: 'anki-sync-progress-errors' });
		errorsEl.createEl('h3', { text: 'Errors' });
		
		const errorsListEl = errorsEl.createEl('div', { cls: 'anki-sync-errors-list' });
		
		errors.forEach(error => {
			const errorItemEl = errorsListEl.createEl('div', { cls: 'anki-sync-error-item' });
			
			errorItemEl.createEl('div', { 
				text: error.fileName,
				cls: 'anki-sync-error-file'
			});
			
			errorItemEl.createEl('div', { 
				text: error.error,
				cls: 'anki-sync-error-message'
			});
		});
	}
	
	private handleCancel(): void {
		if (this.operation.status === 'running') {
			// Cancel the operation
			this.operation.status = 'cancelled';
			
			// Disable cancel button
			this.cancelButton.disabled = true;
			this.cancelButton.textContent = 'Cancelling...';
			
			// Call cancel callback
			if (this.onCancel) {
				this.onCancel();
			}
			
			new Notice('Cancelling batch operation...');
		} else {
			// Close the modal
			this.close();
		}
	}
	
	public updateOperation(operation: BatchOperation): void {
		this.operation = operation;
		this.updateProgressDisplay();
	}
}