<script lang="ts">
  import { onMount } from 'svelte';
  import { project } from '../state/project.svelte';
  import { DRUM_PADS, midiToNoteName, type MidiNote } from '../audio/types';
  import { isPitchInScale, NOTE_ROOTS, SCALES } from '../audio/scales';
  import CustomSelect from './ui/CustomSelect.svelte';
  import NumberField from './ui/NumberField.svelte';

  const snapOptions = [
    { value: 'off', label: 'Snap: Off' },
    { value: '4', label: '1 Bar' },
    { value: '2', label: '1/2' },
    { value: '1', label: '1/4' },
    { value: '0.5', label: '1/8' },
    { value: '0.25', label: '1/16' },
    { value: '0.125', label: '1/32' },
  ];

  const HIGHEST_PITCH = 108; // C8
  const LOWEST_PITCH = 12;   // C0
  const ROW_H = 20;
  const KEYS_W = 64;
  const RULER_H = 24;
  const EDGE_HIT_PX = 8;
  const VEL_LANE_H = 66;

  type NoteDrag =
    | null
    | {
        type: 'scrubPlayhead';
      }
    | {
        type: 'pan';
        startX: number;
        startY: number;
        startScrollX: number;
        startScrollY: number;
      }
    | {
        type: 'moveGroup';
        anchorNoteId: string;
        anchorStartBeat: number;
        anchorStartPitch: number;
        grabBeatOffset: number;
        lastDeltaPitch: number;
        initialPositions: Map<string, { startBeat: number; pitch: number }>;
      }
    | {
        type: 'resizeRight';
        noteId: string;
        noteStartBeat: number;
      }
    | {
        type: 'resizeLeft';
        noteId: string;
        noteEndBeat: number;
      }
    | {
        type: 'drawStretch';
        noteId: string;
        startBeat: number;
      }
    | {
        type: 'marquee';
        startX: number;
        startY: number;
        curX: number;
        curY: number;
        additive: boolean;
        baseSelection: string[];
      };

  const drumMap = new Map(DRUM_PADS.map((p) => [p.pitch, p.short]));

  let wrapEl = $state<HTMLDivElement | null>(null);
  let canvasEl = $state<HTMLCanvasElement | null>(null);
  let velCanvasEl = $state<HTMLCanvasElement | null>(null);
  let width = $state(640);
  let height = $state(240);
  let pixelsPerBeat = $state(88);
  let scrollX = $state(0);
  let scrollY = $state((HIGHEST_PITCH - 72) * ROW_H);
  let foldEnabled = $state(false);
  let showVelocityLane = $state(true);
  let showInspector = $state(true);
  let intervalSt = $state(7); // Default fifth (+7 st)
  let drag = $state<NoteDrag>(null);
  let velDragging = $state(false);
  let hoverNoteId = $state<string | null>(null);
  let hoverPitch = $state<number | null>(null);
  let cursorStyle = $state('crosshair');
  let dragHud = $state<{ x: number; y: number; text: string } | null>(null);

  let activeClip = $derived(project.selectedMidiClip);
  let activeTrack = $derived(
    activeClip
      ? project.tracks.find((t) => t.id === activeClip.trackId) ?? null
      : project.selectedTrack,
  );
  let isDrumTrack = $derived(activeTrack?.type === 'drums');

  // Visible pitch rows (all 49 pitches normally, or folded to only used pitches!)
  let visiblePitches = $derived.by<number[]>(() => {
    if (foldEnabled && activeClip && activeClip.notes.length > 0) {
      const unique = Array.from(new Set(activeClip.notes.map((n) => n.pitch))).sort(
        (a, b) => b - a,
      );
      return unique;
    }
    const all: number[] = [];
    for (let p = HIGHEST_PITCH; p >= LOWEST_PITCH; p--) {
      all.push(p);
    }
    return all;
  });

  let selectedNotes = $derived(
    activeClip
      ? activeClip.notes.filter((n) => project.selectedMidiNoteIds.includes(n.id))
      : [],
  );

  let avgSelectedVel = $derived(
    selectedNotes.length > 0
      ? selectedNotes.reduce((sum, n) => sum + n.velocity, 0) / selectedNotes.length
      : 0.85,
  );

  let clipLengthBeats = $derived(
    activeClip
      ? Math.round((activeClip.duration / project.beatDurationSeconds) * 100) / 100
      : 4,
  );

  let clipLoopBeats = $derived(
    activeClip ? Math.round((activeClip.loopLengthBeats ?? clipLengthBeats) * 100) / 100 : 4,
  );

  let notePitchRange = $derived.by(() => {
    if (!activeClip || activeClip.notes.length === 0) return '—';
    const target = selectedNotes.length > 0 ? selectedNotes : activeClip.notes;
    const minP = Math.min(...target.map((n) => n.pitch));
    const maxP = Math.max(...target.map((n) => n.pitch));
    return minP === maxP ? midiToNoteName(minP) : `${midiToNoteName(minP)} – ${midiToNoteName(maxP)}`;
  });

  onMount(() => {
    if (!wrapEl) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        width = Math.max(240, Math.floor(entry.contentRect.width));
        height = Math.max(110, Math.floor(entry.contentRect.height));
      }
    });
    ro.observe(wrapEl);
    return () => ro.disconnect();
  });

  function isBlackKey(pitch: number): boolean {
    return [1, 3, 6, 8, 10].includes(pitch % 12);
  }

  function pitchToRowIdx(pitch: number): number {
    return visiblePitches.indexOf(pitch);
  }

  function pitchToY(pitch: number): number {
    const idx = pitchToRowIdx(pitch);
    if (idx === -1) return -999;
    return Math.round(RULER_H + idx * ROW_H - scrollY);
  }

  function yToPitch(y: number): number {
    const idx = Math.floor((y - RULER_H + scrollY) / ROW_H);
    const clamped = Math.max(0, Math.min(visiblePitches.length - 1, idx));
    return visiblePitches[clamped] ?? 60;
  }

  function snapBeatFloor(beat: number, bypass: boolean): number {
    if (!project.snapEnabled || bypass) return Math.max(0, beat);
    const step = Math.min(1, project.snapDivision);
    return Math.max(0, Math.floor(beat / step) * step);
  }

  function snapBeatNearest(beat: number, bypass: boolean): number {
    if (!project.snapEnabled || bypass) return Math.max(0, beat);
    const step = Math.min(1, project.snapDivision);
    return Math.max(0, Math.round(beat / step) * step);
  }

  // Draw Main Piano Roll Canvas
  $effect(() => {
    const canvas = canvasEl;
    const clip = activeClip;
    if (!canvas || !clip) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.max(1, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const ppb = pixelsPerBeat;
    const sX = scrollX;
    const sY = scrollY;
    const rows = visiblePitches;
    const clipBeats = Math.max(
      0.5,
      clip.loopLengthBeats ?? clip.duration / project.beatDurationSeconds,
    );
    const trackColor = activeTrack?.color ?? '#a5c0ff';
    const liveNotes = project.activeLiveNotes;
    const selSet = new Set(project.selectedMidiNoteIds);
    const hovId = hoverNoteId;
    const hovPitch = hoverPitch;
    const activeDrag = drag;
    const sRoot = project.scaleRoot;
    const sId = project.scaleId;
    const showScale = project.scaleHighlightEnabled && !isDrumTrack;
    const playheadBeat =
      (project.positionSeconds - clip.startTime) / project.beatDurationSeconds;

    // 1. Background
    ctx.fillStyle = '#17151d';
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.beginPath();
    ctx.rect(KEYS_W, RULER_H, width - KEYS_W, height - RULER_H);
    ctx.clip();

    // Row striping + Musical Key/Scale highlighting
    for (let idx = 0; idx < rows.length; idx++) {
      const p = rows[idx];
      const y = Math.round(RULER_H + idx * ROW_H - sY);
      if (y + ROW_H < RULER_H || y > height) continue;

      const inScale = showScale && isPitchInScale(p, sRoot, sId);
      const isRoot = showScale && ((p - sRoot) % 12 + 12) % 12 === 0;

      if (hovPitch === p) {
        ctx.fillStyle = 'rgba(165, 192, 255, 0.1)';
        ctx.fillRect(KEYS_W, y, width - KEYS_W, ROW_H);
      } else if (isRoot) {
        ctx.fillStyle = 'rgba(201, 168, 255, 0.13)';
        ctx.fillRect(KEYS_W, y, width - KEYS_W, ROW_H);
      } else if (inScale) {
        ctx.fillStyle = 'rgba(165, 192, 255, 0.055)';
        ctx.fillRect(KEYS_W, y, width - KEYS_W, ROW_H);
      } else if (showScale) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
        ctx.fillRect(KEYS_W, y, width - KEYS_W, ROW_H);
      } else if (isBlackKey(p)) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
        ctx.fillRect(KEYS_W, y, width - KEYS_W, ROW_H);
      } else if (p % 12 === 0) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.028)';
        ctx.fillRect(KEYS_W, y, width - KEYS_W, ROW_H);
      }

      ctx.strokeStyle = isRoot
        ? 'rgba(201, 168, 255, 0.28)'
        : p % 12 === 0
          ? 'rgba(255, 255, 255, 0.09)'
          : 'rgba(255, 255, 255, 0.04)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(KEYS_W, y + ROW_H - 0.5);
      ctx.lineTo(width, y + ROW_H - 0.5);
      ctx.stroke();
    }

    // Clip boundary shade + crisp dashed end line & hint
    const clipEndX = Math.round(KEYS_W + clipBeats * ppb - sX);
    if (clipEndX < width) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.44)';
      ctx.fillRect(Math.max(KEYS_W, clipEndX), RULER_H, width - clipEndX, height - RULER_H);
      if (clipEndX >= KEYS_W) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(clipEndX + 0.5, RULER_H);
        ctx.lineTo(clipEndX + 0.5, height);
        ctx.stroke();
        ctx.setLineDash([]);

        if (width - clipEndX > 90) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
          ctx.font = '600 10px "IBM Plex Mono", monospace';
          ctx.fillText('END · increase Length', clipEndX + 10, RULER_H + 18);
        }
      }
    }

    // Vertical gridlines honoring selected snap level (down to 1/16 & 1/32)
    const stepBeats = project.snapEnabled ? Math.min(1, project.snapDivision) : 0.25;
    const stepPx = stepBeats * ppb;
    const drawStep = stepPx >= 10 ? stepBeats : stepBeats * 2;
    const totalCols = Math.ceil((width - KEYS_W + sX) / (ppb * drawStep));
    for (let c = 0; c <= totalCols; c++) {
      const beat = c * drawStep;
      const x = Math.round(KEYS_W + beat * ppb - sX) + 0.5;
      if (x < KEYS_W) continue;
      const isBar = Math.abs(beat % project.timeSigNumerator) < 0.001;
      const isBeat = Math.abs(beat % 1) < 0.001;

      ctx.strokeStyle = isBar
        ? 'rgba(255, 255, 255, 0.15)'
        : isBeat
          ? 'rgba(255, 255, 255, 0.075)'
          : 'rgba(255, 255, 255, 0.028)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, RULER_H);
      ctx.lineTo(x, height);
      ctx.stroke();
    }

    // MIDI Notes
    for (const note of clip.notes) {
      const nyBase = pitchToY(note.pitch);
      if (nyBase === -999) continue;
      const nx = Math.round(KEYS_W + note.startBeat * ppb - sX);
      const nw = Math.max(8, Math.round(note.durationBeats * ppb) - 1);
      const ny = nyBase + 2;
      const nh = ROW_H - 4;
      if (nx + nw < KEYS_W || nx > width || ny + nh < RULER_H || ny > height) continue;

      const isSel = selSet.has(note.id);
      const isHov = note.id === hovId;
      const isMuted = Boolean(note.muted);
      const isDraggingThis =
        activeDrag &&
        ((activeDrag.type === 'moveGroup' && selSet.has(note.id)) ||
          (activeDrag.type !== 'moveGroup' &&
            activeDrag.type !== 'marquee' &&
            activeDrag.noteId === note.id));

      ctx.save();
      if (isDraggingThis) {
        ctx.shadowColor = 'rgba(165, 192, 255, 0.45)';
        ctx.shadowBlur = 10;
      }

      ctx.globalAlpha = isMuted ? 0.25 : isDraggingThis ? 1 : 0.42 + note.velocity * 0.58;
      ctx.fillStyle = trackColor;
      ctx.beginPath();
      ctx.roundRect(nx, ny, nw, nh, 4);
      ctx.fill();
      ctx.restore();

      // Border
      ctx.beginPath();
      ctx.roundRect(nx + 0.5, ny + 0.5, nw - 1, nh - 1, 4);
      if (isMuted) ctx.setLineDash([3, 2]);
      ctx.strokeStyle = isSel
        ? '#ffffff'
        : isHov
          ? 'rgba(255, 255, 255, 0.72)'
          : 'rgba(0, 0, 0, 0.5)';
      ctx.lineWidth = isSel ? 1.5 : 1;
      ctx.stroke();
      ctx.setLineDash([]);

      // Edge resize grips
      if ((isSel || isHov) && nw > 18) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.fillRect(nx + 2.5, ny + 4, 2, nh - 8);
        ctx.fillRect(nx + nw - 4.5, ny + 4, 2, nh - 8);
      }

      // Note name
      if (nw > 28) {
        ctx.fillStyle = isMuted ? '#b9b0cc' : '#1e1b26';
        ctx.font = '600 10px "JetBrains Mono", monospace';
        const lbl = isDrumTrack
          ? (drumMap.get(note.pitch) ?? midiToNoteName(note.pitch))
          : midiToNoteName(note.pitch);
        ctx.fillText(lbl, nx + 7, ny + nh - 4);
      }
    }

    // Marquee selection box
    if (activeDrag && activeDrag.type === 'marquee') {
      const mx = Math.min(activeDrag.startX, activeDrag.curX);
      const my = Math.min(activeDrag.startY, activeDrag.curY);
      const mw = Math.abs(activeDrag.curX - activeDrag.startX);
      const mh = Math.abs(activeDrag.curY - activeDrag.startY);
      ctx.fillStyle = 'rgba(165, 192, 255, 0.14)';
      ctx.fillRect(mx, my, mw, mh);
      ctx.strokeStyle = '#a5c0ff';
      ctx.lineWidth = 1;
      ctx.strokeRect(mx + 0.5, my + 0.5, mw, mh);
    }

    // Playhead
    if (playheadBeat >= 0 && playheadBeat <= clipBeats + 2) {
      const px = Math.round(KEYS_W + playheadBeat * ppb - sX) + 0.5;
      if (px >= KEYS_W && px <= width) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(px, RULER_H);
        ctx.lineTo(px, height);
        ctx.stroke();
      }
    }

    ctx.restore();

    // 2. Crisp Vector Piano Keys (or Drum Pad Labels)
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, RULER_H, KEYS_W, height - RULER_H);
    ctx.clip();

    ctx.fillStyle = '#1e1b26';
    ctx.fillRect(0, RULER_H, KEYS_W, height - RULER_H);

    for (let idx = 0; idx < rows.length; idx++) {
      const p = rows[idx];
      const y = Math.round(RULER_H + idx * ROW_H - sY);
      if (y + ROW_H < RULER_H || y > height) continue;

      const black = isBlackKey(p);
      const lit = liveNotes.includes(p);
      const isHovRow = hovPitch === p;
      const drumLbl = isDrumTrack ? drumMap.get(p) : undefined;
      const inScale = showScale && isPitchInScale(p, sRoot, sId);
      const isRoot = showScale && ((p - sRoot) % 12 + 12) % 12 === 0;

      if (drumLbl) {
        ctx.fillStyle = lit ? '#a5c0ff' : isHovRow ? '#393348' : '#2b2637';
        ctx.fillRect(0, y, KEYS_W - 2, ROW_H - 1);
        ctx.fillStyle = lit ? '#1e1b26' : '#f6f1fb';
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.fillText(drumLbl, 8, y + ROW_H - 6);
        ctx.fillStyle = '#857d9a';
        ctx.font = '500 9px "JetBrains Mono", monospace';
        ctx.fillText(midiToNoteName(p), KEYS_W - 24, y + ROW_H - 6);
      } else if (!black) {
        ctx.fillStyle = lit ? '#a5c0ff' : isHovRow ? '#f8f4fc' : isRoot ? '#e8d7ff' : '#efe9f6';
        ctx.fillRect(0, y, KEYS_W - 2, ROW_H - 1);
        ctx.fillStyle = '#2a2536';
        ctx.fillRect(0, y + ROW_H - 1, KEYS_W - 1, 1);

        if (isRoot) {
          ctx.fillStyle = '#c9a8ff';
          ctx.fillRect(KEYS_W - 7, y + 6, 4, 8);
        } else if (inScale) {
          ctx.fillStyle = 'rgba(165, 192, 255, 0.85)';
          ctx.beginPath();
          ctx.arc(KEYS_W - 5, y + ROW_H / 2, 2, 0, Math.PI * 2);
          ctx.fill();
        }

        if (p % 12 === 0 || foldEnabled || isRoot) {
          ctx.fillStyle = lit ? '#1e1b26' : '#302b3d';
          ctx.font = '700 9.5px "JetBrains Mono", monospace';
          ctx.fillText(midiToNoteName(p), 5, y + ROW_H - 6);
        }
      } else {
        ctx.fillStyle = '#ddd5eb';
        ctx.fillRect(0, y, KEYS_W - 2, ROW_H);
        const bkW = Math.round((KEYS_W - 2) * 0.64);
        ctx.fillStyle = lit ? '#a5c0ff' : isHovRow ? '#393348' : isRoot ? '#4f3b6e' : '#1f1c28';
        ctx.beginPath();
        ctx.roundRect(0, y + 1, bkW, ROW_H - 2, [0, 3, 3, 0]);
        ctx.fill();
        ctx.fillStyle = lit ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.08)';
        ctx.fillRect(0, y + 1, bkW - 2, 1);
        if (isRoot || inScale) {
          ctx.fillStyle = isRoot ? '#c9a8ff' : 'rgba(165, 192, 255, 0.85)';
          ctx.beginPath();
          ctx.arc(bkW - 6, y + ROW_H / 2, 2, 0, Math.PI * 2);
          ctx.fill();
        }
        if (foldEnabled) {
          ctx.fillStyle = '#ddd5eb';
          ctx.font = '600 9px "JetBrains Mono", monospace';
          ctx.fillText(midiToNoteName(p), 5, y + ROW_H - 6);
        }
      }
    }

    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(KEYS_W - 1, RULER_H, 1, height - RULER_H);
    ctx.restore();

    // 3. Top Beat Ruler
    ctx.fillStyle = '#1e1b26';
    ctx.fillRect(0, 0, width, RULER_H);

    const maxBeats = Math.ceil((width - KEYS_W + sX) / ppb);
    for (let b = 0; b <= maxBeats; b++) {
      const x = Math.round(KEYS_W + b * ppb - sX) + 0.5;
      if (x < KEYS_W) continue;
      const isBar = b % project.timeSigNumerator === 0;
      ctx.strokeStyle = isBar ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.08)';
      ctx.beginPath();
      ctx.moveTo(x, isBar ? 5 : 14);
      ctx.lineTo(x, RULER_H);
      ctx.stroke();

      if (isBar) {
        ctx.fillStyle = '#b9b0cc';
        ctx.font = '500 10px "JetBrains Mono", monospace';
        ctx.fillText(String(Math.floor(b / project.timeSigNumerator) + 1), x + 5, 16);
      }
    }

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.beginPath();
    ctx.moveTo(0, RULER_H - 0.5);
    ctx.lineTo(width, RULER_H - 0.5);
    ctx.stroke();

    // Playhead cap handle in the Piano Roll ruler (draggable!)
    if (playheadBeat >= -0.5 && playheadBeat <= clipBeats + 4) {
      const px = Math.round(KEYS_W + playheadBeat * ppb - sX) + 0.5;
      if (px >= KEYS_W - 6 && px <= width + 6) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.roundRect(px - 5, RULER_H - 12, 10, 11, 3);
        ctx.fill();
      }
    }
  });

  // Draw Interactive Velocity Lollipop Lane
  $effect(() => {
    const canvas = velCanvasEl;
    const clip = activeClip;
    if (!canvas || !clip || !showVelocityLane) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.max(1, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(VEL_LANE_H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const ppb = pixelsPerBeat;
    const sX = scrollX;
    const trackColor = activeTrack?.color ?? '#a5c0ff';
    const selSet = new Set(project.selectedMidiNoteIds);

    ctx.fillStyle = '#17151d';
    ctx.fillRect(0, 0, width, VEL_LANE_H);

    // Left label box
    ctx.fillStyle = '#1e1b26';
    ctx.fillRect(0, 0, KEYS_W, VEL_LANE_H);
    ctx.fillStyle = '#857d9a';
    ctx.font = '600 9px "JetBrains Mono", monospace';
    ctx.fillText('VEL', 10, 16);
    ctx.fillText('127', 38, 16);
    ctx.fillText('0', 48, VEL_LANE_H - 6);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(KEYS_W - 1, 0, 1, VEL_LANE_H);

    // Subtle mid reference line
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.beginPath();
    ctx.moveTo(KEYS_W, VEL_LANE_H * 0.5);
    ctx.lineTo(width, VEL_LANE_H * 0.5);
    ctx.stroke();

    // Velocity stalks & lollipop heads
    ctx.save();
    ctx.beginPath();
    ctx.rect(KEYS_W, 0, width - KEYS_W, VEL_LANE_H);
    ctx.clip();

    for (const note of clip.notes) {
      const x = Math.round(KEYS_W + note.startBeat * ppb - sX) + 4;
      if (x < KEYS_W - 8 || x > width + 8) continue;
      const isSel = selSet.has(note.id);
      const topY = Math.round(8 + (1 - note.velocity) * (VEL_LANE_H - 14));

      ctx.strokeStyle = isSel ? '#ffffff' : trackColor;
      ctx.globalAlpha = note.muted ? 0.22 : isSel ? 1 : 0.65;
      ctx.lineWidth = isSel ? 2.5 : 2;
      ctx.beginPath();
      ctx.moveTo(x, VEL_LANE_H - 4);
      ctx.lineTo(x, topY);
      ctx.stroke();

      ctx.fillStyle = isSel ? '#ffffff' : trackColor;
      ctx.beginPath();
      ctx.arc(x, topY, isSel ? 4.2 : 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  });

  function hitTestNote(
    x: number,
    y: number,
  ): { note: MidiNote; zone: 'left' | 'right' | 'body' } | null {
    if (!activeClip || x < KEYS_W || y < RULER_H) return null;
    const pitch = yToPitch(y);
    for (let i = activeClip.notes.length - 1; i >= 0; i--) {
      const n = activeClip.notes[i];
      if (n.pitch !== pitch) continue;
      const nx = KEYS_W + n.startBeat * pixelsPerBeat - scrollX;
      const nw = Math.max(8, n.durationBeats * pixelsPerBeat);
      if (x >= nx - 2 && x <= nx + nw + 3) {
        if (nw > 16 && nx + nw - x <= EDGE_HIT_PX) {
          return { note: n, zone: 'right' };
        }
        if (nw > 16 && x - nx <= EDGE_HIT_PX) {
          return { note: n, zone: 'left' };
        }
        return { note: n, zone: 'body' };
      }
    }
    return null;
  }

  function updateDragHud(note: MidiNote, extra = '') {
    const nx = KEYS_W + note.startBeat * pixelsPerBeat - scrollX;
    const ny = pitchToY(note.pitch);
    dragHud = {
      x: Math.max(KEYS_W + 8, Math.min(width - 150, nx)),
      y: Math.max(RULER_H + 4, ny - 26),
      text: `${midiToNoteName(note.pitch)} · ${note.startBeat.toFixed(2)}b · ${note.durationBeats.toFixed(2)}b${extra}`,
    };
  }

  function handlePointerDown(e: PointerEvent) {
    if (!canvasEl || !activeClip) return;
    const rect = canvasEl.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (e.button === 1) {
      e.preventDefault();
      drag = {
        type: 'pan',
        startX: x,
        startY: y,
        startScrollX: scrollX,
        startScrollY: scrollY,
      };
      cursorStyle = 'grabbing';
      canvasEl.setPointerCapture(e.pointerId);
      return;
    }
    if (e.button !== 0) return;

    // Click on left piano keyboard -> audition + select all notes on that pitch (Ableton QoL)
    if (x < KEYS_W && y > RULER_H) {
      const pitch = yToPitch(y);
      const rowNotes = activeClip.notes.filter((n) => n.pitch === pitch).map((n) => n.id);
      if (rowNotes.length > 0) {
        if (e.ctrlKey || e.metaKey || e.shiftKey) {
          project.selectedMidiNoteIds = Array.from(
            new Set([...project.selectedMidiNoteIds, ...rowNotes]),
          );
        } else {
          project.selectedMidiNoteIds = rowNotes;
        }
      }
      void project.playLiveNoteOn(pitch, 0.85, activeClip.trackId);
      const onUp = () => {
        project.playLiveNoteOff(pitch, activeClip.trackId);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointerup', onUp);
      return;
    }

    // Click/drag in top beat ruler -> move timeline playhead directly!
    if (y <= RULER_H && x >= KEYS_W) {
      const rawBeat = Math.max(0, (x - KEYS_W + scrollX) / pixelsPerBeat);
      const targetBeat = snapBeatNearest(rawBeat, e.altKey);
      project.seek(activeClip.startTime + targetBeat * project.beatDurationSeconds);
      drag = { type: 'scrubPlayhead' };
      cursorStyle = 'ew-resize';
      canvasEl.setPointerCapture(e.pointerId);
      return;
    }

    if (y <= RULER_H) return;

    const beat = Math.max(0, (x - KEYS_W + scrollX) / pixelsPerBeat);
    const hit = hitTestNote(x, y);

    if (hit) {
      const isMultiMod = e.ctrlKey || e.metaKey || e.shiftKey;
      const alreadySelected = project.selectedMidiNoteIds.includes(hit.note.id);

      // Ctrl/Shift+Click toggles note in multi-selection
      if (isMultiMod) {
        if (alreadySelected) {
          project.selectedMidiNoteIds = project.selectedMidiNoteIds.filter(
            (id) => id !== hit.note.id,
          );
          return;
        } else {
          project.selectedMidiNoteIds = [...project.selectedMidiNoteIds, hit.note.id];
        }
      } else if (!alreadySelected) {
        project.selectedMidiNoteIds = [hit.note.id];
      }

      if (hit.zone === 'right') {
        project.pushHistory();
        drag = {
          type: 'resizeRight',
          noteId: hit.note.id,
          noteStartBeat: hit.note.startBeat,
        };
        cursorStyle = 'ew-resize';
        updateDragHud(hit.note);
      } else if (hit.zone === 'left') {
        project.pushHistory();
        drag = {
          type: 'resizeLeft',
          noteId: hit.note.id,
          noteEndBeat: hit.note.startBeat + hit.note.durationBeats,
        };
        cursorStyle = 'ew-resize';
        updateDragHud(hit.note);
      } else {
        // Alt+Drag duplicates the entire selection on the fly!
        let anchorNote = hit.note;
        if (e.altKey) {
          const dupes = project.duplicateMidiNotes(
            activeClip.id,
            project.selectedMidiNoteIds,
            0,
          );
          const match = dupes.find(
            (d) => d.pitch === hit.note.pitch && Math.abs(d.startBeat - hit.note.startBeat) < 0.001,
          );
          if (match) anchorNote = match;
        } else {
          project.pushHistory();
        }

        const initialPositions = new Map<string, { startBeat: number; pitch: number }>();
        for (const n of activeClip.notes) {
          if (project.selectedMidiNoteIds.includes(n.id)) {
            initialPositions.set(n.id, { startBeat: n.startBeat, pitch: n.pitch });
          }
        }

        drag = {
          type: 'moveGroup',
          anchorNoteId: anchorNote.id,
          anchorStartBeat: anchorNote.startBeat,
          anchorStartPitch: anchorNote.pitch,
          grabBeatOffset: beat - anchorNote.startBeat,
          lastDeltaPitch: 0,
          initialPositions,
        };
        cursorStyle = e.altKey ? 'copy' : 'grabbing';
        updateDragHud(
          anchorNote,
          initialPositions.size > 1 ? ` (${initialPositions.size} notes)` : '',
        );
      }

      canvasEl.setPointerCapture(e.pointerId);
      return;
    }

    // Empty grid: Ctrl+Drag OR Select mode => Marquee Box Selection!
    if (!project.pianoRollDrawMode || e.ctrlKey || e.metaKey || e.shiftKey) {
      const additive = e.ctrlKey || e.metaKey || e.shiftKey;
      if (!additive) {
        project.selectedMidiNoteIds = [];
      }
      drag = {
        type: 'marquee',
        startX: x,
        startY: y,
        curX: x,
        curY: y,
        additive,
        baseSelection: additive ? [...project.selectedMidiNoteIds] : [],
      };
      cursorStyle = 'crosshair';
      canvasEl.setPointerCapture(e.pointerId);
      return;
    }

    // Empty grid in Draw mode -> place note IN clicked cell (floor-snap) & stretch length
    const maxEditableBeats = Math.max(
      0.25,
      activeClip.loopLengthBeats ?? activeClip.duration / project.beatDurationSeconds,
    );
    const pitch = yToPitch(y);
    const startBeat = snapBeatFloor(beat, e.altKey);
    if (startBeat >= maxEditableBeats - 0.001) {
      project.showToast(
        `Clip ends at ${maxEditableBeats} beats — increase Length or Loop first`,
      );
      return;
    }
    const defaultDur = Math.min(
      Math.min(1, project.snapDivision),
      Math.max(0.06, maxEditableBeats - startBeat),
    );
    const created = project.addMidiNote(activeClip.id, pitch, startBeat, defaultDur, 0.85);
    if (created) {
      project.selectedMidiNoteIds = [created.id];
      drag = {
        type: 'drawStretch',
        noteId: created.id,
        startBeat,
      };
      cursorStyle = 'ew-resize';
      updateDragHud(created);
      canvasEl.setPointerCapture(e.pointerId);
      void project.playLiveNoteOn(pitch, 0.8, activeClip.trackId);
      window.setTimeout(() => project.playLiveNoteOff(pitch, activeClip.trackId), 150);
    }
  }

  function handleDblClick(e: MouseEvent) {
    if (!canvasEl || !activeClip) return;
    const rect = canvasEl.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (x < KEYS_W || y <= RULER_H) return;

    const hit = hitTestNote(x, y);
    if (hit) {
      project.deleteMidiNote(activeClip.id, hit.note.id);
      return;
    }

    const maxEditableBeats = Math.max(
      0.25,
      activeClip.loopLengthBeats ?? activeClip.duration / project.beatDurationSeconds,
    );
    const beat = Math.max(0, (x - KEYS_W + scrollX) / pixelsPerBeat);
    const pitch = yToPitch(y);
    const startBeat = snapBeatFloor(beat, e.altKey);
    if (startBeat >= maxEditableBeats - 0.001) {
      project.showToast(
        `Clip ends at ${maxEditableBeats} beats — increase Length or Loop first`,
      );
      return;
    }
    const dur = Math.min(
      Math.min(1, project.snapDivision),
      Math.max(0.06, maxEditableBeats - startBeat),
    );
    const created = project.addMidiNote(
      activeClip.id,
      pitch,
      startBeat,
      dur,
      0.85,
    );
    if (created) {
      project.selectedMidiNoteIds = [created.id];
      void project.playLiveNoteOn(pitch, 0.8, activeClip.trackId);
      window.setTimeout(() => project.playLiveNoteOff(pitch, activeClip.trackId), 140);
    }
  }

  function handleContextMenu(e: MouseEvent) {
    e.preventDefault();
    if (!canvasEl || !activeClip) return;
    const rect = canvasEl.getBoundingClientRect();
    const hit = hitTestNote(e.clientX - rect.left, e.clientY - rect.top);
    if (hit) {
      project.deleteMidiNote(activeClip.id, hit.note.id);
    }
  }

  function handlePointerMove(e: PointerEvent) {
    if (!canvasEl || !activeClip) return;
    const rect = canvasEl.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (!drag) {
      hoverPitch = y > RULER_H ? yToPitch(y) : null;
      if (x < KEYS_W && y > RULER_H) {
        hoverNoteId = null;
        cursorStyle = 'pointer';
        return;
      }
      if (y <= RULER_H) {
        hoverNoteId = null;
        cursorStyle = x >= KEYS_W ? 'pointer' : 'default';
        return;
      }
      const hit = hitTestNote(x, y);
      hoverNoteId = hit?.note.id ?? null;
      if (hit) {
        cursorStyle =
          hit.zone === 'body' ? (e.altKey ? 'copy' : 'grab') : 'ew-resize';
      } else {
        cursorStyle = project.pianoRollDrawMode && !e.ctrlKey ? 'crosshair' : 'default';
      }
      return;
    }

    const beat = Math.max(0, (x - KEYS_W + scrollX) / pixelsPerBeat);

    if (drag.type === 'pan') {
      cursorStyle = 'grabbing';
      scrollX = Math.max(0, drag.startScrollX - (x - drag.startX));
      const maxScrollY = Math.max(0, visiblePitches.length * ROW_H - (height - RULER_H));
      scrollY = Math.max(0, Math.min(maxScrollY, drag.startScrollY - (y - drag.startY)));
      return;
    }

    if (drag.type === 'scrubPlayhead') {
      const targetBeat = snapBeatNearest(beat, e.altKey);
      project.seek(activeClip.startTime + targetBeat * project.beatDurationSeconds);
      return;
    }

    if (drag.type === 'marquee') {
      drag.curX = x;
      drag.curY = y;
      const minX = Math.min(drag.startX, drag.curX);
      const maxX = Math.max(drag.startX, drag.curX);
      const minY = Math.min(drag.startY, drag.curY);
      const maxY = Math.max(drag.startY, drag.curY);

      const inside: string[] = [];
      for (const n of activeClip.notes) {
        const nx = KEYS_W + n.startBeat * pixelsPerBeat - scrollX;
        const nw = Math.max(8, n.durationBeats * pixelsPerBeat);
        const ny = pitchToY(n.pitch);
        if (nx + nw >= minX && nx <= maxX && ny + ROW_H >= minY && ny <= maxY) {
          inside.push(n.id);
        }
      }
      project.selectedMidiNoteIds = drag.additive
        ? Array.from(new Set([...drag.baseSelection, ...inside]))
        : inside;
      return;
    }

    if (drag.type === 'moveGroup') {
      const maxEditableBeats = Math.max(
        0.25,
        activeClip.loopLengthBeats ?? activeClip.duration / project.beatDurationSeconds,
      );
      const nextPitch = yToPitch(y);
      const targetAnchorBeat = snapBeatNearest(beat - drag.grabBeatOffset, e.shiftKey);
      const deltaBeat = targetAnchorBeat - drag.anchorStartBeat;
      const deltaPitch = nextPitch - drag.anchorStartPitch;

      for (const [noteId, initPos] of drag.initialPositions.entries()) {
        const noteObj = activeClip.notes.find((n) => n.id === noteId);
        const maxStart = Math.max(0, maxEditableBeats - (noteObj?.durationBeats ?? 0.25));
        project.updateMidiNote(activeClip.id, noteId, {
          startBeat: Math.max(
            0,
            Math.min(maxStart, Number((initPos.startBeat + deltaBeat).toFixed(3))),
          ),
          pitch: Math.max(0, Math.min(127, initPos.pitch + deltaPitch)),
        });
      }

      const anchor = activeClip.notes.find((n) => n.id === drag!.anchorNoteId);
      if (anchor) {
        updateDragHud(
          anchor,
          drag.initialPositions.size > 1 ? ` (${drag.initialPositions.size} notes)` : '',
        );
      }

      if (deltaPitch !== drag.lastDeltaPitch) {
        drag.lastDeltaPitch = deltaPitch;
        void project.playLiveNoteOn(nextPitch, 0.75, activeClip.trackId);
        window.setTimeout(() => project.playLiveNoteOff(nextPitch, activeClip.trackId), 100);
      }
    } else if (drag.type === 'resizeRight' || drag.type === 'drawStretch') {
      const maxEditableBeats = Math.max(
        0.25,
        activeClip.loopLengthBeats ?? activeClip.duration / project.beatDurationSeconds,
      );
      const targetEnd = Math.min(
        maxEditableBeats,
        e.shiftKey ? snapBeatNearest(beat, false) : beat,
      );
      const startB = drag.type === 'resizeRight' ? drag.noteStartBeat : drag.startBeat;
      const dur = Math.max(0.06, Number((targetEnd - startB).toFixed(3)));
      if (drag.type === 'resizeRight' || targetEnd - startB > 0.08) {
        project.updateMidiNote(activeClip.id, drag.noteId, { durationBeats: dur });
        const updated = activeClip.notes.find((n) => n.id === drag!.noteId);
        if (updated) updateDragHud(updated);
      }
    } else if (drag.type === 'resizeLeft') {
      const targetStart = e.shiftKey ? snapBeatNearest(beat, false) : beat;
      const clampedStart = Math.max(0, Math.min(drag.noteEndBeat - 0.06, targetStart));
      const newDur = Math.max(0.06, Number((drag.noteEndBeat - clampedStart).toFixed(3)));
      project.updateMidiNote(activeClip.id, drag.noteId, {
        startBeat: Number(clampedStart.toFixed(3)),
        durationBeats: newDur,
      });
      const updated = activeClip.notes.find((n) => n.id === drag!.noteId);
      if (updated) updateDragHud(updated);
    }
  }

  function handlePointerUp(e: PointerEvent) {
    if (drag && canvasEl) {
      drag = null;
      dragHud = null;
      cursorStyle = project.pianoRollDrawMode ? 'crosshair' : 'default';
      try {
        canvasEl.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
  }

  // Velocity Lane pointer sculpting (controls individual notes' velocity!)
  function applyVelocityAtPointer(e: PointerEvent) {
    if (!velCanvasEl || !activeClip) return;
    const rect = velCanvasEl.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (x < KEYS_W) return;

    const vel = Math.max(0.06, Math.min(1, 1 - (y - 6) / (VEL_LANE_H - 12)));

    // Find closest note stalk within 14px horizontally (prefer selected notes if any overlap)
    let bestNote: MidiNote | null = null;
    let bestDist = 14;
    const selSet = new Set(project.selectedMidiNoteIds);

    for (const n of activeClip.notes) {
      const nx = KEYS_W + n.startBeat * pixelsPerBeat - scrollX + 4;
      const dist = Math.abs(x - nx);
      if (dist <= bestDist) {
        if (!bestNote || dist < bestDist || (selSet.has(n.id) && !selSet.has(bestNote.id))) {
          bestDist = dist;
          bestNote = n;
        }
      }
    }

    if (bestNote) {
      project.updateMidiNote(activeClip.id, bestNote.id, {
        velocity: Number(vel.toFixed(3)),
      });
      if (!selSet.has(bestNote.id)) {
        project.selectedMidiNoteIds = [bestNote.id];
      }
    }
  }

  function handleVelDown(e: PointerEvent) {
    if (e.button !== 0 || !velCanvasEl) return;
    project.pushHistory();
    velDragging = true;
    velCanvasEl.setPointerCapture(e.pointerId);
    applyVelocityAtPointer(e);
  }

  function handleVelMove(e: PointerEvent) {
    if (!velDragging) return;
    applyVelocityAtPointer(e);
  }

  function handleVelUp(e: PointerEvent) {
    if (!velDragging || !velCanvasEl) return;
    velDragging = false;
    try {
      velCanvasEl.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  }

  function setSelectedVelocity(vel: number) {
    if (!activeClip) return;
    for (const id of project.selectedMidiNoteIds) {
      project.updateMidiNote(activeClip.id, id, { velocity: vel });
    }
  }

  function handleWheel(e: WheelEvent) {
    e.preventDefault();
    if (e.altKey && activeClip && canvasEl) {
      const rect = canvasEl.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const hit = hitTestNote(x, y);
      if (hit) {
        const delta = e.deltaY < 0 ? 0.06 : -0.06;
        const targets =
          project.selectedMidiNoteIds.includes(hit.note.id) &&
          project.selectedMidiNoteIds.length > 1
            ? activeClip.notes.filter((n) => project.selectedMidiNoteIds.includes(n.id))
            : [hit.note];
        for (const n of targets) {
          const nextVel = Math.max(0.05, Math.min(1, Number((n.velocity + delta).toFixed(3))));
          project.updateMidiNote(activeClip.id, n.id, { velocity: nextVel });
        }
        const midiVal = Math.round(
          Math.max(0.05, Math.min(1, hit.note.velocity + delta)) * 127,
        );
        project.showToast(`Velocity: ${midiVal}`);
      }
      return;
    }
    if (e.ctrlKey || e.metaKey) {
      pixelsPerBeat = Math.max(36, Math.min(220, pixelsPerBeat + (e.deltaY < 0 ? 12 : -12)));
    } else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      scrollX = Math.max(0, scrollX + (e.shiftKey ? e.deltaY : e.deltaX));
    } else {
      const maxScrollY = Math.max(0, visiblePitches.length * ROW_H - (height - RULER_H));
      scrollY = Math.max(0, Math.min(maxScrollY, scrollY + e.deltaY));
    }
  }
</script>

{#if !activeClip}
  <div class="empty-roll">
    <p>No MIDI clip selected. Right-click or double-click an Instrument/Drum lane to create one.</p>
    <button class="create-btn" onclick={() => project.createMidiClip()}>
      + Create MIDI Clip (Ctrl+Shift+M)
    </button>
  </div>
{:else}
  <div class="roll-shell">
    <div class="roll-toolbar">
      <span class="clip-label">{activeClip.name}</span>
      <span class="note-count mono">
        {selectedNotes.length > 0
          ? `${selectedNotes.length}/${activeClip.notes.length} sel`
          : `${activeClip.notes.length} notes`}
      </span>

      <div class="tb-group">
        <button
          class="tb-pill"
          class:active={showInspector}
          onclick={() => (showInspector = !showInspector)}
          title="Toggle Clip & Scale Inspector"
        >
          Clip
        </button>
        <button
          class="tb-pill"
          class:active={project.pianoRollDrawMode}
          onclick={() => (project.pianoRollDrawMode = !project.pianoRollDrawMode)}
          title="Draw Mode (B) — Hold Ctrl to box-select or multi-select"
        >
          Draw
        </button>
        <button
          class="tb-pill"
          class:active={foldEnabled}
          onclick={() => {
            foldEnabled = !foldEnabled;
            scrollY = 0;
          }}
          title="Fold: show only rows that contain notes"
        >
          Fold
        </button>
        <button
          class="tb-pill"
          class:active={showVelocityLane}
          onclick={() => (showVelocityLane = !showVelocityLane)}
          title="Show/Hide Individual Note Velocity Lane"
        >
          Vel
        </button>
      </div>

      <div class="tb-group">
        <button
          class="tb-pill"
          onclick={() => project.quantizeMidiClip(activeClip.id)}
          title="Quantize to Grid (Ctrl+U)"
        >
          Quantize
        </button>
        <button
          class="tb-pill"
          onclick={() => project.applyLegato(activeClip.id)}
          title="Legato: stretch notes to meet next note"
        >
          Legato
        </button>
        <button
          class="tb-pill mono"
          onclick={() => project.scaleMidiNotesTime(0.5, activeClip.id)}
          title="Half Time (:2)"
        >
          :2
        </button>
        <button
          class="tb-pill mono"
          onclick={() => project.scaleMidiNotesTime(2, activeClip.id)}
          title="Double Time (*2)"
        >
          *2
        </button>
      </div>

      <div class="tb-spacer"></div>

      <div class="snap-select-wrap">
        <CustomSelect
          value={project.snapEnabled ? String(project.snapDivision) : 'off'}
          options={snapOptions}
          compact
          onchange={(v) => {
            if (v === 'off') {
              project.snapEnabled = false;
            } else {
              project.snapEnabled = true;
              project.snapDivision = Number(v);
            }
          }}
        />
      </div>

      {#if selectedNotes.length > 0}
        <div class="vel-control">
          <span class="vel-lbl">Vel</span>
          <input
            type="range"
            min="0.06"
            max="1"
            step="0.02"
            value={avgSelectedVel}
            oninput={(e) => setSelectedVelocity(Number((e.target as HTMLInputElement).value))}
          />
          <span class="vel-val mono">{Math.round(avgSelectedVel * 127)}</span>
          <button
            class="del-note-btn"
            onclick={() => project.deleteSelectedMidiNotes()}
            title="Delete Selected Notes (Del)"
          >
            Del
          </button>
        </div>
      {/if}
    </div>

    <div class="roll-body">
      {#if showInspector}
        <aside class="midi-inspector">
          <!-- Clip section (Image 1) -->
          <div class="mi-sec">
            <div class="mi-head">Clip</div>
            <div class="mi-field-row">
              <span class="mi-lbl">Length</span>
              <NumberField
                value={clipLengthBeats}
                min={0.5}
                max={128}
                step={1}
                decimals={1}
                unit="b"
                compact
                title="Total clip length in beats"
                onchange={(v) => project.setMidiClipLengthBeats(activeClip.id, v)}
              />
            </div>
            <div class="mi-btn-row cols-3">
              <button
                class="mi-btn mono"
                onclick={() => project.setMidiClipLengthBeats(activeClip.id, Math.max(1, clipLengthBeats - project.timeSigNumerator))}
                title="Shorten clip by 1 bar"
              >
                -1B
              </button>
              <button
                class="mi-btn mono"
                onclick={() => project.setMidiClipLengthBeats(activeClip.id, clipLengthBeats + project.timeSigNumerator)}
                title="Extend clip by 1 bar (loops)"
              >
                +1B
              </button>
              <button
                class="mi-btn mono"
                onclick={() => project.setMidiClipLengthBeats(activeClip.id, clipLengthBeats * 2)}
                title="Double clip length (loops)"
              >
                x2
              </button>
            </div>
            <div class="mi-field-row">
              <span class="mi-lbl">Loop</span>
              <NumberField
                value={clipLoopBeats}
                min={0.5}
                max={128}
                step={1}
                decimals={1}
                unit="b"
                compact
                title="Single loop cycle length in beats"
                onchange={(v) => project.setMidiClipLoopLengthBeats(activeClip.id, v)}
              />
            </div>
            <button
              class="mi-btn full"
              onclick={() => project.duplicateMidiClip(activeClip.id)}
              title="Duplicate MIDI clip (Ctrl+D)"
            >
              Duplicate Clip
            </button>
          </div>

          <!-- Global Scale readout (controlled in bottom app bar) -->
          <div class="mi-sec">
            <div class="mi-head">
              <span>Scale</span>
              <span class="mi-global-tag mono">
                {project.scaleHighlightEnabled
                  ? `${NOTE_ROOTS[project.scaleRoot]} ${SCALES.find((s) => s.id === project.scaleId)?.label ?? ''}`
                  : 'Off'}
              </span>
            </div>
          </div>

          <!-- Pitch & Time section (Image 1) -->
          <div class="mi-sec">
            <div class="mi-head">Pitch & Time</div>
            <div class="mi-range mono">{notePitchRange}</div>
            <button
              class="mi-btn full accent"
              onclick={() => project.fitNotesToScale(activeClip.id)}
              title="Snap selected or all notes into the active Key & Scale"
            >
              Fit to Scale
            </button>
            <div class="mi-btn-row cols-2">
              <button
                class="mi-btn"
                onclick={() => project.invertMidiNotes(activeClip.id)}
                title="Mirror note pitches vertically"
              >
                Invert
              </button>
              <button
                class="mi-btn"
                onclick={() => project.reverseMidiNotes(activeClip.id)}
                title="Reverse note pattern horizontally"
              >
                Rev
              </button>
            </div>
            <div class="mi-interval-row">
              <NumberField
                value={intervalSt}
                min={-24}
                max={24}
                step={1}
                unit="st"
                compact
                title="Harmony interval in semitones"
                onchange={(v) => (intervalSt = v)}
              />
              <button
                class="mi-btn"
                onclick={() => project.addIntervalToNotes(intervalSt, activeClip.id)}
                title="Stack a copy of selected/all notes by this interval"
              >
                + Int
              </button>
            </div>
          </div>
        </aside>
      {/if}

      <div class="roll-main">
        <div class="roll-canvas-wrap" bind:this={wrapEl}>
          <canvas
            bind:this={canvasEl}
            class="roll-canvas"
            style:cursor={cursorStyle}
            onpointerdown={handlePointerDown}
            onpointermove={handlePointerMove}
            onpointerup={handlePointerUp}
            onpointerleave={() => {
              if (!drag) {
                hoverNoteId = null;
                hoverPitch = null;
              }
            }}
            ondblclick={handleDblClick}
            oncontextmenu={handleContextMenu}
            onwheel={handleWheel}
          ></canvas>

          {#if dragHud}
            <div
              class="drag-hud mono"
              style:left={`${dragHud.x}px`}
              style:top={`${dragHud.y}px`}
            >
              {dragHud.text}
            </div>
          {/if}
        </div>

        {#if showVelocityLane}
          <div class="vel-lane-wrap">
            <canvas
              bind:this={velCanvasEl}
              class="vel-canvas"
              onpointerdown={handleVelDown}
              onpointermove={handleVelMove}
              onpointerup={handleVelUp}
            ></canvas>
          </div>
        {/if}
      </div>
    </div>
  </div>
{/if}

<style>
  .empty-roll {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    color: var(--text-muted);
    font-size: 12px;
  }

  .create-btn {
    height: 32px;
    padding: 0 14px;
    border-radius: var(--radius-sm);
    background: var(--accent-blue);
    color: var(--text-inverse);
    font-size: 12px;
    font-weight: 600;
  }

  .roll-shell {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .roll-body {
    flex: 1;
    min-height: 0;
    display: flex;
    gap: 8px;
  }

  .midi-inspector {
    width: 196px;
    flex-shrink: 0;
    background: var(--bg-panel);
    border-radius: var(--radius-sm);
    padding: 8px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    overflow-y: auto;
  }

  .mi-sec {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding-bottom: 8px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.05);
  }

  .mi-sec:last-child {
    border-bottom: none;
    padding-bottom: 0;
  }

  .mi-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-family: var(--font-display);
    font-size: 13.5px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--text-secondary);
  }

  .mi-global-tag {
    font-family: var(--font-mono);
    font-size: 9.5px;
    font-weight: 600;
    color: var(--accent-purple);
    text-transform: none;
    letter-spacing: 0;
  }

  .mi-toggle {
    font-family: var(--font-mono);
    font-size: 9px;
    font-weight: 700;
    padding: 2px 6px;
    border-radius: 999px;
    background: var(--bg-input);
    color: var(--text-muted);
  }

  .mi-toggle.on {
    background: var(--accent-purple);
    color: var(--text-inverse);
  }

  .mi-field-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }

  .mi-field-row :global(.num-field) {
    width: 96px;
    height: 24px;
  }

  .mi-lbl {
    font-size: 10.5px;
    color: var(--text-muted);
  }

  .mi-btn-row {
    display: grid;
    gap: 4px;
  }

  .mi-btn-row.cols-3 {
    grid-template-columns: repeat(3, 1fr);
  }

  .mi-btn-row.cols-2 {
    grid-template-columns: 1fr 1fr;
  }

  .mi-btn {
    height: 24px;
    padding: 0 7px;
    border-radius: 6px;
    background: var(--bg-input);
    font-size: 10.5px;
    font-weight: 600;
    color: var(--text-secondary);
  }

  .mi-btn:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .mi-btn.full {
    width: 100%;
  }

  .mi-btn.accent {
    background: rgba(201, 168, 255, 0.18);
    color: var(--accent-purple);
  }

  .mi-btn.accent:hover {
    background: var(--accent-purple);
    color: var(--text-inverse);
  }

  .mi-scale-row {
    display: flex;
    gap: 4px;
  }

  .root-sel {
    width: 58px;
    flex-shrink: 0;
  }

  .scale-sel {
    flex: 1;
    min-width: 0;
  }

  .mi-scale-row :global(.select-trigger) {
    height: 24px !important;
    font-size: 10.5px !important;
    padding: 0 6px !important;
  }

  .mi-range {
    background: var(--bg-root);
    color: var(--accent-amber);
    font-size: 11px;
    font-weight: 600;
    text-align: center;
    padding: 5px 6px;
    border-radius: 6px;
  }

  .mi-interval-row {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 4px;
  }

  .mi-interval-row :global(.num-field) {
    height: 24px;
  }

  .roll-main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .roll-toolbar {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
    flex-wrap: wrap;
    overflow: visible;
    position: relative;
    z-index: 25;
  }

  .clip-label {
    font-size: 12px;
    font-weight: 600;
    color: var(--text-primary);
    white-space: nowrap;
  }

  .note-count {
    font-size: 11px;
    color: var(--text-muted);
    white-space: nowrap;
  }

  .tb-group {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding-left: 8px;
    border-left: 1px solid var(--border-subtle);
  }

  .tb-spacer {
    flex: 1;
  }

  .snap-select-wrap {
    width: 92px;
    flex-shrink: 0;
  }

  .tb-pill {
    height: 24px;
    padding: 0 8px;
    border-radius: var(--radius-xs);
    background: var(--bg-input);
    border: 1px solid var(--border-subtle);
    font-size: 11px;
    color: var(--text-secondary);
    white-space: nowrap;
  }

  .tb-pill:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .tb-pill.active {
    background: var(--accent-blue-soft);
    border-color: rgba(165, 192, 255, 0.4);
    color: var(--accent-blue);
  }

  .vel-control {
    display: flex;
    align-items: center;
    gap: 6px;
    padding-left: 8px;
    border-left: 1px solid var(--border-subtle);
  }

  .vel-lbl,
  .vel-val {
    font-size: 10px;
    color: var(--text-muted);
  }

  .vel-control input[type='range'] {
    width: 64px;
  }

  .del-note-btn {
    height: 22px;
    padding: 0 7px;
    border-radius: 4px;
    background: var(--accent-red-soft);
    color: var(--accent-red);
    font-size: 10px;
    font-weight: 600;
  }

  .del-note-btn:hover {
    background: var(--accent-red);
    color: #fff;
  }

  .roll-canvas-wrap {
    flex: 1;
    min-height: 0;
    position: relative;
    border-radius: var(--radius-sm);
    overflow: hidden;
    border: 1px solid var(--border-subtle);
  }

  .roll-canvas {
    display: block;
    width: 100%;
    height: 100%;
  }

  .vel-lane-wrap {
    height: 66px;
    flex-shrink: 0;
    border-radius: var(--radius-sm);
    overflow: hidden;
    border: 1px solid var(--border-subtle);
  }

  .vel-canvas {
    display: block;
    width: 100%;
    height: 100%;
    cursor: ns-resize;
  }

  .drag-hud {
    position: absolute;
    background: #f6f1fb;
    color: #1e1b26;
    font-size: 10px;
    font-weight: 600;
    padding: 3px 7px;
    border-radius: 5px;
    box-shadow: var(--shadow-popover);
    pointer-events: none;
    z-index: 15;
    white-space: nowrap;
  }
</style>
