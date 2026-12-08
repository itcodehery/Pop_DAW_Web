import { audioEngine } from '../audio/AudioEngine';
import { generateStarterDemo } from '../audio/DemoGenerator';
import {
  extractWaveformPeaks,
  type AudioClip,
  type BottomPanelTab,
  type ProjectSnapshot,
  type SidebarTab,
  type TimelineTool,
  type Track,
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
      name: 'Track 1',
      type: 'audio',
      color: TRACK_COLORS[0],
      mute: false,
      solo: false,
      armed: false,
      volumeDb: 0,
      pan: 0,
      level: 0,
      clips: [],
    },
    {
      id: uid('trk'),
      name: 'Track 2',
      type: 'instrument',
      color: TRACK_COLORS[1],
      mute: false,
      solo: false,
      armed: false,
      volumeDb: 0,
      pan: 0,
      level: 0,
      clips: [],
    },
    {
      id: uid('trk'),
      name: 'Track 3',
      type: 'drums',
      color: TRACK_COLORS[3],
      mute: false,
      solo: false,
      armed: false,
      volumeDb: 0,
      pan: 0,
      level: 0,
      clips: [],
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
  addTrack(type: TrackType = 'audio', customName?: string): Track {
    this.pushHistory();
    const index = this.tracks.length + 1;
    const defaultLabel =
      type === 'drums'
        ? `Drums ${index}`
        : type === 'instrument'
          ? `Synth ${index}`
          : `Audio ${index}`;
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
    if (clipId && this.sidebarOpen) {
      this.sidebarTab = 'inspector';
    }
  }

  // --- Clips ---
  async importAudioFile(
    file: File,
    targetTrackId?: string,
    startTime = 0,
  ): Promise<void> {
    try {
      const { bufferId, buffer } = await audioEngine.decodeAudioFile(file);
      const track =
        (targetTrackId && this.tracks.find((t) => t.id === targetTrackId)) ||
        this.selectedTrack ||
        this.tracks[0];
      if (!track) return;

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
        speed: 1,
        fadeIn: 0,
        fadeOut: 0,
        reversed: false,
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

  updateSelectedClip(patch: Partial<AudioClip>): void {
    const clip = this.selectedClip;
    if (!clip) return;
    Object.assign(clip, patch);
    if (patch.speed !== undefined) {
      const speed = Math.max(0.25, Math.min(4.0, patch.speed));
      clip.speed = speed;
      clip.duration = Math.max(0.1, (clip.sourceDuration - clip.offset) / speed);
    }
  }

  deleteSelectedClip(): void {
    if (!this.selectedClipId) return;
    this.pushHistory();
    for (const track of this.tracks) {
      const idx = track.clips.findIndex((c) => c.id === this.selectedClipId);
      if (idx !== -1) {
        track.clips = track.clips.filter((c) => c.id !== this.selectedClipId);
        this.selectedClipId = null;
        this.showToast('Clip deleted');
        return;
      }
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
          speed: 1,
          fadeIn: 0,
          fadeOut: 0,
          reversed: false,
          peaks: stem.peaks,
        };
        return {
          id: trackId,
          name: stem.trackName,
          type: stem.trackType,
          color: stem.color,
          mute: false,
          solo: false,
          armed: false,
          volumeDb: 0,
          pan: 0,
          level: 0,
          clips: [clip],
        };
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
