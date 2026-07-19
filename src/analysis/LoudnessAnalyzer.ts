export interface LoudnessResult {
  integratedLUFS: number;
}

export interface LoudnessProgress {
  processedFrames: number;
  totalFrames: number;
  ratio: number;
}

export interface LoudnessAnalyzer {
  analyze(
    trackId: string,
    signal?: AbortSignal,
    onProgress?: (progress: LoudnessProgress) => void,
  ): Promise<LoudnessResult>;
}
