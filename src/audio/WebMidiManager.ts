export interface MidiDeviceInfo {
  id: string;
  name: string;
}

type NoteHandler = (pitch: number, velocity: number) => void;
type NoteOffHandler = (pitch: number) => void;
type DevicesHandler = (devices: MidiDeviceInfo[]) => void;

/**
 * Lightweight Web MIDI API wrapper for connecting hardware MIDI controllers.
 */
export class WebMidiManager {
  private access: MIDIAccess | null = null;
  private onNoteOn: NoteHandler | null = null;
  private onNoteOff: NoteOffHandler | null = null;
  private onDevicesChanged: DevicesHandler | null = null;

  get isSupported(): boolean {
    return typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';
  }

  async connect(
    onNoteOn: NoteHandler,
    onNoteOff: NoteOffHandler,
    onDevicesChanged: DevicesHandler,
  ): Promise<boolean> {
    this.onNoteOn = onNoteOn;
    this.onNoteOff = onNoteOff;
    this.onDevicesChanged = onDevicesChanged;

    if (!this.isSupported) return false;

    try {
      this.access = await navigator.requestMIDIAccess();
      this.bindInputs();
      this.access.onstatechange = () => this.bindInputs();
      return true;
    } catch {
      return false;
    }
  }

  private bindInputs(): void {
    if (!this.access) return;
    const list: MidiDeviceInfo[] = [];

    for (const input of this.access.inputs.values()) {
      list.push({ id: input.id, name: input.name || 'MIDI Device' });
      input.onmidimessage = (event: MIDIMessageEvent) => {
        const data = event.data;
        if (!data || data.length < 3) return;
        const status = data[0] & 0xf0;
        const pitch = data[1];
        const velocity = data[2];

        if (status === 0x90 && velocity > 0) {
          this.onNoteOn?.(pitch, velocity / 127);
        } else if (status === 0x80 || (status === 0x90 && velocity === 0)) {
          this.onNoteOff?.(pitch);
        }
      };
    }

    this.onDevicesChanged?.(list);
  }
}

export const webMidiManager = new WebMidiManager();
