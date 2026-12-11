/**
 * Native browser microphone audio recorder using getUserMedia + MediaRecorder.
 * Decodes captured audio directly into a Web Audio AudioBuffer.
 */
export class MicRecorder {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private _isRecording = false;

  get isRecording(): boolean {
    return this._isRecording;
  }

  async start(): Promise<boolean> {
    if (this._isRecording) return true;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return false;
    }

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      this.chunks = [];
      this.recorder = new MediaRecorder(this.stream);
      this.recorder.ondataavailable = (e) => {
        if (e.data.size > 0) this.chunks.push(e.data);
      };
      this.recorder.start();
      this._isRecording = true;
      return true;
    } catch {
      this.cleanup();
      return false;
    }
  }

  async stop(ctx: AudioContext): Promise<AudioBuffer | null> {
    if (!this._isRecording || !this.recorder) return null;

    const blob = await new Promise<Blob>((resolve) => {
      if (!this.recorder) {
        resolve(new Blob());
        return;
      }
      this.recorder.onstop = () => {
        resolve(new Blob(this.chunks, { type: this.recorder?.mimeType || 'audio/webm' }));
      };
      this.recorder.stop();
    });

    this.cleanup();

    if (blob.size === 0) return null;
    try {
      const arrayBuf = await blob.arrayBuffer();
      return await ctx.decodeAudioData(arrayBuf);
    } catch {
      return null;
    }
  }

  private cleanup(): void {
    this._isRecording = false;
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.recorder = null;
    this.chunks = [];
  }
}

export const micRecorder = new MicRecorder();
