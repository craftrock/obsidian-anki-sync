# Batch Operations Implementation Plan

## Project Context

**Current State**: ✅ Fully functional single-note sync with `anki_synced` tracking
**Architecture**: Modular TypeScript structure with proper separation of concerns
**Build Status**: Clean compilation, all features working
**Next Goal**: Implement comprehensive batch operations for multiple note syncing

---

## Overview

This plan outlines the complete implementation of batch operations for the Obsidian Anki Sync plugin. The feature will allow users to sync multiple notes simultaneously, with progress tracking, error handling, and comprehensive user feedback.

---

## Current Architecture Analysis

### Existing Modular Structure
```
src/
├── types.ts              # All interfaces and type definitions
├── settings.ts           # Settings defaults and interfaces
├── utils/
│   ├── tag-analyzer.ts   # Tag analysis and sync status checking
│   └── validator.ts       # Frontmatter validation logic
└── ui/
    └── error-modal.ts    # Error modal UI component
```

### Key Components Available
- `TagAnalyzer`: `analyzeTags()`, `isNoteSynced()` - Ready for batch scanning
- `NoteValidator`: `validateNoteFrontmatter()` - Ready for batch validation
- `ErrorModal`: Comprehensive error UI - Ready for batch error reporting
- `AnkiConnectService`: Full API wrapper - Ready for batch operations
- Sync status tracking: `anki_synced` frontmatter attribute - Perfect for batch filtering

---

## Feature Requirements

### 1. Batch Commands
**A. "Sync All Eligible Notes"**
- Scan entire vault for notes with required tag
- Filter out already synced notes
- Process all valid notes in batch
- Show comprehensive progress and results

**B. "Sync Multiple Notes"**
- Quick file selector (multi-select interface)
- Process selected notes in batch
- Show progress and results

### 2. Progress Tracking System
- Real-time progress updates
- Current note being processed
- Overall completion percentage
- Time remaining estimates
- Cancel operation support

### 3. Error Handling & Reporting
- Continue processing on individual note failures
- Aggregate all errors for comprehensive reporting
- Per-note error details with actionable guidance
- Success/failure summary statistics

### 4. Performance Optimization
- Configurable concurrent processing limits
- Efficient vault scanning algorithms
- Memory management for large batches
- Progress update throttling

---

## Technical Implementation Plan

### Phase 1: Core Batch Processing Infrastructure

#### 1.1 New Type Definitions (`src/types.ts`)

```typescript
// Add to existing types.ts
export interface BatchResult {
  total: number;
  successful: number;
  failed: number;
  skipped: number;
  duration: number;
  errors: BatchError[];
  successes: BatchSuccess[];
}

export interface BatchError {
  fileName: string;
  filePath: string;
  error: string;
  details?: string;
  timestamp: number;
}

export interface BatchSuccess {
  fileName: string;
  filePath: string;
  noteId: number;
  deckName: string;
  languageCode: string;
  timestamp: number;
}

export interface BatchProgress {
  current: number;
  total: number;
  percentage: number;
  currentFileName: string;
  startTime: number;
  estimatedTimeRemaining: number;
  errors: BatchError[];
  successes: BatchSuccess[];
}

export interface BatchSettings {
  maxConcurrent: number;
  showProgress: boolean;
  skipOnErrors: boolean;
  batchSize: number;
  enableTimeEstimates: boolean;
}

export interface BatchOperation {
  id: string;
  type: 'all' | 'selected';
  status: 'pending' | 'running' | 'completed' | 'cancelled' | 'failed';
  progress: BatchProgress;
  result?: BatchResult;
  settings: BatchSettings;
}
```

#### 1.2 Batch Processing Service (`src/batch-sync.ts`)

```typescript
export class BatchSyncProcessor {
  private app: App;
  private settings: AnkiSyncSettings;
  private tagAnalyzer: TagAnalyzer;
  private noteValidator: NoteValidator;
  private ankiService: AnkiConnectService;
  private currentOperation: BatchOperation | null = null;
  
  constructor(app: App, settings: AnkiSyncSettings) {
    // Initialize dependencies
  }
  
  // Core batch methods
  async syncAllEligibleNotes(settings: BatchSettings): Promise<BatchResult>
  async syncSelectedNotes(files: any[], settings: BatchSettings): Promise<BatchResult>
  async cancelCurrentOperation(): Promise<void>
  
  // Private processing methods
  private async processBatch(files: any[], settings: BatchSettings): Promise<BatchResult>
  private async processNote(file: any): Promise<BatchSuccess | BatchError>
  private async createBatchConnection(): Promise<void>
  private async closeBatchConnection(): Promise<void>
  
  // Utility methods
  private getEligibleFiles(): any[]
  private estimateProcessingTime(fileCount: number): number
  private updateProgress(current: number, total: number, currentFile: string): void
}
```

#### 1.3 Enhanced Settings (`src/settings.ts`)

```typescript
// Extend existing AnkiSyncSettings interface
export interface AnkiSyncSettings {
  // ... existing fields
  batchSettings: BatchSettings;
}

// Add to DEFAULT_SETTINGS
export const DEFAULT_SETTINGS: AnkiSyncSettings = {
  // ... existing defaults
  batchSettings: {
    maxConcurrent: 3,
    showProgress: true,
    skipOnErrors: true,
    batchSize: 10,
    enableTimeEstimates: true
  }
};
```

### Phase 2: User Interface Components

#### 2.1 Progress Modal (`src/ui/progress-modal.ts`)

```typescript
export class ProgressModal extends Modal {
  private operation: BatchOperation;
  private processor: BatchSyncProcessor;
  private progressInterval: number;
  
  constructor(app: App, processor: BatchSyncProcessor, operation: BatchOperation) {
    super(app);
    this.processor = processor;
    this.operation = operation;
  }
  
  onOpen() {
    // Create progress UI
    this.renderProgress();
    this.startProgressUpdates();
  }
  
  onClose() {
    this.stopProgressUpdates();
  }
  
  private renderProgress(): void
  private startProgressUpdates(): void
  private stopProgressUpdates(): void
  private updateProgressDisplay(): void
  private renderCompletion(): void
  private renderErrors(): void
}
```

#### 2.2 File Selector Modal (`src/ui/file-selector-modal.ts`)

```typescript
export class FileSelectorModal extends Modal {
  private eligibleFiles: any[];
  private selectedFiles: Set<string> = new Set();
  private onConfirm: (files: any[]) => void;
  
  constructor(app: App, eligibleFiles: any[], onConfirm: (files: any[]) => void) {
    super(app);
    this.eligibleFiles = eligibleFiles;
    this.onConfirm = onConfirm;
  }
  
  onOpen() {
    this.renderFileList();
    this.renderActions();
  }
  
  private renderFileList(): void
  private renderActions(): void
  private toggleFileSelection(file: any): void
  private selectAll(): void
  private deselectAll(): void
  private confirmSelection(): void
}
```

#### 2.3 Batch Results Modal (`src/ui/batch-results-modal.ts`)

```typescript
export class BatchResultsModal extends Modal {
  private result: BatchResult;
  
  constructor(app: App, result: BatchResult) {
    super(app);
    this.result = result;
  }
  
  onOpen() {
    this.renderSummary();
    this.renderSuccesses();
    this.renderErrors();
    this.renderActions();
  }
  
  private renderSummary(): void
  private renderSuccesses(): void
  private renderErrors(): void
  private renderActions(): void
  private exportResults(): void
}
```

### Phase 3: Command Integration

#### 3.1 Update Main Plugin Class (`main.ts`)

```typescript
export default class AnkiSync extends Plugin {
  // ... existing properties
  private batchProcessor: BatchSyncProcessor;
  
  async onload() {
    // ... existing initialization
    this.batchProcessor = new BatchSyncProcessor(this.app, this.settings);
    
    // Add batch commands
    this.addBatchCommands();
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
  
  private async syncAllEligibleNotes(): Promise<void>
  private async syncSelectedNotes(): Promise<void>
  private showBatchProgress(operation: BatchOperation): void
  private showBatchResults(result: BatchResult): void
}
```

### Phase 4: Settings UI Integration

#### 4.1 Update Settings Tab (`main.ts` - AnkiSyncSettingTab)

```typescript
// Add to display() method
containerEl.createEl('h3', { text: 'Batch Operations Settings' });

new Setting(containerEl)
  .setName('Max Concurrent Operations')
  .setDesc('Maximum number of notes to process simultaneously')
  .addSlider(slider => slider
    .setLimits(1, 10, 1)
    .setValue(this.plugin.settings.batchSettings.maxConcurrent)
    .setDynamicTooltip()
    .onChange(async (value) => {
      this.plugin.settings.batchSettings.maxConcurrent = value;
      await this.plugin.saveSettings();
    }));

new Setting(containerEl)
  .setName('Skip on Errors')
  .setDesc('Continue processing other notes when one fails')
  .addToggle(toggle => toggle
    .setValue(this.plugin.settings.batchSettings.skipOnErrors)
    .onChange(async (value) => {
      this.plugin.settings.batchSettings.skipOnErrors = value;
      await this.plugin.saveSettings();
    }));

// ... additional batch settings
```

---

## Implementation Details

### 1. Vault Scanning Algorithm

```typescript
private getEligibleFiles(): any[] {
  const allFiles = this.app.vault.getMarkdownFiles();
  return allFiles.filter(file => {
    const tagAnalysis = this.tagAnalyzer.analyzeTags(file);
    return tagAnalysis && 
           tagAnalysis.vocabTagCount === 1 && 
           !this.tagAnalyzer.isNoteSynced(file);
  });
}
```

### 2. Concurrent Processing Strategy

```typescript
private async processBatch(files: any[], settings: BatchSettings): Promise<BatchResult> {
  const batches = this.createBatches(files, settings.batchSize);
  const results: BatchResult = {
    total: files.length,
    successful: 0,
    failed: 0,
    skipped: 0,
    duration: 0,
    errors: [],
    successes: []
  };
  
  for (const batch of batches) {
    const batchPromises = batch.map(file => this.processNote(file));
    const batchResults = await Promise.allSettled(batchPromises);
    
    // Process batch results
    batchResults.forEach(result => {
      if (result.status === 'fulfilled') {
        if (result.value instanceof BatchSuccess) {
          results.successful++;
          results.successes.push(result.value);
        } else {
          results.failed++;
          results.errors.push(result.value);
        }
      } else {
        results.failed++;
        results.errors.push(this.createErrorFromRejection(result.reason));
      }
    });
  }
  
  return results;
}
```

### 3. Progress Tracking Implementation

```typescript
private updateProgress(current: number, total: number, currentFile: string): void {
  const now = Date.now();
  const elapsed = now - this.currentOperation.progress.startTime;
  const avgTimePerNote = elapsed / current;
  const remainingNotes = total - current;
  const estimatedTimeRemaining = remainingNotes * avgTimePerNote;
  
  this.currentOperation.progress = {
    current,
    total,
    percentage: Math.round((current / total) * 100),
    currentFileName: currentFile,
    startTime: this.currentOperation.progress.startTime,
    estimatedTimeRemaining,
    errors: this.currentOperation.progress.errors,
    successes: this.currentOperation.progress.successes
  };
  
  // Emit progress update event
  this.emit('progress', this.currentOperation.progress);
}
```

### 4. Error Handling Strategy

```typescript
private async processNote(file: any): Promise<BatchSuccess | BatchError> {
  try {
    // Tag analysis
    const tagAnalysis = this.tagAnalyzer.analyzeTags(file);
    if (!tagAnalysis || tagAnalysis.vocabTagCount !== 1) {
      throw new Error('Note does not have exactly one vocab tag');
    }
    
    // Validation
    const mapping = this.getLanguageMapping(tagAnalysis.languageCodes[0]);
    if (!mapping) {
      throw new Error(`No mapping configured for language: ${tagAnalysis.languageCodes[0]}`);
    }
    
    const validation = this.noteValidator.validateNoteFrontmatter(file, mapping);
    if (!validation.valid) {
      throw new Error(`Validation failed: ${validation.errors.join(', ')}`);
    }
    
    // Anki card creation
    const noteId = await this.createAnkiCard(file, mapping, validation.extractedFields);
    
    // Mark as synced
    await this.markNoteAsSynced(file);
    
    return new BatchSuccess(file, noteId, mapping.deckName, tagAnalysis.languageCodes[0]);
    
  } catch (error) {
    return new BatchError(file, error.message);
  }
}
```

---

## Performance Considerations

### 1. Memory Management
- Process files in batches to avoid memory overload
- Clear processed data from memory regularly
- Use streaming for large file operations

### 2. AnkiConnect Optimization
- Reuse single connection for batch operations
- Implement connection pooling if needed
- Add retry logic for connection failures

### 3. UI Responsiveness
- Use non-blocking progress updates
- Implement proper modal cleanup
- Throttle progress update events

---

## Testing Strategy

### 1. Unit Tests
- `BatchSyncProcessor` methods
- Progress tracking calculations
- Error handling scenarios
- File filtering logic

### 2. Integration Tests
- End-to-end batch operations
- UI component interactions
- Settings integration
- Error recovery scenarios

### 3. Performance Tests
- Large batch processing (100+ notes)
- Memory usage monitoring
- UI responsiveness under load
- Concurrent operation limits

### 4. User Acceptance Tests
- Command palette integration
- Settings UI functionality
- Progress modal behavior
- Error reporting clarity

---

## File Structure After Implementation

```
src/
├── types.ts                    # All interfaces (updated)
├── settings.ts                 # Settings defaults (updated)
├── batch-sync.ts              # NEW: Batch processing service
├── utils/
│   ├── tag-analyzer.ts        # Existing (unchanged)
│   └── validator.ts           # Existing (unchanged)
└── ui/
    ├── error-modal.ts         # Existing (unchanged)
    ├── progress-modal.ts      # NEW: Progress tracking UI
    ├── file-selector-modal.ts # NEW: File selection UI
    └── batch-results-modal.ts # NEW: Results display UI
```

---

## Implementation Order

### Phase 1: Foundation (Week 1)
1. ✅ Create type definitions in `src/types.ts`
2. ✅ Implement `BatchSyncProcessor` class
3. ✅ Update settings structure
4. ✅ Add basic command integration

### Phase 2: User Interface (Week 2)
1. ✅ Create `ProgressModal` component
2. ✅ Create `FileSelectorModal` component
3. ✅ Create `BatchResultsModal` component
4. ✅ Integrate UI with batch processor

### Phase 3: Settings & Polish (Week 3)
1. ✅ Add batch settings to settings tab
2. ✅ Implement progress tracking events
3. ✅ Add comprehensive error handling
4. ✅ Performance optimization

### Phase 4: Testing & Refinement (Week 4)
1. ✅ Unit and integration testing
2. ✅ Performance testing and optimization
3. ✅ User experience refinement
4. ✅ Documentation updates

---

## Success Metrics

### Functional Requirements
- ✅ Process 100+ notes without performance issues
- ✅ Handle mixed success/failure scenarios gracefully
- ✅ Provide clear real-time progress feedback
- ✅ Maintain existing single-note functionality
- ✅ Support cancellation of long-running operations

### Performance Targets
- ✅ < 2 seconds per note (including AnkiConnect overhead)
- ✅ Progress updates every 5 notes or 2 seconds
- ✅ Memory usage < 100MB for 1000 note batches
- ✅ UI responsiveness maintained during batch operations

### User Experience Goals
- ✅ Intuitive command palette integration
- ✅ Clear progress indication with time estimates
- ✅ Comprehensive error reporting with actionable guidance
- ✅ Easy file selection for targeted batch operations
- ✅ Seamless integration with existing workflow

---

## Risk Mitigation

### Technical Risks
1. **AnkiConnect Rate Limiting**: Implement retry logic and configurable delays
2. **Memory Overload**: Process in configurable batch sizes
3. **UI Blocking**: Use async operations and proper event handling
4. **File System Issues**: Add comprehensive error handling and recovery

### User Experience Risks
1. **Long Operation Times**: Provide clear progress and cancellation options
2. **Error Overwhelm**: Aggregate errors and provide clear summaries
3. **Settings Complexity**: Use sensible defaults and clear descriptions
4. **Feature Discovery**: Integrate commands logically with existing workflow

---

## Future Enhancements (Post-Implementation)

### Advanced Features
1. **Scheduled Batch Operations**: Automatic syncing at configured intervals
2. **Conditional Syncing**: Advanced filtering criteria beyond tags
3. **Batch Updates**: Update existing cards instead of creating duplicates
4. **Conflict Resolution**: Handle sync conflicts intelligently

### Performance Optimizations
1. **Background Processing**: Run batch operations in background threads
2. **Caching**: Cache validation results for repeated operations
3. **Incremental Syncing**: Only process changed notes
4. **Parallel Processing**: Multi-threaded file processing

### User Experience Enhancements
1. **Sync History**: Track and display sync operation history
2. **Statistics Dashboard**: Show sync statistics and trends
3. **Quick Actions**: Context menu integration for batch operations
4. **Templates**: Pre-configured batch operation templates

---

## Conclusion

This comprehensive plan provides a solid foundation for implementing batch operations in the Obsidian Anki Sync plugin. The modular architecture, clear separation of concerns, and extensive error handling ensure a robust and maintainable solution.

The implementation leverages existing components while adding new functionality in a structured, testable manner. The phased approach allows for iterative development and testing, ensuring high-quality results.

With this plan, the plugin will evolve from a single-note tool to a comprehensive batch processing system while maintaining its simplicity and reliability for individual note operations.