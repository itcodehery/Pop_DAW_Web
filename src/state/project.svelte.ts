import { audioEngine } from '../audio/AudioEngine';
import { generateStarterDemo } from '../audio/DemoGenerator';
import { webMidiManager, type MidiDeviceInfo } from '../audio/WebMidiManager';
import {
  computeNormalizeGainDb,
  createDefaultEffect,
  createDefaultInstrument,
  extractWaveformPeaks,
  INSTRUMENT_PRESETS,
  type AudioClip,
  type BottomPanelTab,
  type EffectType,
  type InstrumentConfig,
  type InstrumentType,
  type MidiClip,
  type MidiNote,
  type ProjectSnapshot,
  type SidebarTab,
  type TimelineTool,
  type Track,
  type TrackEffect,
  type TrackType,
} from '../audio/types';

const TRACK_COLORS = [
  '#7ab3ff',
  '#7ce68f',
  '#f4c45d',
  '#f28482',
  '#b58cff',
  '#63d2d6',
];

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

function createInitialTracks(): Track[] {
  return [
    {
      id: uid('trk'),
      name: 'Audio 1',
      type: 'audio',
      color: TRACK_COLORS[0],
      mute: false,
      solo: false,
      armed: false,
      volumeDb: 0,
      pan: 0,
      level: 0,
      clips: [],
      midiClips: [],
      effects: [],
    },
    {
      id: uid('trk'),
      name: 'Poly Synth',
      type: 'instrument',
      color: TRACK_COLORS[1],
      mute: false,
      solo: false,
      armed: false,
      volumeDb: 0,
      pan: 0,
      level: 0,
      clips: [],
      midiClips: [],
      effects: [],
      instrument: createDefaultInstrument('polySynth'),
    },
    {
      id: uid('trk'),
      name: 'Drum Machine',
      type: 'drums',
      color: TRACK_COLORS[3],
      mute: false,
      solo: false,
      armed: false,
      volumeDb: 0,
      pan: 0,
      level: 0,
      clips: [],
      midiClips: [],
      effects: [],
      instrument: createDefaultInstrument('drumMachine'),
    },
  ];
}

class ProjectStore {
  // Project metadata
  name = $state('Untitled Song');
  bpm = $state(120);
  timeSigNumerator = $state(4);
  timeSigDenominator = $state(4);

  // Transport state
  isPlaying = $state(false);
  isRecording = $state(false);
  isLooping = $state(true);
  loopStart = $state(0);
  loopEnd = $state(8);
  positionSeconds = $state(0);
  metronomeEnabled = $state(false);
  masterVolumeDb = $state(0);
  masterMute = $state(false);
  masterLevel = $state(0);

  // Tracks & selection
  tracks = $state<Track[]>(createInitialTracks());
  selectedTrackId = $state<string | null>(null);
  selectedClipId = $state<string | null>(null);
  selectedMidiClipId = $state<string | null>(null);
  selectedMidiNoteId = $state<string | null>(null);

  // Live MIDI & QWERTY Musical Typing
  computerMidiEnabled = $state(true);
  qwertyOctave = $state(4);
  activeLiveNotes = $state<number[]>([]);
  midiDevices = $state<MidiDeviceInfo[]>([]);
  webMidiConnected = $state(false);

  // Timeline view state
  pixelsPerSecond = $state(96);
  snapEnabled = $state(true);
  snapDivision = $state<number>(1); // in beats: 4=bar, 1=beat, 0.5=1/8, 0.25=1/16
  activeTool = $state<TimelineTool>('select');
  scrollTop = $state(0);

  // UI panels
  sidebarOpen = $state(true);
  sidebarTab = $state<SidebarTab>('inspector');
  bottomPanelOpen = $state(false);
  bottomPanelTab = $state<BottomPanelTab>('mixer');

  // Toast notifications
  toastMessage = $state('');
  private toastTimer: number | null = null;

  // Undo / Redo stacks
  private undoStack = $state<ProjectSnapshot[]>([]);
  private redoStack = $state<ProjectSnapshot[]>([]);
  private readonly maxHistory = 60;

  // Clipboard for Copy/Cut/Paste
  private clipboardClip = $state<AudioClip | null>(null);

  isLoadingDemo = $state(false);

  constructor() {
    this.selectedTrackId = this.tracks[0]?.id ?? null;

    audioEngine.setBpm(this.bpm);
    audioEngine.setTimeSignature(this.timeSigNumerator);
    audioEngine.setLoop(this.isLooping, this.loopStart, this.loopEnd);
    audioEngine.setMetronomeEnabled(this.metronomeEnabled);
    audioEngine.setMasterVolumeDb(this.masterVolumeDb);
    audioEngine.setMasterMute(this.masterMute);

    audioEngine.bindState(
      () => this.tracks,
      (frame) => {
        if (this.isPlaying) {
          this.positionSeconds = frame.positionSeconds;
        }
        this.masterLevel = frame.masterLevel;
        for (const track of this.tracks) {
          const lvl = frame.trackLevels[track.id] ?? 0;
          if (Math.abs(track.level - lvl) > 0.002 || (lvl === 0 && track.level !== 0)) {
            track.level = lvl;
          }
        }
      },
    );
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  get selectedTrack(): Track | null {
    return this.tracks.find((t) => t.id === this.selectedTrackId) ?? null;
  }

  get selectedClip(): AudioClip | null {
    if (!this.selectedClipId) return null;
    for (const track of this.tracks) {
      const clip = track.clips.find((c) => c.id === this.selectedClipId);
      if (clip) return clip;
    }
    return null;
  }

  get selectedMidiClip(): MidiClip | null {
    if (!this.selectedMidiClipId) return null;
    for (const track of this.tracks) {
      const clip = track.midiClips.find((c) => c.id === this.selectedMidiClipId);
      if (clip) return clip;
    }
    return null;
  }

  get beatDurationSeconds(): number {
    return 60 / this.bpm;
  }

  get barDurationSeconds(): number {
    return this.beatDurationSeconds * this.timeSigNumerator;
  }

  // --- History ---
  private captureSnapshot(): ProjectSnapshot {
    return {
      name: this.name,
      bpm: this.bpm,
      timeSigNumerator: this.timeSigNumerator,
      timeSigDenominator: this.timeSigDenominator,
      tracks: this.tracks.map((t) => ({
        ...t,
        level: 0,
        clips: t.clips.map((c) => ({ ...c, peaks: [...c.peaks] })),
        midiClips: t.midiClips.map((mc) => ({
          ...mc,
          notes: mc.notes.map((n) => ({ ...n })),
        })),
        effects: t.effects.map((fx) => ({ ...fx, params: { ...fx.params } })),
        instrument: t.instrument ? { ...t.instrument } : undefined,
      })),
    };
  }

  pushHistory(): void {
    this.undoStack = [...this.undoStack.slice(-(this.maxHistory - 1)), this.captureSnapshot()];
    this.redoStack = [];
  }

  undo(): void {
    if (this.undoStack.length === 0) return;
    const prev = this.undoStack[this.undoStack.length - 1];
    this.undoStack = this.undoStack.slice(0, -1);
    this.redoStack = [...this.redoStack, this.captureSnapshot()];
    this.restoreSnapshot(prev);
    this.showToast('Undo');
  }

  redo(): void {
    if (this.redoStack.length === 0) return;
    const next = this.redoStack[this.redoStack.length - 1];
    this.redoStack = this.redoStack.slice(0, -1);
    this.undoStack = [...this.undoStack, this.captureSnapshot()];
    this.restoreSnapshot(next);
    this.showToast('Redo');
  }

  private restoreSnapshot(snap: ProjectSnapshot): void {
    this.name = snap.name;
    this.bpm = snap.bpm;
    this.timeSigNumerator = snap.timeSigNumerator;
    this.timeSigDenominator = snap.timeSigDenominator;
    this.tracks = snap.tracks;
    audioEngine.setBpm(this.bpm);
    audioEngine.setTimeSignature(this.timeSigNumerator);
    audioEngine.syncTracks(this.tracks);
  }

  // --- Toast ---
  showToast(message: string): void {
    this.toastMessage = message;
    if (this.toastTimer !== null) clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastMessage = '';
      this.toastTimer = null;
    }, 2600);
  }

  // --- Transport ---
  async togglePlay(): Promise<void> {
    if (this.isPlaying) {
      audioEngine.pause();
      this.isPlaying = false;
      this.positionSeconds = audioEngine.getCurrentPositionSeconds();
    } else {
      await audioEngine.play();
      this.isPlaying = true;
    }
  }

  stop(): void {
    audioEngine.stop();
    this.isPlaying = false;
    this.isRecording = false;
    this.positionSeconds = audioEngine.getCurrentPositionSeconds();
  }

  rewind(): void {
    const target = this.isLooping ? this.loopStart : 0;
    this.seek(target);
  }

  skipForward(): void {
    this.seek(this.positionSeconds + this.barDurationSeconds);
  }

  seek(seconds: number): void {
    const clamped = Math.max(0, seconds);
    this.positionSeconds = clamped;
    audioEngine.seek(clamped);
  }

  toggleLoop(): void {
    this.isLooping = !this.isLooping;
    audioEngine.setLoop(this.isLooping, this.loopStart, this.loopEnd);
  }

  setLoopRange(start: number, end: number): void {
    this.loopStart = Math.max(0, start);
    this.loopEnd = Math.max(this.loopStart + 0.5, end);
    audioEngine.setLoop(this.isLooping, this.loopStart, this.loopEnd);
  }

  toggleMetronome(): void {
    this.metronomeEnabled = !this.metronomeEnabled;
    audioEngine.setMetronomeEnabled(this.metronomeEnabled);
    this.showToast(this.metronomeEnabled ? 'Metronome On' : 'Metronome Off');
  }

  toggleRecord(): void {
    this.isRecording = !this.isRecording;
    if (this.isRecording) {
      this.showToast('Recording engine arrives in Phase 5 — track arming ready');
    }
  }

  setBpm(newBpm: number): void {
    const clamped = Math.max(30, Math.min(300, Math.round(newBpm)));
    this.bpm = clamped;
    audioEngine.setBpm(clamped);
  }

  setTimeSigNumerator(num: number): void {
    this.timeSigNumerator = Math.max(2, Math.min(12, num));
    audioEngine.setTimeSignature(this.timeSigNumerator);
  }

  setMasterVolumeDb(db: number): void {
    this.masterVolumeDb = Math.max(-60, Math.min(6, db));
    audioEngine.setMasterVolumeDb(this.masterVolumeDb);
  }

  toggleMasterMute(): void {
    this.masterMute = !this.masterMute;
    audioEngine.setMasterMute(this.masterMute);
  }

  // --- Tracks ---
  addTrack(
    type: TrackType = 'audio',
    customName?: string,
    instrumentType?: InstrumentType,
  ): Track {
    this.pushHistory();
    const index = this.tracks.length + 1;
    const defaultLabel =
      type === 'drums'
        ? `Drums ${index}`
        : type === 'instrument'
          ? `Synth ${index}`
          : `Audio ${index}`;
    const resolvedInst: InstrumentType | undefined =
      type === 'drums'
        ? 'drumMachine'
        : type === 'instrument'
          ? (instrumentType ?? 'polySynth')
          : undefined;
    const track: Track = {
      id: uid('trk'),
      name: customName ?? defaultLabel,
      type,
      color: TRACK_COLORS[(index - 1) % TRACK_COLORS.length],
      mute: false,
      solo: false,
      armed: false,
      volumeDb: 0,
      pan: 0,
      level: 0,
      clips: [],
      midiClips: [],
      effects: [],
      instrument: resolvedInst ? createDefaultInstrument(resolvedInst) : undefined,
    };
    this.tracks = [...this.tracks, track];
    this.selectedTrackId = track.id;
    audioEngine.syncTracks(this.tracks);
    this.showToast(`Added ${track.name}`);
    return track;
  }

  removeTrack(trackId: string): void {
    if (this.tracks.length <= 1) {
      this.showToast('Project must keep at least one track');
      return;
    }
    this.pushHistory();
    this.tracks = this.tracks.filter((t) => t.id !== trackId);
    if (this.selectedTrackId === trackId) {
      this.selectedTrackId = this.tracks[0]?.id ?? null;
      this.selectedClipId = null;
    }
    audioEngine.syncTracks(this.tracks);
  }

  renameTrack(trackId: string, name: string): void {
    const track = this.tracks.find((t) => t.id === trackId);
    if (!track || !name.trim()) return;
    track.name = name.trim();
  }

  toggleTrackMute(trackId: string): void {
    const track = this.tracks.find((t) => t.id === trackId);
    if (!track) return;
    track.mute = !track.mute;
    audioEngine.syncTracks(this.tracks);
  }

  toggleTrackSolo(trackId: string): void {
    const track = this.tracks.find((t) => t.id === trackId);
    if (!track) return;
    track.solo = !track.solo;
    audioEngine.syncTracks(this.tracks);
  }

  toggleTrackArm(trackId: string): void {
    const track = this.tracks.find((t) => t.id === trackId);
    if (!track) return;
    track.armed = !track.armed;
  }

  setTrackVolumeDb(trackId: string, db: number): void {
    const track = this.tracks.find((t) => t.id === trackId);
    if (!track) return;
    track.volumeDb = Math.max(-60, Math.min(6, db));
    audioEngine.syncTracks(this.tracks);
  }

  setTrackPan(trackId: string, pan: number): void {
    const track = this.tracks.find((t) => t.id === trackId);
    if (!track) return;
    track.pan = Math.max(-1, Math.min(1, pan));
    audioEngine.syncTracks(this.tracks);
  }

  selectTrack(trackId: string): void {
    this.selectedTrackId = trackId;
  }

  selectClip(trackId: string, clipId: string | null): void {
    this.selectedTrackId = trackId;
    this.selectedClipId = clipId;
    if (clipId) {
      this.selectedMidiClipId = null;
      if (this.sidebarOpen) this.sidebarTab = 'inspector';
    }
  }

  selectMidiClip(trackId: string, midiClipId: string | null, openEditor = false): void {
    this.selectedTrackId = trackId;
    this.selectedMidiClipId = midiClipId;
    this.selectedMidiNoteId = null;
    if (midiClipId) {
      this.selectedClipId = null;
      if (openEditor) {
        this.bottomPanelTab = 'pianoRoll';
        this.bottomPanelOpen = true;
      }
    }
  }

  // --- Built-in Instruments & Live MIDI ---
  ensureTrackInstrument(track: Track): InstrumentConfig {
    if (!track.instrument) {
      track.instrument = createDefaultInstrument(
        track.type === 'drums' ? 'drumMachine' : 'polySynth',
      );
    }
    return track.instrument;
  }

  setTrackInstrumentType(trackId: string, type: InstrumentType): void {
    const track = this.tracks.find((t) => t.id === trackId);
    if (!track) return;
    this.pushHistory();
    track.instrument = createDefaultInstrument(type);
    if (type === 'drumMachine') track.type = 'drums';
    else if (track.type === 'audio' || track.type === 'drums') track.type = 'instrument';
    this.showToast(`Instrument: ${track.instrument.preset}`);
  }

  setTrackInstrumentPreset(trackId: string, presetName: string): void {
    const track = this.tracks.find((t) => t.id === trackId);
    if (!track) return;
    const inst = this.ensureTrackInstrument(track);
    const presetData = INSTRUMENT_PRESETS[inst.type]?.[presetName];
    if (!presetData) return;
    Object.assign(inst, { ...presetData, preset: presetName });
    this.showToast(`Preset: ${presetName}`);
  }

  updateTrackInstrument(trackId: string, patch: Partial<InstrumentConfig>): void {
    const track = this.tracks.find((t) => t.id === trackId);
    if (!track) return;
    const inst = this.ensureTrackInstrument(track);
    Object.assign(inst, patch);
  }

  async playLiveNoteOn(pitch: number, velocity = 0.85, trackId?: string): Promise<void> {
    const targetTrack =
      (trackId && this.tracks.find((t) => t.id === trackId)) ||
      this.selectedTrack ||
      this.tracks.find((t) => t.type !== 'audio');
    if (!targetTrack) return;
    const inst = this.ensureTrackInstrument(targetTrack);
    if (!this.activeLiveNotes.includes(pitch)) {
      this.activeLiveNotes = [...this.activeLiveNotes, pitch];
    }
    await audioEngine.triggerLiveNoteOn(targetTrack.id, inst, pitch, velocity);
  }

  playLiveNoteOff(pitch: number, trackId?: string): void {
    const targetTrack =
      (trackId && this.tracks.find((t) => t.id === trackId)) ||
      this.selectedTrack ||
      this.tracks.find((t) => t.type !== 'audio');
    this.activeLiveNotes = this.activeLiveNotes.filter((p) => p !== pitch);
    if (!targetTrack) return;
    audioEngine.triggerLiveNoteOff(targetTrack.id, pitch);
  }

  async connectWebMidi(): Promise<void> {
    if (!webMidiManager.isSupported) {
      this.showToast('Web MIDI is not supported in this browser');
      return;
    }
    const ok = await webMidiManager.connect(
      (pitch, vel) => {
        void this.playLiveNoteOn(pitch, vel);
      },
      (pitch) => {
        this.playLiveNoteOff(pitch);
      },
      (devices) => {
        this.midiDevices = devices;
      },
    );
    this.webMidiConnected = ok;
    this.showToast(
      ok
        ? `Web MIDI connected (${this.midiDevices.length} device${this.midiDevices.length === 1 ? '' : 's'})`
        : 'Web MIDI permission denied',
    );
  }

  // --- MIDI Clips & Notes (Ableton Workflow) ---
  findMidiClip(midiClipId: string): { track: Track; clip: MidiClip } | null {
    for (const track of this.tracks) {
      const clip = track.midiClips.find((c) => c.id === midiClipId);
      if (clip) return { track, clip };
    }
    return null;
  }

  /** Ableton Ctrl+Shift+M: Insert empty MIDI clip on selected/target track and open Piano Roll. */
  createMidiClip(trackId?: string, startTime?: number, bars = 2): MidiClip | null {
    let track =
      (trackId && this.tracks.find((t) => t.id === trackId)) || this.selectedTrack;
    if (!track || track.type === 'audio') {
      track = this.addTrack('instrument', 'MIDI Synth');
    }
    this.ensureTrackInstrument(track);
    this.pushHistory();

    const start =
      startTime !== undefined
        ? Math.max(0, this.snapTime(startTime))
        : Math.max(0, this.snapTime(this.positionSeconds));
    const clip: MidiClip = {
      id: uid('mclp'),
      trackId: track.id,
      name: `${track.name} Clip ${track.midiClips.length + 1}`,
      startTime: start,
      duration: bars * this.barDurationSeconds,
      disabled: false,
      notes: [],
    };
    track.midiClips = [...track.midiClips, clip];
    this.selectMidiClip(track.id, clip.id, true);
    this.showToast(`Created MIDI clip on ${track.name}`);
    return clip;
  }

  moveMidiClip(clipId: string, targetTrackId: string, newStartTime: number): void {
    const found = this.findMidiClip(clipId);
    if (!found) return;
    const { track: sourceTrack, clip } = found;
    clip.startTime = Math.max(0, newStartTime);

    if (sourceTrack.id !== targetTrackId) {
      const targetTrack = this.tracks.find((t) => t.id === targetTrackId);
      // Enforce strict separation: MIDI clips cannot be moved onto audio tracks
      if (!targetTrack || targetTrack.type === 'audio') return;
      sourceTrack.clips = sourceTrack.clips;
      sourceTrack.midiClips = sourceTrack.midiClips.filter((c) => c.id !== clipId);
      clip.trackId = targetTrack.id;
      targetTrack.midiClips = [...targetTrack.midiClips, clip];
      this.selectedTrackId = targetTrack.id;
    }
  }

  trimMidiClipRight(clipId: string, newDuration: number): void {
    const found = this.findMidiClip(clipId);
    if (!found) return;
    found.clip.duration = Math.max(this.beatDurationSeconds * 0.25, newDuration);
  }

  duplicateMidiClip(
    clipId: string,
    customStartTime?: number,
    targetTrackId?: string,
  ): MidiClip | null {
    const found = this.findMidiClip(clipId);
    if (!found) return null;
    const { track: sourceTrack, clip } = found;
    const destTrack =
      (targetTrackId && this.tracks.find((t) => t.id === targetTrackId)) || sourceTrack;

    this.pushHistory();
    const copy: MidiClip = {
      ...clip,
      id: uid('mclp'),
      trackId: destTrack.id,
      startTime: customStartTime ?? clip.startTime + clip.duration,
      notes: clip.notes.map((n) => ({ ...n, id: uid('note') })),
    };
    destTrack.midiClips = [...destTrack.midiClips, copy];
    this.selectMidiClip(destTrack.id, copy.id, false);
    this.showToast('Duplicated MIDI clip');
    return copy;
  }

  deleteMidiClip(clipId: string): void {
    const found = this.findMidiClip(clipId);
    if (!found) return;
    this.pushHistory();
    found.track.midiClips = found.track.midiClips.filter((c) => c.id !== clipId);
    if (this.selectedMidiClipId === clipId) {
      this.selectedMidiClipId = null;
    }
    this.showToast('MIDI clip deleted');
  }

  addMidiNote(
    clipId: string,
    pitch: number,
    startBeat: number,
    durationBeats = 0.5,
    velocity = 0.82,
  ): MidiNote | null {
    const found = this.findMidiClip(clipId);
    if (!found) return null;
    this.pushHistory();
    const note: MidiNote = {
      id: uid('note'),
      pitch: Math.max(0, Math.min(127, Math.round(pitch))),
      startBeat: Math.max(0, startBeat),
      durationBeats: Math.max(0.125, durationBeats),
      velocity: Math.max(0.05, Math.min(1, velocity)),
    };
    found.clip.notes = [...found.clip.notes, note];
    return note;
  }

  updateMidiNote(clipId: string, noteId: string, patch: Partial<MidiNote>): void {
    const found = this.findMidiClip(clipId);
    if (!found) return;
    const note = found.clip.notes.find((n) => n.id === noteId);
    if (!note) return;
    Object.assign(note, patch);
  }

  deleteMidiNote(clipId: string, noteId: string): void {
    const found = this.findMidiClip(clipId);
    if (!found) return;
    this.pushHistory();
    found.clip.notes = found.clip.notes.filter((n) => n.id !== noteId);
    if (this.selectedMidiNoteId === noteId) {
      this.selectedMidiNoteId = null;
    }
  }

  deleteSelectedMidiNote(): boolean {
    if (!this.selectedMidiClipId || !this.selectedMidiNoteId) return false;
    this.deleteMidiNote(this.selectedMidiClipId, this.selectedMidiNoteId);
    return true;
  }

  /** Ableton Ctrl+U: Quantize all notes in selected MIDI clip to current grid. */
  quantizeMidiClip(clipId?: string): void {
    const id = clipId ?? this.selectedMidiClipId;
    if (!id) return;
    const found = this.findMidiClip(id);
    if (!found || found.clip.notes.length === 0) return;
    this.pushHistory();
    const grid = Math.min(1, this.snapDivision);
    for (const note of found.clip.notes) {
      note.startBeat = Math.max(0, Math.round(note.startBeat / grid) * grid);
    }
    this.showToast(`Quantized to ${this.gridLabel}`);
  }

  /** Toggle a 16th-note drum step in the Beat Maker sequencer. */
  toggleDrumStep(clipId: string, pitch: number, stepIndex: number): void {
    const found = this.findMidiClip(clipId);
    if (!found) return;
    const startBeat = stepIndex * 0.25;
    const existing = found.clip.notes.find(
      (n) => n.pitch === pitch && Math.abs(n.startBeat - startBeat) < 0.05,
    );
    if (existing) {
      this.deleteMidiNote(clipId, existing.id);
    } else {
      this.addMidiNote(clipId, pitch, startBeat, 0.25, 0.88);
      void this.playLiveNoteOn(pitch, 0.88, found.track.id);
    }
  }

  // --- Track FX ---
  addTrackEffect(trackId: string, type: EffectType): TrackEffect | null {
    const track = this.tracks.find((t) => t.id === trackId);
    if (!track) return null;
    this.pushHistory();
    const fx = createDefaultEffect(type, uid('fx'));
    track.effects = [...track.effects, fx];
    audioEngine.syncTracks(this.tracks);
    this.showToast(`Added ${fx.name} to ${track.name}`);
    return fx;
  }

  removeTrackEffect(trackId: string, effectId: string): void {
    const track = this.tracks.find((t) => t.id === trackId);
    if (!track) return;
    this.pushHistory();
    track.effects = track.effects.filter((fx) => fx.id !== effectId);
    audioEngine.syncTracks(this.tracks);
  }

  toggleTrackEffect(trackId: string, effectId: string): void {
    const track = this.tracks.find((t) => t.id === trackId);
    const fx = track?.effects.find((e) => e.id === effectId);
    if (!fx) return;
    fx.enabled = !fx.enabled;
    audioEngine.syncTracks(this.tracks);
  }

  updateTrackEffectParam(
    trackId: string,
    effectId: string,
    key: string,
    value: number | string,
  ): void {
    const track = this.tracks.find((t) => t.id === trackId);
    const fx = track?.effects.find((e) => e.id === effectId);
    if (!fx) return;
    fx.params[key] = value;
    audioEngine.syncTracks(this.tracks);
  }

  moveTrackEffect(trackId: string, effectId: string, dir: -1 | 1): void {
    const track = this.tracks.find((t) => t.id === trackId);
    if (!track) return;
    const idx = track.effects.findIndex((e) => e.id === effectId);
    const nextIdx = idx + dir;
    if (idx === -1 || nextIdx < 0 || nextIdx >= track.effects.length) return;
    this.pushHistory();
    const copy = [...track.effects];
    const [moved] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, moved);
    track.effects = copy;
    audioEngine.syncTracks(this.tracks);
  }

  openTrackFx(trackId: string): void {
    this.selectedTrackId = trackId;
    this.sidebarTab = 'fx';
    this.sidebarOpen = true;
  }

  // --- Clips ---
  async importAudioFile(
    file: File,
    targetTrackId?: string,
    startTime = 0,
  ): Promise<void> {
    try {
      const { bufferId, buffer } = await audioEngine.decodeAudioFile(file);
      let track =
        (targetTrackId && this.tracks.find((t) => t.id === targetTrackId)) ||
        this.selectedTrack ||
        this.tracks.find((t) => t.type === 'audio');

      // Enforce strict separation: audio files only go on Audio tracks
      if (!track || track.type !== 'audio') {
        track = this.addTrack('audio', file.name.replace(/\.[^/.]+$/, ''));
      }

      this.pushHistory();
      const clip: AudioClip = {
        id: uid('clp'),
        trackId: track.id,
        name: file.name.replace(/\.[^/.]+$/, ''),
        bufferId,
        startTime: Math.max(0, this.snapTime(startTime)),
        offset: 0,
        duration: buffer.duration,
        sourceDuration: buffer.duration,
        gainDb: 0,
        pitchSemitones: 0,
        detuneCents: 0,
        speed: 1,
        fadeIn: 0,
        fadeOut: 0,
        reversed: false,
        disabled: false,
        peaks: extractWaveformPeaks(buffer, 160),
      };

      track.clips = [...track.clips, clip];
      this.selectedTrackId = track.id;
      this.selectedClipId = clip.id;
      this.sidebarTab = 'inspector';
      this.showToast(`Imported "${clip.name}"`);
    } catch (err) {
      console.error('Failed to decode audio file:', err);
      this.showToast(`Could not decode "${file.name}"`);
    }
  }

  findClip(clipId: string): { track: Track; clip: AudioClip } | null {
    for (const track of this.tracks) {
      const clip = track.clips.find((c) => c.id === clipId);
      if (clip) return { track, clip };
    }
    return null;
  }

  updateSelectedClip(patch: Partial<AudioClip>): void {
    const clip = this.selectedClip;
    if (!clip) return;
    Object.assign(clip, patch);
    if (patch.speed !== undefined) {
      const speed = Math.max(0.25, Math.min(4.0, patch.speed));
      clip.speed = speed;
      clip.duration = Math.max(0.08, (clip.sourceDuration - clip.offset) / speed);
      clip.fadeIn = Math.min(clip.fadeIn, clip.duration * 0.5);
      clip.fadeOut = Math.min(clip.fadeOut, clip.duration * 0.5);
    }
  }

  moveClip(clipId: string, targetTrackId: string, newStartTime: number): void {
    const found = this.findClip(clipId);
    if (!found) return;
    const { track: sourceTrack, clip } = found;
    clip.startTime = Math.max(0, newStartTime);

    if (sourceTrack.id !== targetTrackId) {
      const targetTrack = this.tracks.find((t) => t.id === targetTrackId);
      // Enforce strict separation: audio clips cannot be moved onto MIDI/Instrument tracks
      if (!targetTrack || targetTrack.type !== 'audio') return;
      sourceTrack.clips = sourceTrack.clips.filter((c) => c.id !== clipId);
      clip.trackId = targetTrack.id;
      targetTrack.clips = [...targetTrack.clips, clip];
      this.selectedTrackId = targetTrack.id;
    }
  }

  trimClipLeft(clipId: string, newStartTime: number): void {
    const found = this.findClip(clipId);
    if (!found) return;
    const { clip } = found;
    const speed = clip.speed || 1;
    const clipEnd = clip.startTime + clip.duration;
    const minStart = Math.max(0, clip.startTime - clip.offset / speed);
    const maxStart = clipEnd - 0.08;
    const clampedStart = Math.max(minStart, Math.min(maxStart, newStartTime));
    const delta = clampedStart - clip.startTime;

    clip.startTime = clampedStart;
    clip.offset = Math.max(0, clip.offset + delta * speed);
    clip.duration = Math.max(0.08, clipEnd - clampedStart);
    clip.fadeIn = Math.min(clip.fadeIn, clip.duration * 0.5);
    clip.fadeOut = Math.min(clip.fadeOut, clip.duration * 0.5);
  }

  trimClipRight(clipId: string, newDuration: number): void {
    const found = this.findClip(clipId);
    if (!found) return;
    const { clip } = found;
    const speed = clip.speed || 1;
    const maxDuration = Math.max(0.08, (clip.sourceDuration - clip.offset) / speed);
    clip.duration = Math.max(0.08, Math.min(maxDuration, newDuration));
    clip.fadeIn = Math.min(clip.fadeIn, clip.duration * 0.5);
    clip.fadeOut = Math.min(clip.fadeOut, clip.duration * 0.5);
  }

  setClipFadeIn(clipId: string, fadeInSec: number): void {
    const found = this.findClip(clipId);
    if (!found) return;
    const { clip } = found;
    clip.fadeIn = Math.max(0, Math.min(clip.duration - clip.fadeOut, fadeInSec));
  }

  setClipFadeOut(clipId: string, fadeOutSec: number): void {
    const found = this.findClip(clipId);
    if (!found) return;
    const { clip } = found;
    clip.fadeOut = Math.max(0, Math.min(clip.duration - clip.fadeIn, fadeOutSec));
  }

  /** Split a clip at an exact timeline position (Ableton Ctrl+E). */
  splitClipAt(clipId: string, splitTimeSec: number): boolean {
    const found = this.findClip(clipId);
    if (!found) return false;
    const { track, clip } = found;

    const minCut = clip.startTime + 0.05;
    const maxCut = clip.startTime + clip.duration - 0.05;
    if (splitTimeSec <= minCut || splitTimeSec >= maxCut) {
      return false;
    }

    this.pushHistory();
    const speed = clip.speed || 1;
    const leftDur = splitTimeSec - clip.startTime;
    const rightDur = clip.duration - leftDur;

    const rightClip: AudioClip = {
      ...clip,
      id: uid('clp'),
      startTime: splitTimeSec,
      offset: clip.offset + leftDur * speed,
      duration: rightDur,
      fadeIn: 0,
      fadeOut: Math.min(clip.fadeOut, rightDur * 0.5),
      peaks: [...clip.peaks],
    };

    clip.duration = leftDur;
    clip.fadeOut = 0;
    clip.fadeIn = Math.min(clip.fadeIn, leftDur * 0.5);

    track.clips = [...track.clips, rightClip];
    this.selectedClipId = rightClip.id;
    this.showToast('Split clip');
    return true;
  }

  /** Split the selected clip at the current playhead (Ableton Ctrl+E). */
  splitSelectedClipAtPlayhead(): void {
    if (!this.selectedClipId) {
      this.showToast('Select a clip to split');
      return;
    }
    const ok = this.splitClipAt(this.selectedClipId, this.positionSeconds);
    if (!ok) {
      this.showToast('Move playhead inside the selected clip to split');
    }
  }

  /** Duplicate clip immediately after itself or at a custom position (Ableton Ctrl+D). */
  duplicateClip(
    clipId: string,
    customStartTime?: number,
    targetTrackId?: string,
  ): AudioClip | null {
    const found = this.findClip(clipId);
    if (!found) return null;
    const { track: sourceTrack, clip } = found;
    const destTrack =
      (targetTrackId && this.tracks.find((t) => t.id === targetTrackId)) || sourceTrack;

    this.pushHistory();
    const copy: AudioClip = {
      ...clip,
      id: uid('clp'),
      trackId: destTrack.id,
      startTime: customStartTime ?? clip.startTime + clip.duration,
      peaks: [...clip.peaks],
    };

    destTrack.clips = [...destTrack.clips, copy];
    this.selectedTrackId = destTrack.id;
    this.selectedClipId = copy.id;
    this.showToast('Duplicated clip');
    return copy;
  }

  duplicateSelectedClip(): void {
    if (this.selectedClipId) {
      this.duplicateClip(this.selectedClipId);
    } else if (this.selectedMidiClipId) {
      this.duplicateMidiClip(this.selectedMidiClipId);
    }
  }

  copySelectedClip(): void {
    const clip = this.selectedClip;
    if (!clip) return;
    this.clipboardClip = { ...clip, peaks: [...clip.peaks] };
    this.showToast(`Copied "${clip.name}"`);
  }

  cutSelectedClip(): void {
    if (!this.selectedClip) return;
    this.copySelectedClip();
    this.deleteSelectedClip();
  }

  pasteClipAtPlayhead(): void {
    if (!this.clipboardClip) {
      this.showToast('Clipboard is empty');
      return;
    }
    const targetTrack = this.selectedTrack ?? this.tracks[0];
    if (!targetTrack) return;

    this.pushHistory();
    const pasted: AudioClip = {
      ...this.clipboardClip,
      id: uid('clp'),
      trackId: targetTrack.id,
      startTime: this.snapEnabled
        ? this.snapTime(this.positionSeconds)
        : this.positionSeconds,
      peaks: [...this.clipboardClip.peaks],
    };
    targetTrack.clips = [...targetTrack.clips, pasted];
    this.selectedTrackId = targetTrack.id;
    this.selectedClipId = pasted.id;
    this.showToast(`Pasted "${pasted.name}"`);
  }

  /** Ableton '0' key: deactivate/bypass clip without deleting it. */
  toggleClipDisabled(clipId?: string): void {
    const id = clipId ?? this.selectedClipId ?? this.selectedMidiClipId;
    if (!id) return;
    const found = this.findClip(id);
    if (found) {
      this.pushHistory();
      found.clip.disabled = !found.clip.disabled;
      this.showToast(found.clip.disabled ? 'Clip deactivated' : 'Clip activated');
      return;
    }
    const foundMidi = this.findMidiClip(id);
    if (foundMidi) {
      this.pushHistory();
      foundMidi.clip.disabled = !foundMidi.clip.disabled;
      this.showToast(foundMidi.clip.disabled ? 'MIDI clip deactivated' : 'MIDI clip activated');
    }
  }

  /** Ableton 'R' key: reverse audio clip. */
  toggleClipReverse(clipId?: string): void {
    const id = clipId ?? this.selectedClipId;
    if (!id) return;
    const found = this.findClip(id);
    if (!found) return;
    this.pushHistory();
    found.clip.reversed = !found.clip.reversed;
    this.showToast(found.clip.reversed ? 'Clip reversed' : 'Clip un-reversed');
  }

  /** Ableton Ctrl+L: wrap loop brace around selected clip and enable Loop. */
  loopSelectedClip(): void {
    const clip = this.selectedClip ?? this.selectedMidiClip;
    if (!clip) return;
    this.isLooping = true;
    this.setLoopRange(clip.startTime, clip.startTime + clip.duration);
    this.showToast(`Looped "${clip.name}"`);
  }

  normalizeClip(clipId?: string): void {
    const id = clipId ?? this.selectedClipId;
    if (!id) return;
    const found = this.findClip(id);
    if (!found) return;
    const { clip } = found;
    const buffer = audioEngine.getBuffer(clip.bufferId);
    if (!buffer) return;

    this.pushHistory();
    const speed = clip.speed || 1;
    const normGain = computeNormalizeGainDb(
      buffer,
      clip.offset,
      clip.duration * speed,
      -0.3,
    );
    clip.gainDb = Math.max(-48, Math.min(12, normGain));
    this.showToast(`Normalized to ${clip.gainDb >= 0 ? '+' : ''}${clip.gainDb.toFixed(1)} dB`);
  }

  deleteClip(clipId: string): void {
    const found = this.findClip(clipId);
    if (!found) return;
    this.pushHistory();
    found.track.clips = found.track.clips.filter((c) => c.id !== clipId);
    if (this.selectedClipId === clipId) {
      this.selectedClipId = null;
    }
    this.showToast('Clip deleted');
  }

  deleteSelectedClip(): void {
    if (this.selectedClipId) {
      this.deleteClip(this.selectedClipId);
    } else if (this.selectedMidiClipId) {
      this.deleteMidiClip(this.selectedMidiClipId);
    }
  }

  /** Ableton Ctrl+1: narrow grid (finer subdivisions). */
  narrowGrid(): void {
    const steps = [4, 2, 1, 0.5, 0.25, 0.125];
    const idx = steps.indexOf(this.snapDivision);
    const nextIdx = idx === -1 ? 2 : Math.min(steps.length - 1, idx + 1);
    this.snapDivision = steps[nextIdx];
    this.showToast(`Grid: ${this.gridLabel}`);
  }

  /** Ableton Ctrl+2: widen grid (coarser subdivisions). */
  widenGrid(): void {
    const steps = [4, 2, 1, 0.5, 0.25, 0.125];
    const idx = steps.indexOf(this.snapDivision);
    const nextIdx = idx === -1 ? 2 : Math.max(0, idx - 1);
    this.snapDivision = steps[nextIdx];
    this.showToast(`Grid: ${this.gridLabel}`);
  }

  get gridLabel(): string {
    switch (this.snapDivision) {
      case 4:
        return '1 Bar';
      case 2:
        return '1/2';
      case 1:
        return '1/4';
      case 0.5:
        return '1/8';
      case 0.25:
        return '1/16';
      case 0.125:
        return '1/32';
      default:
        return '1/4';
    }
  }

  snapTime(seconds: number): number {
    if (!this.snapEnabled) return Math.max(0, seconds);
    const grid = this.beatDurationSeconds * this.snapDivision;
    return Math.max(0, Math.round(seconds / grid) * grid);
  }

  // --- Starter Demo ---
  async loadStarterDemo(): Promise<void> {
    if (this.isLoadingDemo) return;
    this.isLoadingDemo = true;
    try {
      await audioEngine.ensureContext();
      this.stop();
      this.pushHistory();

      this.name = 'Neon Sketch (Demo)';
      this.setBpm(120);
      this.setTimeSigNumerator(4);

      const stems = await generateStarterDemo(120);
      const newTracks: Track[] = stems.map((stem) => {
        const bufferId = uid('demo');
        audioEngine.registerBuffer(bufferId, stem.buffer);
        const trackId = uid('trk');
        const clip: AudioClip = {
          id: uid('clp'),
          trackId,
          name: stem.name,
          bufferId,
          startTime: 0,
          offset: 0,
          duration: stem.duration,
          sourceDuration: stem.duration,
          gainDb: 0,
          pitchSemitones: 0,
          detuneCents: 0,
          speed: 1,
          fadeIn: 0,
          fadeOut: 0,
          reversed: false,
          disabled: false,
          peaks: stem.peaks,
        };
        return {
          id: trackId,
          name: stem.trackName,
          type: 'audio',
          color: stem.color,
          mute: false,
          solo: false,
          armed: false,
          volumeDb: 0,
          pan: 0,
          level: 0,
          clips: [clip],
          midiClips: [],
          effects: [],
        };
      });

      // Include a ready-to-play MIDI Synth track alongside the audio stems
      newTracks.push({
        id: uid('trk'),
        name: 'Lead Synth (MIDI)',
        type: 'instrument',
        color: '#b58cff',
        mute: false,
        solo: false,
        armed: false,
        volumeDb: 0,
        pan: 0,
        level: 0,
        clips: [],
        midiClips: [],
        effects: [],
        instrument: createDefaultInstrument('polySynth'),
      });

      this.tracks = newTracks;
      this.selectedTrackId = newTracks[0]?.id ?? null;
      this.selectedClipId = newTracks[0]?.clips[0]?.id ?? null;
      this.isLooping = true;
      this.setLoopRange(0, stems[0].duration);
      audioEngine.syncTracks(this.tracks);
      this.showToast('Starter demo loaded — press Space to play');
    } catch (err) {
      console.error(err);
      this.showToast('Failed to generate starter demo');
    } finally {
      this.isLoadingDemo = false;
    }
  }

  // --- UI Helpers ---
  setSidebarTab(tab: SidebarTab): void {
    if (this.sidebarOpen && this.sidebarTab === tab) {
      this.sidebarOpen = false;
    } else {
      this.sidebarTab = tab;
      this.sidebarOpen = true;
    }
  }

  toggleBottomPanel(tab?: BottomPanelTab): void {
    if (tab) {
      if (this.bottomPanelOpen && this.bottomPanelTab === tab) {
        this.bottomPanelOpen = false;
      } else {
        this.bottomPanelTab = tab;
        this.bottomPanelOpen = true;
      }
    } else {
      this.bottomPanelOpen = !this.bottomPanelOpen;
    }
  }

  zoomIn(): void {
    this.pixelsPerSecond = Math.min(360, Math.round(this.pixelsPerSecond * 1.25));
  }

  zoomOut(): void {
    this.pixelsPerSecond = Math.max(28, Math.round(this.pixelsPerSecond / 1.25));
  }
}

export const project = new ProjectStore();
