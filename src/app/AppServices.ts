import { AnalysisQueue } from "../analysis/AnalysisQueue";
import { AnalysisWorkerClient } from "../analysis/AnalysisWorkerClient";
import { AudioPlayer } from "../audio/AudioPlayer";
import { ImportTransaction } from "../import/ImportTransaction";
import { TrackImporter } from "../import/TrackImporter";
import { QueueController } from "../queue/QueueController";
import { AnalysisCacheRepository } from "../storage/AnalysisCacheRepository";
import { Database } from "../storage/Database";
import { OpfsTrackStore } from "../storage/OpfsTrackStore";
import { QueueRepository } from "../storage/QueueRepository";
import { SettingsRepository } from "../storage/SettingsRepository";
import { StorageManager } from "../storage/StorageManager";
import { TrackRepository } from "../storage/TrackRepository";

export interface AppServices {
  database: Database;
  tracks: TrackRepository;
  cache: AnalysisCacheRepository;
  queueRepository: QueueRepository;
  settings: SettingsRepository;
  opfs: OpfsTrackStore;
  queue: QueueController;
  analyzer: AnalysisWorkerClient;
  analysisQueue: AnalysisQueue;
  importer: TrackImporter;
  player: AudioPlayer;
  storage: StorageManager;
  dispose: () => void;
}

export async function createAppServices(): Promise<AppServices> {
  const database = new Database();
  await database.open();
  const tracks = new TrackRepository(database);
  const cache = new AnalysisCacheRepository(database);
  const queueRepository = new QueueRepository(database);
  const settings = new SettingsRepository(database);
  const opfs = new OpfsTrackStore(database);
  await opfs.ensureReady();
  const queue = new QueueController(queueRepository);
  const analyzer = new AnalysisWorkerClient(tracks, opfs);
  const analysisQueue = new AnalysisQueue(tracks, cache, analyzer);
  const transaction = new ImportTransaction(opfs, tracks, cache, analysisQueue);
  const importer = new TrackImporter(transaction);
  const player = new AudioPlayer(queue, tracks, opfs, analysisQueue);
  const storage = new StorageManager(
    database,
    tracks,
    cache,
    queueRepository,
    settings,
    queue,
    opfs,
  );

  await Promise.all([
    settings.get().then((record) => settings.put(record)),
    storage.cleanupTempFiles(),
  ]);
  await storage.cleanupAnalysisCacheLRU();
  await analysisQueue.resumePending();

  return {
    database,
    tracks,
    cache,
    queueRepository,
    settings,
    opfs,
    queue,
    analyzer,
    analysisQueue,
    importer,
    player,
    storage,
    dispose: () => analyzer.terminate(),
  };
}
