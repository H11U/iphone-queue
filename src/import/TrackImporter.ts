import type { ImportTransaction, ImportProgress, ImportResult } from "./ImportTransaction";

export interface BatchImportReport {
  results: ImportResult[];
  errors: { fileName: string; message: string }[];
}

export class TrackImporter extends EventTarget {
  constructor(private readonly transaction: ImportTransaction) {
    super();
  }

  async importFiles(files: FileList | File[], signal?: AbortSignal): Promise<BatchImportReport> {
    const fileArray = Array.from(files);
    const results: ImportResult[] = [];
    const errors: { fileName: string; message: string }[] = [];

    for (const file of fileArray) {
      try {
        const result = await this.transaction.importFile(file, signal, (progress) =>
          this.emitProgress(progress),
        );
        results.push(result);
      } catch (error) {
        errors.push({
          fileName: file.name,
          message: error instanceof Error ? error.message : "Import failed.",
        });
      } finally {
        this.dispatchEvent(new Event("change"));
      }
    }

    return { results, errors };
  }

  private emitProgress(progress: ImportProgress): void {
    this.dispatchEvent(new CustomEvent<ImportProgress>("progress", { detail: progress }));
  }
}
