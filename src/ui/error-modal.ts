import { App, Modal } from 'obsidian';
import { ErrorModalOptions } from '../types';

export class ErrorModal extends Modal {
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
				button.onclick = action.callback;
			});
		} else {
			// Default close button
			const closeButton = buttonContainer.createEl('button', { text: 'Close' });
			closeButton.onclick = () => this.close();
		}
	}

	onClose() {
		const {contentEl} = this;
		contentEl.empty();
	}
}