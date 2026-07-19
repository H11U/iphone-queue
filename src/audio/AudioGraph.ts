import { AppError } from "../types/errors";

export class AudioGraph {
  readonly audioElement: HTMLAudioElement;
  private context: AudioContext | null = null;
  private source: MediaElementAudioSourceNode | null = null;
  private gainNode: GainNode | null = null;

  constructor() {
    this.audioElement = new Audio();
    this.audioElement.preload = "metadata";
    this.audioElement.crossOrigin = "anonymous";
  }

  async ensureStarted(): Promise<void> {
    if (!this.context) {
      const AudioContextCtor = window.AudioContext ?? window.webkitAudioContext;
      if (!AudioContextCtor) {
        throw new AppError("AUDIO_CONTEXT_FAILED", "AudioContext is not available.");
      }
      this.context = new AudioContextCtor();
      this.gainNode = this.context.createGain();
      this.source = this.context.createMediaElementSource(this.audioElement);
      this.source.connect(this.gainNode).connect(this.context.destination);
    }
    if (this.context.state !== "running") {
      await this.context.resume();
    }
  }

  setLinearGain(value: number): void {
    if (!this.gainNode) return;
    const safeValue = Math.min(1, Math.max(0, value));
    this.gainNode.gain.setValueAtTime(safeValue, this.context?.currentTime ?? 0);
  }

  async close(): Promise<void> {
    this.audioElement.pause();
    this.audioElement.removeAttribute("src");
    this.audioElement.load();
    await this.context?.close();
    this.context = null;
    this.source = null;
    this.gainNode = null;
  }
}
