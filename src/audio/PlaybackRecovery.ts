export class PlaybackRecovery extends EventTarget {
  private message: string | null = null;

  setFailure(message: string): void {
    this.message = message;
    this.dispatchEvent(new Event("change"));
  }

  clear(): void {
    this.message = null;
    this.dispatchEvent(new Event("change"));
  }

  getMessage(): string | null {
    return this.message;
  }
}
