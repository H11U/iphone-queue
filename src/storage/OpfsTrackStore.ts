import { IMPORT_CONFIG, STORAGE_CONFIG } from "../constants/config";
import { AppError } from "../types/errors";
import { readBlobAsArrayBuffer } from "../utils/blob";
import { now } from "../utils/time";
import { requestToPromise, STORE_NAMES, type Database, type FallbackFileRecord } from "./Database";

type DirectoryEntries = AsyncIterable<[string, FileSystemHandle]> & {
  entries(): AsyncIterableIterator<[string, FileSystemHandle]>;
};

export interface WriteBlobOptions {
  signal?: AbortSignal;
  onChunk?: (chunk: Uint8Array, processedBytes: number, totalBytes: number) => void;
}

export class OpfsTrackStore {
  private rootPromise: Promise<FileSystemDirectoryHandle | null> | null = null;

  constructor(private readonly database: Database) {}

  async isOpfsAvailable(): Promise<boolean> {
    return (await this.getRoot()) !== null;
  }

  async ensureReady(): Promise<void> {
    const root = await this.getRoot();
    if (!root) return;
    await root.getDirectoryHandle(STORAGE_CONFIG.opfsTracksDirectory, { create: true });
    await root.getDirectoryHandle(STORAGE_CONFIG.opfsTempDirectory, { create: true });
  }

  async writeTempFromBlob(
    blob: Blob,
    tempName: string,
    options: WriteBlobOptions = {},
  ): Promise<void> {
    await this.ensureReady();
    const root = await this.getRoot();
    if (!root) {
      await this.hashThroughBlob(blob, options);
      await this.putFallbackFile(tempName, blob, "temp");
      return;
    }
    const tempDirectory = await root.getDirectoryHandle(STORAGE_CONFIG.opfsTempDirectory, {
      create: true,
    });
    await this.writeBlobToDirectory(tempDirectory, tempName, blob, options);
  }

  async commitTemp(tempName: string, opfsFileName: string): Promise<void> {
    const root = await this.getRoot();
    if (!root) {
      const temp = await this.getFallbackFile(tempName);
      if (!temp) throw new AppError("OPFS_WRITE_FAILED", "Temporary fallback file missing.");
      await this.putFallbackFile(opfsFileName, temp.blob, "track");
      await this.deleteFallbackFile(tempName);
      return;
    }
    const tempDirectory = await root.getDirectoryHandle(STORAGE_CONFIG.opfsTempDirectory, {
      create: true,
    });
    const tracksDirectory = await root.getDirectoryHandle(STORAGE_CONFIG.opfsTracksDirectory, {
      create: true,
    });
    const tempHandle = await tempDirectory.getFileHandle(tempName);
    const tempFile = await tempHandle.getFile();
    await this.writeBlobToDirectory(tracksDirectory, opfsFileName, tempFile);
    await tempDirectory.removeEntry(tempName);
  }

  async getTrackFile(opfsFileName: string): Promise<File> {
    const root = await this.getRoot();
    if (!root) {
      const record = await this.getFallbackFile(opfsFileName);
      if (!record) throw new AppError("TRACK_NOT_FOUND", "Stored fallback file missing.");
      return new File([record.blob], opfsFileName, {
        type: "audio/wav",
        lastModified: record.updatedAt,
      });
    }
    const tracksDirectory = await root.getDirectoryHandle(STORAGE_CONFIG.opfsTracksDirectory, {
      create: true,
    });
    const handle = await tracksDirectory.getFileHandle(opfsFileName);
    return handle.getFile();
  }

  async getTempFile(tempName: string): Promise<File> {
    const root = await this.getRoot();
    if (!root) {
      const record = await this.getFallbackFile(tempName);
      if (!record) throw new AppError("TRACK_NOT_FOUND", "Temporary fallback file missing.");
      return new File([record.blob], tempName, {
        type: "audio/wav",
        lastModified: record.updatedAt,
      });
    }
    const tempDirectory = await root.getDirectoryHandle(STORAGE_CONFIG.opfsTempDirectory, {
      create: true,
    });
    const handle = await tempDirectory.getFileHandle(tempName);
    return handle.getFile();
  }

  async deleteTrackFile(opfsFileName: string): Promise<void> {
    const root = await this.getRoot();
    try {
      if (!root) {
        await this.deleteFallbackFile(opfsFileName);
        return;
      }
      const tracksDirectory = await root.getDirectoryHandle(STORAGE_CONFIG.opfsTracksDirectory, {
        create: true,
      });
      await tracksDirectory.removeEntry(opfsFileName);
    } catch (error) {
      throw new AppError("OPFS_DELETE_FAILED", "Failed to delete OPFS track file.", {
        cause: error,
      });
    }
  }

  async deleteTempFile(tempName: string): Promise<void> {
    const root = await this.getRoot();
    if (!root) {
      await this.deleteFallbackFile(tempName);
      return;
    }
    const tempDirectory = await root.getDirectoryHandle(STORAGE_CONFIG.opfsTempDirectory, {
      create: true,
    });
    try {
      await tempDirectory.removeEntry(tempName);
    } catch {
      // The temp file may already be gone after a failed import retry.
    }
  }

  async cleanupOldTempFiles(): Promise<number> {
    const cutoff = now() - STORAGE_CONFIG.staleTempFileMaxAgeMs;
    const root = await this.getRoot();
    let removed = 0;
    if (!root) {
      const files = await this.listFallbackFiles("temp");
      for (const file of files) {
        if (file.updatedAt < cutoff) {
          await this.deleteFallbackFile(file.name);
          removed += 1;
        }
      }
      return removed;
    }

    const tempDirectory = await root.getDirectoryHandle(STORAGE_CONFIG.opfsTempDirectory, {
      create: true,
    });
    for await (const [name, handle] of (tempDirectory as unknown as DirectoryEntries).entries()) {
      if (handle.kind !== "file") continue;
      const fileHandle = handle as FileSystemFileHandle;
      const file = await fileHandle.getFile();
      if (file.lastModified < cutoff) {
        await tempDirectory.removeEntry(name);
        removed += 1;
      }
    }
    return removed;
  }

  async countTempFiles(): Promise<number> {
    const root = await this.getRoot();
    if (!root) return (await this.listFallbackFiles("temp")).length;
    const tempDirectory = await root.getDirectoryHandle(STORAGE_CONFIG.opfsTempDirectory, {
      create: true,
    });
    let count = 0;
    for await (const [, handle] of (tempDirectory as unknown as DirectoryEntries).entries()) {
      if (handle.kind === "file") count += 1;
    }
    return count;
  }

  async deleteAllFiles(): Promise<void> {
    const root = await this.getRoot();
    if (!root) {
      await this.database.withStore(STORE_NAMES.fallbackFiles, "readwrite", async (store) => {
        await requestToPromise(store.clear());
      });
      return;
    }
    for (const directoryName of [
      STORAGE_CONFIG.opfsTracksDirectory,
      STORAGE_CONFIG.opfsTempDirectory,
    ]) {
      const directory = await root.getDirectoryHandle(directoryName, { create: true });
      for await (const [name] of (directory as unknown as DirectoryEntries).entries()) {
        await directory.removeEntry(name, { recursive: true });
      }
    }
  }

  private async getRoot(): Promise<FileSystemDirectoryHandle | null> {
    this.rootPromise ??= (async () => {
      if (!("storage" in navigator) || !("getDirectory" in navigator.storage)) {
        return null;
      }
      try {
        return await navigator.storage.getDirectory();
      } catch {
        return null;
      }
    })();
    return this.rootPromise;
  }

  private async writeBlobToDirectory(
    directory: FileSystemDirectoryHandle,
    fileName: string,
    blob: Blob,
    options: WriteBlobOptions = {},
  ): Promise<void> {
    let writable: FileSystemWritableFileStream | null = null;
    try {
      const handle = await directory.getFileHandle(fileName, { create: true });
      writable = await handle.createWritable();
      let offset = 0;
      while (offset < blob.size) {
        options.signal?.throwIfAborted();
        const end = Math.min(offset + IMPORT_CONFIG.chunkSizeBytes, blob.size);
        const chunk = new Uint8Array(await readBlobAsArrayBuffer(blob.slice(offset, end)));
        await writable.write(chunk);
        offset = end;
        options.onChunk?.(chunk, offset, blob.size);
      }
      await writable.close();
    } catch (error) {
      try {
        await writable?.abort();
      } catch {
        // Ignore abort failures; the original write error is more useful.
      }
      throw new AppError("OPFS_WRITE_FAILED", "Failed to write OPFS file.", { cause: error });
    }
  }

  private async hashThroughBlob(blob: Blob, options: WriteBlobOptions): Promise<void> {
    let offset = 0;
    while (offset < blob.size) {
      options.signal?.throwIfAborted();
      const end = Math.min(offset + IMPORT_CONFIG.chunkSizeBytes, blob.size);
      const chunk = new Uint8Array(await readBlobAsArrayBuffer(blob.slice(offset, end)));
      offset = end;
      options.onChunk?.(chunk, offset, blob.size);
    }
  }

  private async putFallbackFile(
    name: string,
    blob: Blob,
    kind: FallbackFileRecord["kind"],
  ): Promise<void> {
    await this.database.withStore(STORE_NAMES.fallbackFiles, "readwrite", async (store) => {
      await requestToPromise(
        store.put({
          name,
          blob,
          kind,
          updatedAt: now(),
        } satisfies FallbackFileRecord),
      );
    });
  }

  private async getFallbackFile(name: string): Promise<FallbackFileRecord | null> {
    return this.database.withStore(STORE_NAMES.fallbackFiles, "readonly", async (store) => {
      const record = await requestToPromise<FallbackFileRecord | undefined>(store.get(name));
      return record ?? null;
    });
  }

  private async deleteFallbackFile(name: string): Promise<void> {
    await this.database.withStore(STORE_NAMES.fallbackFiles, "readwrite", async (store) => {
      await requestToPromise(store.delete(name));
    });
  }

  private async listFallbackFiles(kind: FallbackFileRecord["kind"]): Promise<FallbackFileRecord[]> {
    const all = await this.database.withStore(STORE_NAMES.fallbackFiles, "readonly", (store) =>
      requestToPromise<FallbackFileRecord[]>(store.getAll()),
    );
    return all.filter((record) => record.kind === kind);
  }
}
