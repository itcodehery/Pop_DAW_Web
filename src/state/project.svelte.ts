import { audioEngine } from '../audio/AudioEngine';
import { generateStarterDemo } from '../audio/DemoGenerator';
import { micRecorder } from '../audio/MicRecorder';
import { sampledInstrumentLoader } from '../audio/instruments/SampledInstrumentLoader';
import { webMidiManager, type MidiDeviceInfo } from '../audio/WebMidiManager';
import { snapPitchToScale } from '../audio/scales';
import {
  computeNormalizeGainDb,
  createDefaultEffect,
  createDefaultInstrument,
  extractWaveformPeaks,
  INSTRUMENT_PRESETS,
  type AudioClip,
  type AutomationPoint,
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
  '#2962ff', // TE Blue
  '#219668', // Sage Green
  '#e88b25', // Signal Amber
  '#e03e4d', // TE Red
  '#7455f0', // Indigo
  '#1ea3bd', // Industrial Teal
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
  theme = $state<'light' | 'dark'>(
    typeof localStorage !== 'undefined' && localStorage.getItem('popdaw-theme') === 'light'
      ? 'light'
      : 'dark',
  );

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
  selectedTrackIds = $state<string[]>([]);
  selectedClipId = $state<string | null>(null);
  selectedClipIds = $state<string[]>([]);
  selectedMidiClipId = $state<string | null>(null);
  selectedMidiClipIds = $state<string[]>([]);
  selectedMidiNoteIds = $state<string[]>([]);

  // Piano Roll UI state
  pianoRollDrawMode = $state(true);
  bottomPanelFullscreen = $state(false);
  private clipboardMidiNotes = $state<MidiNote[]>([]);

  // Live MIDI & QWERTY Musical Typing
  computerMidiEnabled = $state(true);
  qwertyOctave = $state(4);
  activeLiveNotes = $state<number[]>([]);
  midiDevices = $state<MidiDeviceInfo[]>([]);
  webMidiConnected = $state(false);

  // Timeline view state
  pixelsPerSecond = $state(96);
  timelineViewportWidth = $state(900);
  timelineViewportHeight = $state(420);
  snapEnabled = $state(true);
  snapDivision = $state<number>(1); // in beats: 4=bar, 1=beat, 0.5=1/8, 0.25=1/16
  activeTool = $state<TimelineTool>('select');
  automationMode = $state(false);
  scrollTop = $state(0);

  // Musical Key / Scale (highlighted in Piano Roll)
  scaleRoot = $state(0); // 0 = C, 1 = C#, ... 11 = B
  scaleId = $state('major');
  scaleHighlightEnabled = $state(true);

  // UI panels
  sidebarOpen = $state(true);
  sidebarTab = $state<SidebarTab>('inspector');
  bottomPanelOpen = $state(false);
  bottomPanelTab = $state<BottomPanelTab>('mixer');

  // Toast notifications
  // Global toast + confirm dialog + clip picker overlay
  clipPickerOpen = $state(false);
  toastMessage = $state('');
  confirmDialog = $state<{
    title: string;
    message: string;
    confirmLabel?: string;
    onConfirm: () => void;
  } | null>(null);

  askConfirm(opts: {
    title: string;
    message: string;
    confirmLabel?: string;
    onConfirm: () => void;
  }): void {
    this.confirmDialog = opts;
  }

  resolveConfirm(accepted: boolean): void {
    const dlg = this.confirmDialog;
    this.confirmDialog = null;
    if (accepted && dlg) dlg.onConfirm();
  }
  private toastTimer: number | null = null;

  // Undo / Redo stacks
  private undoStack = $state<ProjectSnapshot[]>([]);
  private redoStack = $state<ProjectSnapshot[]>([]);
  private readonly maxHistory = 60;

  // Clipboard for Copy/Cut/Paste
  private clipboardClip = $state<AudioClip | null>(null);

  // Live Recording state
  private recordTargetTrackId: string | null = null;
  private recordStartSec = 0;
  private recordMidiClipId: string | null = null;
  private activeRecordedNotes = new Map<number, { noteId: string; startBeat: number }>();

  isLoadingDemo = $state(false);

  // App-level state: welcome screen vs studio, persistence
  view = $state<'welcome' | 'studio'>('welcome');
  projectId = $state<string>(uid('proj'));
  saveStatus = $state<'saved' | 'saving' | 'unsaved'>('saved');
  exportDialogOpen = $state(false);

  clearHistory(): void {
    this.undoStack = [];
    this.redoStack = [];
  }

  /** Reset everything to a fresh blank project (used by New Project / opening projects). */
  resetProject(name = 'Untitled Song'): void {
    if (this.isPlaying || this.isRecording) this.stop();
    this.projectId = uid('proj');
    this.name = name;
    this.bpm = 120;
    this.timeSigNumerator = 4;
    this.timeSigDenominator = 4;
    this.isLooping = true;
    this.loopStart = 0;
    this.loopEnd = 8;
    this.masterVolumeDb = 0;
    this.masterMute = false;
    this.positionSeconds = 0;
    this.tracks = createInitialTracks();
    this.selectedTrackId = this.tracks[0]?.id ?? null;
    this.selectedClipId = null;
    this.selectedMidiClipId = null;
    this.selectedMidiNoteIds = [];
    this.scrollTop = 0;
    this.clearHistory();
    audioEngine.setBpm(this.bpm);
    audioEngine.setTimeSignature(this.timeSigNumerator);
    audioEngine.setLoop(this.isLooping, this.loopStart, this.loopEnd);
    audioEngine.setMasterVolumeDb(0);
    audioEngine.setMasterMute(false);
    audioEngine.syncTracks(this.tracks);
    audioEngine.seek(0);
  }

  setTheme(next: 'light' | 'dark'): void {
    this.theme = next;
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.theme = next;
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('popdaw-theme', next);
    }
  }

  toggleTheme(): void {
    this.setTheme(this.theme === 'light' ? 'dark' : 'light');
  }

  constructor() {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.theme = this.theme;
    }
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

  /** Tracks visible in the arrangement (hides children of collapsed groups). */
  get visibleTracks(): Track[] {
    const collapsedGroups = new Set(
      this.tracks.filter((t) => t.type === 'group' && t.collapsed).map((t) => t.id),
    );
    return this.tracks.filter((t) => !t.groupId || !collapsedGroups.has(t.groupId));
  }

  get groupTracks(): Track[] {
    return this.tracks.filter((t) => t.type === 'group');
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
        automations: t.automations
          ? Object.fromEntries(
              Object.entries(t.automations).map(([k, pts]) => [
                k,
                pts.map((p) => ({ ...p })),
              ]),
            )
          : undefined,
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
    if (this.isRecording) {
      void this.stopRecording();
    }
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

  async toggleRecord(): Promise<void> {
    if (this.isRecording) {
      await this.stopRecording();
      return;
    }

    const armedTrack =
      this.tracks.find((t) => t.armed) ?? this.selectedTrack ?? this.tracks[0];
    if (!armedTrack) return;

    armedTrack.armed = true;
    this.selectedTrackId = armedTrack.id;
    this.recordTargetTrackId = armedTrack.id;
    this.recordStartSec = this.positionSeconds;

    if (armedTrack.type === 'audio') {
      const ok = await micRecorder.start();
      if (!ok) {
        this.showToast('Microphone access denied or unavailable');
        return;
      }
      this.isRecording = true;
      await this.play();
      this.showToast(`Recording Mic onto "${armedTrack.name}"…`);
    } else {
      // Live MIDI Recording
      this.pushHistory();
      const clip: MidiClip = {
        id: uid('mclp'),
        trackId: armedTrack.id,
        name: `MIDI Rec ${armedTrack.midiClips.length + 1}`,
        startTime: this.recordStartSec,
        duration: this.barDurationSeconds * 2,
        disabled: false,
        notes: [],
      };
      armedTrack.midiClips = [...armedTrack.midiClips, clip];
      this.recordMidiClipId = clip.id;
      this.activeRecordedNotes.clear();
      this.selectMidiClip(armedTrack.id, clip.id, true);
      this.isRecording = true;
      await this.play();
      this.showToast(`Recording MIDI onto "${armedTrack.name}" — play keys!`);
    }
  }

  private async stopRecording(): Promise<void> {
    if (!this.isRecording) return;
    this.isRecording = false;

    const targetId = this.recordTargetTrackId;
    const startSec = this.recordStartSec;
    this.recordTargetTrackId = null;

    if (micRecorder.isRecording) {
      const ctx = await audioEngine.ensureContext();
      const buffer = await micRecorder.stop(ctx);
      if (buffer && targetId) {
        const track = this.tracks.find((t) => t.id === targetId);
        if (track && track.type === 'audio') {
          this.pushHistory();
          const bufferId = uid('rec');
          audioEngine.registerBuffer(bufferId, buffer);
          const clip: AudioClip = {
            id: uid('clp'),
            trackId: track.id,
            name: `Mic Take ${track.clips.length + 1}`,
            bufferId,
            startTime: startSec,
            offset: 0,
            duration: buffer.duration,
            sourceDuration: buffer.duration,
            gainDb: 0,
            pitchSemitones: 0,
            detuneCents: 0,
            speed: 1,
            fadeIn: 0.01,
            fadeOut: 0.01,
            reversed: false,
            disabled: false,
            warpEnabled: false,
            peaks: extractWaveformPeaks(buffer, 160),
          };
          track.clips = [...track.clips, clip];
          this.selectClip(track.id, clip.id);
          this.showToast(`Recorded "${clip.name}" (${buffer.duration.toFixed(1)}s)`);
        }
      }
    }

    if (this.recordMidiClipId) {
      const found = this.findMidiClip(this.recordMidiClipId);
      if (found) {
        const elapsed = Math.max(
          this.barDurationSeconds,
          this.positionSeconds - found.clip.startTime,
        );
        found.clip.duration = elapsed;
      }
      this.activeRecordedNotes.clear();
      this.recordMidiClipId = null;
      this.showToast('MIDI recording finished');
    }
  }

  setBpm(newBpm: number): void {
    const clamped = Math.max(30, Math.min(300, Math.round(newBpm)));
    if (clamped === this.bpm) return;

    const oldBpm = this.bpm;
    const timeScale = oldBpm / clamped; // >1 when slowing down, <1 when speeding up
    const speedScale = clamped / oldBpm;

    this.bpm = clamped;

    // Keep loop brace & playhead locked to their musical Bar.Beat positions
    this.loopStart = Math.max(0, this.loopStart * timeScale);
    this.loopEnd = Math.max(this.loopStart + 0.5, this.loopEnd * timeScale);
    this.positionSeconds = Math.max(0, this.positionSeconds * timeScale);

    // Resize & warp clips to stay locked to the musical grid (Ableton Warp behavior)
    for (const track of this.tracks) {
      for (const clip of track.clips) {
        clip.startTime = Math.max(0, clip.startTime * timeScale);
        if (clip.warpEnabled) {
          const nextSpeed = Math.max(0.25, Math.min(4.0, (clip.speed || 1) * speedScale));
          const actualTimeScale = (clip.speed || 1) / nextSpeed;
          clip.speed = nextSpeed;
          clip.duration = Math.max(0.08, clip.duration * actualTimeScale);
          clip.fadeIn = Math.min(clip.duration * 0.5, clip.fadeIn * actualTimeScale);
          clip.fadeOut = Math.min(clip.duration * 0.5, clip.fadeOut * actualTimeScale);
        }
      }
      for (const mClip of track.midiClips) {
        mClip.startTime = Math.max(0, mClip.startTime * timeScale);
        mClip.duration = Math.max(0.1, mClip.duration * timeScale);
      }
    }

    audioEngine.setLoop(this.isLooping, this.loopStart, this.loopEnd);
    audioEngine.setBpm(clamped);
    if (!this.isPlaying) {
      audioEngine.seek(this.positionSeconds);
    }
  }

  setTimeSigNumerator(num: number): void {
    this.setTimeSignature(num, this.timeSigDenominator);
  }

  setTimeSignature(num: number, den: number): void {
    this.timeSigNumerator = Math.max(1, Math.min(16, Math.round(num)));
    this.timeSigDenominator = [2, 4, 8, 16].includes(den) ? den : 4;
    audioEngine.setTimeSignature(this.timeSigNumerator);
  }

  // --- Automation CRUD ---
  setTrackAutomationParam(trackId: string, paramId: string): void {
    const track = this.tracks.find((t) => t.id === trackId);
    if (!track) return;
    track.activeAutomationParam = paramId;
  }

  addAutomationPoint(
    trackId: string,
    paramId: string,
    timeSec: number,
    value: number,
  ): AutomationPoint | null {
    const track = this.tracks.find((t) => t.id === trackId);
    if (!track) return null;
    this.pushHistory();
    if (!track.automations) track.automations = {};
    const lane = track.automations[paramId] ? [...track.automations[paramId]] : [];
    const pt: AutomationPoint = {
      id: uid('aut'),
      timeSec: Math.max(0, timeSec),
      value,
    };
    lane.push(pt);
    lane.sort((a, b) => a.timeSec - b.timeSec);
    track.automations[paramId] = lane;
    return pt;
  }

  updateAutomationPoint(
    trackId: string,
    paramId: string,
    pointId: string,
    timeSec: number,
    value: number,
  ): void {
    const track = this.tracks.find((t) => t.id === trackId);
    const lane = track?.automations?.[paramId];
    if (!lane) return;
    const pt = lane.find((p) => p.id === pointId);
    if (!pt) return;
    pt.timeSec = Math.max(0, timeSec);
    pt.value = value;
    lane.sort((a, b) => a.timeSec - b.timeSec);
  }

  deleteAutomationPoint(trackId: string, paramId: string, pointId: string): void {
    const track = this.tracks.find((t) => t.id === trackId);
    const lane = track?.automations?.[paramId];
    if (!lane) return;
    this.pushHistory();
    track!.automations![paramId] = lane.filter((p) => p.id !== pointId);
  }

  clearAutomationLane(trackId: string, paramId: string): void {
    const track = this.tracks.find((t) => t.id === trackId);
    if (!track?.automations?.[paramId]) return;
    this.pushHistory();
    delete track.automations[paramId];
    this.showToast('Cleared automation lane');
  }

  // --- Piano Roll Image 1 Clip & Pitch/Time Transforms ---
  setMidiClipLengthBeats(clipId: string, beats: number): void {
    const found = this.findMidiClip(clipId);
    if (!found) return;
    const clampedBeats = Math.max(0.5, Math.min(256, beats));
    this.pushHistory();
    found.clip.duration = clampedBeats * this.beatDurationSeconds;
  }

  setMidiClipLoopLengthBeats(clipId: string, beats: number): void {
    const found = this.findMidiClip(clipId);
    if (!found) return;
    this.pushHistory();
    found.clip.loopLengthBeats = Math.max(0.5, Math.min(128, beats));
  }

  fitNotesToScale(clipId?: string): void {
    const id = clipId ?? this.selectedMidiClipId;
    if (!id) return;
    const found = this.findMidiClip(id);
    if (!found || found.clip.notes.length === 0) return;
    this.pushHistory();
    const idSet = new Set(this.selectedMidiNoteIds);
    const targets =
      idSet.size > 0
        ? found.clip.notes.filter((n) => idSet.has(n.id))
        : found.clip.notes;
    for (const n of targets) {
      n.pitch = snapPitchToScale(n.pitch, this.scaleRoot, this.scaleId);
    }
    this.showToast('Fitted notes to scale');
  }

  invertMidiNotes(clipId?: string): void {
    const id = clipId ?? this.selectedMidiClipId;
    if (!id) return;
    const found = this.findMidiClip(id);
    if (!found || found.clip.notes.length === 0) return;
    this.pushHistory();
    const idSet = new Set(this.selectedMidiNoteIds);
    const targets =
      idSet.size > 0
        ? found.clip.notes.filter((n) => idSet.has(n.id))
        : found.clip.notes;
    const minP = Math.min(...targets.map((n) => n.pitch));
    const maxP = Math.max(...targets.map((n) => n.pitch));
    for (const n of targets) {
      n.pitch = Math.max(0, Math.min(127, maxP - (n.pitch - minP)));
    }
    this.showToast('Inverted note pitches');
  }

  reverseMidiNotes(clipId?: string): void {
    const id = clipId ?? this.selectedMidiClipId;
    if (!id) return;
    const found = this.findMidiClip(id);
    if (!found || found.clip.notes.length === 0) return;
    this.pushHistory();
    const idSet = new Set(this.selectedMidiNoteIds);
    const targets =
      idSet.size > 0
        ? found.clip.notes.filter((n) => idSet.has(n.id))
        : found.clip.notes;
    const minStart = Math.min(...targets.map((n) => n.startBeat));
    const maxEnd = Math.max(...targets.map((n) => n.startBeat + n.durationBeats));
    for (const n of targets) {
      const newStart = maxEnd - (n.startBeat + n.durationBeats) + minStart;
      n.startBeat = Math.max(0, Number(newStart.toFixed(3)));
    }
    this.showToast('Reversed MIDI pattern');
  }

  addIntervalToNotes(semitones: number, clipId?: string): void {
    const id = clipId ?? this.selectedMidiClipId;
    if (!id || semitones === 0) return;
    const found = this.findMidiClip(id);
    if (!found || found.clip.notes.length === 0) return;
    this.pushHistory();
    const idSet = new Set(this.selectedMidiNoteIds);
    const targets =
      idSet.size > 0
        ? found.clip.notes.filter((n) => idSet.has(n.id))
        : found.clip.notes;
    const added: MidiNote[] = targets.map((n) => ({
      ...n,
      id: uid('note'),
      pitch: Math.max(0, Math.min(127, n.pitch + semitones)),
    }));
    found.clip.notes = [...found.clip.notes, ...added];
    this.showToast(`Added interval (${semitones > 0 ? '+' : ''}${semitones} st)`);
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
    const target = this.tracks.find((t) => t.id === trackId);
    if (!target) return;
    if (this.tracks.length <= 1) {
      this.showToast('Project must keep at least one track');
      return;
    }
    this.pushHistory();
    // If removing a group, ungroup its children so no tracks are orphaned
    if (target.type === 'group') {
      for (const t of this.tracks) {
        if (t.groupId === trackId) t.groupId = undefined;
      }
    }
    this.tracks = this.tracks.filter((t) => t.id !== trackId);
    this.selectedTrackIds = this.selectedTrackIds.filter((id) => id !== trackId);
    if (this.selectedTrackId === trackId) {
      this.selectedTrackId = this.tracks[0]?.id ?? null;
      this.selectedClipId = null;
    }
    audioEngine.syncTracks(this.tracks);
  }

  groupSelectedTracks(): Track | null {
    const candidates = this.tracks.filter(
      (t) =>
        t.type !== 'group' &&
        (this.selectedTrackIds.includes(t.id) || t.id === this.selectedTrackId),
    );
    if (candidates.length === 0) return null;

    this.pushHistory();
    const firstIdx = Math.min(...candidates.map((c) => this.tracks.findIndex((t) => t.id === c.id)));
    const groupNumber = this.tracks.filter((t) => t.type === 'group').length + 1;
    const groupColor = candidates[0].color;

    const groupTrack: Track = {
      id: uid('grp'),
      name: `Group ${groupNumber}`,
      type: 'group',
      color: groupColor,
      mute: false,
      solo: false,
      armed: false,
      volumeDb: 0,
      pan: 0,
      level: 0,
      clips: [],
      midiClips: [],
      effects: [],
      collapsed: false,
    };

    const candIds = new Set(candidates.map((c) => c.id));
    for (const c of candidates) {
      c.groupId = groupTrack.id;
    }

    // Reorder so the group header sits right above its children
    const before: Track[] = [];
    const grouped: Track[] = [];
    const after: Track[] = [];
    this.tracks.forEach((t, i) => {
      if (candIds.has(t.id)) grouped.push(t);
      else if (i < firstIdx) before.push(t);
      else after.push(t);
    });

    this.tracks = [...before, groupTrack, ...grouped, ...after];
    this.selectedTrackId = groupTrack.id;
    this.selectedTrackIds = [groupTrack.id];
    audioEngine.syncTracks(this.tracks);
    this.showToast(`Grouped ${candidates.length} track${candidates.length === 1 ? '' : 's'} into ${groupTrack.name}`);
    return groupTrack;
  }

  ungroupTrack(groupId?: string): void {
    const id = groupId ?? this.selectedTrackId;
    if (!id) return;
    const grp = this.tracks.find((t) => t.id === id && t.type === 'group');
    if (!grp) return;

    this.pushHistory();
    for (const t of this.tracks) {
      if (t.groupId === id) t.groupId = undefined;
    }
    this.tracks = this.tracks.filter((t) => t.id !== id);
    this.selectedTrackIds = this.selectedTrackIds.filter((tid) => tid !== id);
    if (this.selectedTrackId === id) {
      this.selectedTrackId = this.tracks[0]?.id ?? null;
    }
    audioEngine.syncTracks(this.tracks);
    this.showToast(`Ungrouped "${grp.name}"`);
  }

  toggleGroupCollapsed(groupId: string): void {
    const grp = this.tracks.find((t) => t.id === groupId && t.type === 'group');
    if (!grp) return;
    grp.collapsed = !grp.collapsed;
  }

  setTrackGroup(trackId: string, groupId: string | undefined): void {
    const track = this.tracks.find((t) => t.id === trackId);
    if (!track || track.type === 'group') return;
    this.pushHistory();
    track.groupId = groupId || undefined;
    audioEngine.syncTracks(this.tracks);
    if (groupId) {
      const grp = this.tracks.find((g) => g.id === groupId);
      if (grp) this.showToast(`Routed "${track.name}" → ${grp.name}`);
    } else {
      this.showToast(`Routed "${track.name}" → Master`);
    }
  }

  renameTrack(trackId: string, name: string): void {
    const track = this.tracks.find((t) => t.id === trackId);
    if (!track || !name.trim()) return;
    track.name = name.trim();
  }

  renameClip(clipId: string, name: string): void {
    const trimmed = name.trim();
    if (!trimmed) return;
    for (const track of this.tracks) {
      const clip = track.clips.find((c) => c.id === clipId);
      if (clip) {
        this.pushHistory();
        clip.name = trimmed;
        return;
      }
    }
  }

  renameMidiClip(clipId: string, name: string): void {
    const trimmed = name.trim();
    if (!trimmed) return;
    for (const track of this.tracks) {
      const mClip = (track.midiClips ?? []).find((c) => c.id === clipId);
      if (mClip) {
        this.pushHistory();
        mClip.name = trimmed;
        return;
      }
    }
  }

  setTrackColor(trackId: string, color: string): void {
    const track = this.tracks.find((t) => t.id === trackId);
    if (!track) return;
    this.pushHistory();
    track.color = color;
  }

  duplicateTrack(trackId: string): void {
    const idx = this.tracks.findIndex((t) => t.id === trackId);
    if (idx === -1) return;
    const src = this.tracks[idx];
    this.pushHistory();
    const newTrackId = uid('trk');
    const copy: Track = {
      ...src,
      id: newTrackId,
      name: `${src.name} (Copy)`,
      level: 0,
      clips: src.clips.map((c) => ({
        ...c,
        id: uid('clp'),
        trackId: newTrackId,
        peaks: [...c.peaks],
      })),
      midiClips: src.midiClips.map((mc) => ({
        ...mc,
        id: uid('mclp'),
        trackId: newTrackId,
        notes: mc.notes.map((n) => ({ ...n, id: uid('note') })),
      })),
      effects: src.effects.map((fx) => ({
        ...fx,
        id: uid('fx'),
        params: { ...fx.params },
      })),
      instrument: src.instrument ? { ...src.instrument } : undefined,
    };
    const next = [...this.tracks];
    next.splice(idx + 1, 0, copy);
    this.tracks = next;
    this.selectedTrackId = newTrackId;
    audioEngine.syncTracks(this.tracks);
    this.showToast(`Duplicated "${src.name}"`);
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

  selectTrack(trackId: string, mode: 'single' | 'toggle' | 'range' = 'single'): void {
    if (mode === 'toggle') {
      if (this.selectedTrackIds.includes(trackId)) {
        const next = this.selectedTrackIds.filter((id) => id !== trackId);
        this.selectedTrackIds = next;
        if (this.selectedTrackId === trackId) {
          this.selectedTrackId = next[next.length - 1] ?? null;
        }
      } else {
        this.selectedTrackIds = [...new Set([...this.selectedTrackIds, ...(this.selectedTrackId ? [this.selectedTrackId] : []), trackId])];
        this.selectedTrackId = trackId;
      }
      return;
    }

    if (mode === 'range' && this.selectedTrackId) {
      const list = this.visibleTracks;
      const a = list.findIndex((t) => t.id === this.selectedTrackId);
      const b = list.findIndex((t) => t.id === trackId);
      if (a !== -1 && b !== -1) {
        const lo = Math.min(a, b);
        const hi = Math.max(a, b);
        this.selectedTrackIds = list.slice(lo, hi + 1).map((t) => t.id);
        this.selectedTrackId = trackId;
        return;
      }
    }

    this.selectedTrackId = trackId;
    this.selectedTrackIds = [trackId];
  }

  selectClip(trackId: string, clipId: string | null): void {
    this.selectedTrackId = trackId;
    this.selectedClipId = clipId;
    this.selectedClipIds = clipId ? [clipId] : [];
    if (clipId) {
      this.selectedMidiClipId = null;
      this.selectedMidiClipIds = [];
      if (this.sidebarOpen) this.sidebarTab = 'inspector';
    } else {
      this.selectedMidiClipId = null;
      this.selectedMidiClipIds = [];
    }
  }

  selectMidiClip(trackId: string, midiClipId: string | null, openEditor = false): void {
    this.selectedTrackId = trackId;
    this.selectedMidiClipId = midiClipId;
    this.selectedMidiClipIds = midiClipId ? [midiClipId] : [];
    this.selectedMidiNoteIds = [];
    if (midiClipId) {
      this.selectedClipId = null;
      this.selectedClipIds = [];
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
    if (inst.type === 'sampledPack' && inst.onlinePackId) {
      void audioEngine.ensureContext().then((ctx) => {
        if (inst.onlinePackId) {
          void sampledInstrumentLoader.loadPack(ctx, inst.onlinePackId);
        }
      });
    }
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
      (this.selectedTrack && this.selectedTrack.type !== 'audio' ? this.selectedTrack : null) ||
      this.tracks.find((t) => t.type !== 'audio');
    if (!targetTrack) return;
    const inst = this.ensureTrackInstrument(targetTrack);
    if (!this.activeLiveNotes.includes(pitch)) {
      this.activeLiveNotes = [...this.activeLiveNotes, pitch];
    }

    // Capture live MIDI recording noteOn
    if (this.isRecording && this.recordMidiClipId && targetTrack.id === this.recordTargetTrackId) {
      const found = this.findMidiClip(this.recordMidiClipId);
      if (found) {
        const relSec = Math.max(0, this.positionSeconds - found.clip.startTime);
        const startBeat = relSec / this.beatDurationSeconds;
        if (relSec + 0.5 > found.clip.duration) {
          found.clip.duration = Math.ceil((relSec + 1) / this.barDurationSeconds) * this.barDurationSeconds;
        }
        const note: MidiNote = {
          id: uid('note'),
          pitch,
          startBeat,
          durationBeats: 0.25,
          velocity,
        };
        found.clip.notes = [...found.clip.notes, note];
        this.activeRecordedNotes.set(pitch, { noteId: note.id, startBeat });
      }
    }

    await audioEngine.triggerLiveNoteOn(targetTrack.id, inst, pitch, velocity);
  }

  playLiveNoteOff(pitch: number, trackId?: string): void {
    const targetTrack =
      (trackId && this.tracks.find((t) => t.id === trackId)) ||
      (this.selectedTrack && this.selectedTrack.type !== 'audio' ? this.selectedTrack : null) ||
      this.tracks.find((t) => t.type !== 'audio');
    this.activeLiveNotes = this.activeLiveNotes.filter((p) => p !== pitch);

    // Finalize live MIDI recording note duration
    if (this.isRecording && this.recordMidiClipId) {
      const rec = this.activeRecordedNotes.get(pitch);
      if (rec) {
        const found = this.findMidiClip(this.recordMidiClipId);
        if (found) {
          const endBeat = Math.max(
            rec.startBeat + 0.125,
            (this.positionSeconds - found.clip.startTime) / this.beatDurationSeconds,
          );
          const note = found.clip.notes.find((n) => n.id === rec.noteId);
          if (note) note.durationBeats = Number((endBeat - rec.startBeat).toFixed(3));
        }
        this.activeRecordedNotes.delete(pitch);
      }
    }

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
      loopLengthBeats: bars * this.timeSigNumerator,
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
    const clip = found.clip;
    // Lock the original length as the loop cycle the first time a clip is extended (Ableton loop)
    if (clip.loopLengthBeats === undefined) {
      clip.loopLengthBeats = Math.max(0.5, clip.duration / this.beatDurationSeconds);
    }
    clip.duration = Math.max(this.beatDurationSeconds * 0.25, newDuration);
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
    this.selectedMidiNoteIds = this.selectedMidiNoteIds.filter((id) => id !== noteId);
  }

  deleteSelectedMidiNotes(): boolean {
    if (!this.selectedMidiClipId || this.selectedMidiNoteIds.length === 0) return false;
    const found = this.findMidiClip(this.selectedMidiClipId);
    if (!found) return false;
    this.pushHistory();
    const removeSet = new Set(this.selectedMidiNoteIds);
    found.clip.notes = found.clip.notes.filter((n) => !removeSet.has(n.id));
    this.selectedMidiNoteIds = [];
    return true;
  }

  selectAllMidiNotes(): void {
    const clip = this.selectedMidiClip;
    if (!clip) return;
    this.selectedMidiNoteIds = clip.notes.map((n) => n.id);
  }

  /** Duplicate a set of notes in place (for Alt+Drag) or after their span (Ctrl+D). */
  duplicateMidiNotes(
    clipId: string,
    noteIds: string[],
    beatOffset = 0,
  ): MidiNote[] {
    const found = this.findMidiClip(clipId);
    if (!found || noteIds.length === 0) return [];
    const idSet = new Set(noteIds);
    const originals = found.clip.notes.filter((n) => idSet.has(n.id));
    if (originals.length === 0) return [];

    this.pushHistory();
    const copies: MidiNote[] = originals.map((n) => ({
      ...n,
      id: uid('note'),
      startBeat: Math.max(0, n.startBeat + beatOffset),
    }));
    found.clip.notes = [...found.clip.notes, ...copies];
    this.selectedMidiNoteIds = copies.map((c) => c.id);
    return copies;
  }

  duplicateSelectedMidiNotes(): boolean {
    const clip = this.selectedMidiClip;
    if (!clip || this.selectedMidiNoteIds.length === 0) return false;
    const idSet = new Set(this.selectedMidiNoteIds);
    const sel = clip.notes.filter((n) => idSet.has(n.id));
    if (sel.length === 0) return false;
    const minStart = Math.min(...sel.map((n) => n.startBeat));
    const maxEnd = Math.max(...sel.map((n) => n.startBeat + n.durationBeats));
    const span = Math.max(0.25, maxEnd - minStart);
    this.duplicateMidiNotes(clip.id, this.selectedMidiNoteIds, span);
    this.showToast(`Duplicated ${sel.length} note${sel.length === 1 ? '' : 's'}`);
    return true;
  }

  copySelectedMidiNotes(): boolean {
    const clip = this.selectedMidiClip;
    if (!clip || this.selectedMidiNoteIds.length === 0) return false;
    const idSet = new Set(this.selectedMidiNoteIds);
    const sel = clip.notes.filter((n) => idSet.has(n.id));
    if (sel.length === 0) return false;
    this.clipboardMidiNotes = sel.map((n) => ({ ...n }));
    this.showToast(`Copied ${sel.length} MIDI note${sel.length === 1 ? '' : 's'}`);
    return true;
  }

  pasteMidiNotes(): boolean {
    const clip = this.selectedMidiClip;
    if (!clip || this.clipboardMidiNotes.length === 0) return false;
    this.pushHistory();
    const minStart = Math.min(...this.clipboardMidiNotes.map((n) => n.startBeat));
    const relPlayheadBeat = Math.max(
      0,
      (this.positionSeconds - clip.startTime) / this.beatDurationSeconds,
    );
    const targetStart = this.snapEnabled
      ? Math.round(relPlayheadBeat / Math.min(1, this.snapDivision)) *
        Math.min(1, this.snapDivision)
      : relPlayheadBeat;
    const offset = targetStart - minStart;

    const pasted: MidiNote[] = this.clipboardMidiNotes.map((n) => ({
      ...n,
      id: uid('note'),
      startBeat: Math.max(0, n.startBeat + offset),
    }));
    clip.notes = [...clip.notes, ...pasted];
    this.selectedMidiNoteIds = pasted.map((n) => n.id);
    this.showToast(`Pasted ${pasted.length} note${pasted.length === 1 ? '' : 's'}`);
    return true;
  }

  /** Transpose selected notes by delta semitones (ArrowUp/Down, Shift+Arrow = octave). */
  transposeSelectedMidiNotes(semitones: number): boolean {
    const clip = this.selectedMidiClip;
    if (!clip || this.selectedMidiNoteIds.length === 0) return false;
    this.pushHistory();
    const idSet = new Set(this.selectedMidiNoteIds);
    let previewPitch: number | null = null;
    for (const n of clip.notes) {
      if (!idSet.has(n.id)) continue;
      n.pitch = Math.max(0, Math.min(127, n.pitch + semitones));
      if (previewPitch === null) previewPitch = n.pitch;
    }
    if (previewPitch !== null) {
      void this.playLiveNoteOn(previewPitch, 0.75, clip.trackId);
      window.setTimeout(() => this.playLiveNoteOff(previewPitch!, clip.trackId), 110);
    }
    return true;
  }

  /** Nudge selected notes horizontally by deltaBeats (ArrowLeft/Right). */
  nudgeSelectedMidiNotes(deltaBeats: number): boolean {
    const clip = this.selectedMidiClip;
    if (!clip || this.selectedMidiNoteIds.length === 0) return false;
    this.pushHistory();
    const idSet = new Set(this.selectedMidiNoteIds);
    for (const n of clip.notes) {
      if (!idSet.has(n.id)) continue;
      n.startBeat = Math.max(0, Number((n.startBeat + deltaBeats).toFixed(3)));
    }
    return true;
  }

  /** Adjust duration of selected notes (Shift+ArrowLeft/Right). */
  resizeSelectedMidiNotes(deltaBeats: number): boolean {
    const clip = this.selectedMidiClip;
    if (!clip || this.selectedMidiNoteIds.length === 0) return false;
    this.pushHistory();
    const idSet = new Set(this.selectedMidiNoteIds);
    for (const n of clip.notes) {
      if (!idSet.has(n.id)) continue;
      n.durationBeats = Math.max(0.06, Number((n.durationBeats + deltaBeats).toFixed(3)));
    }
    return true;
  }

  /** Ableton '0' key: mute/unmute selected MIDI notes. */
  toggleSelectedMidiNotesMuted(): boolean {
    const clip = this.selectedMidiClip;
    if (!clip || this.selectedMidiNoteIds.length === 0) return false;
    this.pushHistory();
    const idSet = new Set(this.selectedMidiNoteIds);
    const sel = clip.notes.filter((n) => idSet.has(n.id));
    const anyActive = sel.some((n) => !n.muted);
    for (const n of sel) {
      n.muted = anyActive;
    }
    this.showToast(anyActive ? 'Muted selected notes' : 'Unmuted selected notes');
    return true;
  }

  /** Ableton Legato: stretch each selected note (or all notes) to meet the next note. */
  applyLegato(clipId?: string): void {
    const id = clipId ?? this.selectedMidiClipId;
    if (!id) return;
    const found = this.findMidiClip(id);
    if (!found || found.clip.notes.length < 2) return;
    this.pushHistory();
    const idSet = new Set(this.selectedMidiNoteIds);
    const targets =
      idSet.size > 0
        ? found.clip.notes.filter((n) => idSet.has(n.id))
        : [...found.clip.notes];
    targets.sort((a, b) => a.startBeat - b.startBeat);
    for (let i = 0; i < targets.length - 1; i++) {
      const next = targets.find((n, idx) => idx > i && n.startBeat > targets[i].startBeat + 0.01);
      if (next) {
        targets[i].durationBeats = Math.max(0.06, next.startBeat - targets[i].startBeat);
      }
    }
    this.showToast('Applied Legato');
  }

  /** Ableton :2 / *2 — scale timing & durations of selected (or all) notes. */
  scaleMidiNotesTime(factor: 0.5 | 2, clipId?: string): void {
    const id = clipId ?? this.selectedMidiClipId;
    if (!id) return;
    const found = this.findMidiClip(id);
    if (!found || found.clip.notes.length === 0) return;
    this.pushHistory();
    const idSet = new Set(this.selectedMidiNoteIds);
    const targets =
      idSet.size > 0
        ? found.clip.notes.filter((n) => idSet.has(n.id))
        : found.clip.notes;
    const anchor = Math.min(...targets.map((n) => n.startBeat));
    for (const n of targets) {
      n.startBeat = Number((anchor + (n.startBeat - anchor) * factor).toFixed(3));
      n.durationBeats = Math.max(0.06, Number((n.durationBeats * factor).toFixed(3)));
    }
    this.showToast(factor === 0.5 ? 'Halved note timing (:2)' : 'Doubled note timing (*2)');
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

  /** Drops a BPM-synced sample pack loop onto the selected Audio track (or creates one). */
  async addSampleLoopToTimeline(
    name: string,
    buffer: AudioBuffer,
    peaks: number[],
  ): Promise<void> {
    await audioEngine.ensureContext();
    let track =
      this.selectedTrack?.type === 'audio'
        ? this.selectedTrack
        : this.tracks.find((t) => t.type === 'audio');
    if (!track) {
      track = this.addTrack('audio', name);
    }

    this.pushHistory();
    const bufferId = uid('smp');
    audioEngine.registerBuffer(bufferId, buffer);

    const clip: AudioClip = {
      id: uid('clp'),
      trackId: track.id,
      name,
      bufferId,
      startTime: Math.max(0, this.snapTime(this.positionSeconds)),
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
      warpEnabled: true,
      peaks,
    };

    track.clips = [...track.clips, clip];
    this.selectClip(track.id, clip.id);
    this.showToast(`Added "${name}" to ${track.name}`);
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
        warpEnabled: true,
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
    // Allow extending beyond sourceDuration so clips loop seamlessly like Ableton!
    clip.duration = Math.max(0.08, newDuration);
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
    const audioIds = new Set(
      this.selectedClipIds.length > 0
        ? this.selectedClipIds
        : this.selectedClipId
          ? [this.selectedClipId]
          : [],
    );
    const midiIds = new Set(
      this.selectedMidiClipIds.length > 0
        ? this.selectedMidiClipIds
        : this.selectedMidiClipId
          ? [this.selectedMidiClipId]
          : [],
    );
    if (audioIds.size === 0 && midiIds.size === 0) return;
    this.pushHistory();
    for (const track of this.tracks) {
      if (audioIds.size > 0) {
        track.clips = track.clips.filter((c) => !audioIds.has(c.id));
      }
      if (midiIds.size > 0) {
        track.midiClips = track.midiClips.filter((c) => !midiIds.has(c.id));
      }
    }
    this.selectedClipId = null;
    this.selectedClipIds = [];
    this.selectedMidiClipId = null;
    this.selectedMidiClipIds = [];
    const total = audioIds.size + midiIds.size;
    this.showToast(total > 1 ? `Deleted ${total} clips` : 'Clip deleted');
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
          warpEnabled: true,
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
        color: '#c9a8ff',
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

  // Per-track height helpers (default 68px, clamped 40..220px)
  getTrackHeight(track: Track | undefined): number {
    if (!track) return 68;
    return Math.max(40, Math.min(220, Math.round(track.height ?? 68)));
  }

  getTrackTop(trackIdx: number): number {
    let top = 0;
    const vis = this.visibleTracks;
    for (let i = 0; i < trackIdx && i < vis.length; i++) {
      top += this.getTrackHeight(vis[i]);
    }
    return top;
  }

  getTotalTracksHeight(): number {
    let sum = 0;
    for (const t of this.visibleTracks) sum += this.getTrackHeight(t);
    return sum;
  }

  getTrackIndexAtY(contentY: number): number {
    const vis = this.visibleTracks;
    if (vis.length === 0) return -1;
    let y = 0;
    for (let i = 0; i < vis.length; i++) {
      const h = this.getTrackHeight(vis[i]);
      if (contentY < y + h) return i;
      y += h;
    }
    return vis.length - 1;
  }

  setTrackHeight(trackId: string, height: number): void {
    const track = this.tracks.find((t) => t.id === trackId);
    if (!track) return;
    track.height = Math.max(40, Math.min(220, Math.round(height)));
  }

  setAllTracksHeight(height: number): void {
    const clamped = Math.max(40, Math.min(220, Math.round(height)));
    for (const t of this.tracks) t.height = clamped;
  }

  fitTracksToWidth(): void {
    let maxEnd = 0;
    for (const t of this.tracks) {
      for (const c of t.clips) {
        if (c.startTime + c.duration > maxEnd) maxEnd = c.startTime + c.duration;
      }
      for (const mc of t.midiClips ?? []) {
        if (mc.startTime + mc.duration > maxEnd) maxEnd = mc.startTime + mc.duration;
      }
    }
    const targetSec = Math.max(8, maxEnd * 1.06);
    const availW = Math.max(240, this.timelineViewportWidth - 32);
    this.pixelsPerSecond = Math.max(12, Math.min(360, Math.round(availW / targetSec)));
    this.showToast('Fitted clips to width');
  }

  fitTracksToHeight(): void {
    const vis = this.visibleTracks;
    if (vis.length === 0) return;
    const availH = Math.max(160, this.timelineViewportHeight - 30); // minus ruler height
    const perTrack = Math.max(40, Math.min(220, Math.floor(availH / vis.length)));
    for (const t of vis) t.height = perTrack;
    this.scrollTop = 0;
    this.showToast(`Fitted ${vis.length} tracks to height`);
  }
}

export const project = new ProjectStore();
