export interface AnkiNoteData {
	deckName: string;
	modelName: string;
	fields: { [key: string]: string };
	tags?: string[];
	options?: {
		allowDuplicate: boolean;
		duplicateScope: "deck" | "collection";
	};
}

interface AnkiConnectResponse {
	result: any;
	error: string | null;
}

export class AnkiConnectService {
	private port: number;
	private baseUrl: string;

	constructor(port: number) {
		this.port = port;
		this.baseUrl = `http://127.0.0.1:${port}`;
	}

	private async request(action: string, params?: any): Promise<any> {
		const requestBody = {
			action,
			version: 6,
			params
		};

		console.log(`AnkiConnect request - Action: ${action}`, {
			url: this.baseUrl,
			body: requestBody
		});

		try {
			const response = await fetch(this.baseUrl, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
				},
				body: JSON.stringify(requestBody)
			});

			console.log(`AnkiConnect response - Status: ${response.status}`);

			if (!response.ok) {
				throw new Error(`HTTP ${response.status}: ${response.statusText}`);
			}

			const responseData: AnkiConnectResponse = await response.json();
			console.log(`AnkiConnect response - Data:`, responseData);
			
if (responseData.error) {
				throw new Error(responseData.error || 'Unknown AnkiConnect error');
			}

			return responseData.result;

			if (!response.ok) {
				throw new Error(`HTTP ${response.status}: ${response.statusText}`);
			}

			const data: AnkiConnectResponse = await response.json();
			
			if (data.error) {
				throw new Error(data.error || 'Unknown AnkiConnect error');
			}

			return data.result;
		} catch (error) {
			if (error instanceof Error) {
				throw new Error(`AnkiConnect request failed: ${error.message}`);
			}
			throw new Error('AnkiConnect request failed: Unknown error');
		}
	}

	async requestPermission(): Promise<boolean> {
		try {
			const result = await this.request('requestPermission');
			return result && result.permission === 'granted';
		} catch (error) {
			return false;
		}
	}

	async getVersion(): Promise<number> {
		return await this.request('version');
	}

	async deckNames(): Promise<string[]> {
		return await this.request('deckNames');
	}

	async modelNames(): Promise<string[]> {
		return await this.request('modelNames');
	}

	async addNote(noteData: AnkiNoteData): Promise<number> {
		return await this.request('addNote', { note: noteData });
	}

	async validateDeck(deckName: string): Promise<boolean> {
		try {
			const deckNames = await this.deckNames();
			return deckNames.includes(deckName);
		} catch (error) {
			return false;
		}
	}

	async validateNoteType(noteTypeName: string): Promise<boolean> {
		try {
			const modelNames = await this.modelNames();
			return modelNames.includes(noteTypeName);
		} catch (error) {
			return false;
		}
	}

	async getAvailableDecks(): Promise<string[]> {
		try {
			return await this.deckNames();
		} catch (error) {
			return [];
		}
	}

	async getAvailableNoteTypes(): Promise<string[]> {
		try {
			return await this.modelNames();
		} catch (error) {
			return [];
		}
	}
}