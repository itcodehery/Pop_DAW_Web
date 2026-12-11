<script lang="ts">
  import { onMount } from 'svelte';
  import { project } from '../state/project.svelte';
  import { midiToNoteName, type MidiNote } from '../audio/types';

  const HIGHEST_PITCH = 84; // C6
  const LOWEST_PITCH = 36;  // C2
  const ROW_COUNT = HIGHEST_PITCH - LOWEST_PITCH + 1;
  const ROW_H = 20;
  const KEYS_W = 64;
  const RULER_H = 24;
  const EDGE_HIT_PX = 8;

  type NoteDrag =
    | null
    | {
        type: 'move';
        noteId: string;
        grabBeatOffset: number;
        lastPitch: number;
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
      };

  let wrapEl = $state<HTMLDivElement | null>(null);
  let canvasEl = $state<HTMLCanvasElement | null>(null);
  let width = $state(640);
  let height = $state(240);
  let pixelsPerBeat = $state(88);
  let scrollX = $state(0);
  let scrollY = $state((HIGHEST_PITCH - 72) * ROW_H);
  let drawMode = $state(true);
  let drag = $state<NoteDrag>(null);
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
  let selectedNote = $derived(
    activeClip?.notes.find((n) => n.id === project.selectedMidiNoteId) ?? null,
  );

  onMount(() => {
    if (!wrapEl) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        width = Math.max(240, Math.floor(entry.contentRect.width));
        height = Math.max(120, Math.floor(entry.contentRect.height));
      }
    });
    ro.observe(wrapEl);
    return () => ro.disconnect();
  });

  function isBlackKey(pitch: number): boolean {
    return [1, 3, 6, 8, 10].includes(pitch % 12);
  }

  function pitchToY(pitch: number): number {
    return Math.round(RULER_H + (HIGHEST_PITCH - pitch) * ROW_H - scrollY);
  }

  function yToPitch(y: number): number {
    const idx = Math.floor((y - RULER_H + scrollY) / ROW_H);
    return Math.max(LOWEST_PITCH, Math.min(HIGHEST_PITCH, HIGHEST_PITCH - idx));
  }

  /** Floor-snap so clicking inside a grid cell places the note IN that cell, never ahead. */
  function snapBeatFloor(beat: number, bypass: boolean): number {
    if (!project.snapEnabled || bypass) return Math.max(0, beat);
    const step = Math.min(1, project.snapDivision);
    return Math.max(0, Math.floor(beat / step) * step);
  }

  /** Nearest-snap for moving existing notes. */
  function snapBeatNearest(beat: number, bypass: boolean): number {
    if (!project.snapEnabled || bypass) return Math.max(0, beat);
    const step = Math.min(1, project.snapDivision);
    return Math.max(0, Math.round(beat / step) * step);
  }

  // Draw crisp HiDPI Piano Roll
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
    const clipBeats = Math.max(1, clip.duration / project.beatDurationSeconds);
    const trackColor = activeTrack?.color ?? '#7ab3ff';
    const liveNotes = project.activeLiveNotes;
    const selId = project.selectedMidiNoteId;
    const hovId = hoverNoteId;
    const hovPitch = hoverPitch;
    const activeDrag = drag;
    const playheadBeat =
      (project.positionSeconds - clip.startTime) / project.beatDurationSeconds;

    // 1. Background
    ctx.fillStyle = '#141417';
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.beginPath();
    ctx.rect(KEYS_W, RULER_H, width - KEYS_W, height - RULER_H);
    ctx.clip();

    // Row striping
    for (let p = LOWEST_PITCH; p <= HIGHEST_PITCH; p++) {
      const y = Math.round(RULER_H + (HIGHEST_PITCH - p) * ROW_H - sY);
      if (y + ROW_H < RULER_H || y > height) continue;

      if (hovPitch === p) {
        ctx.fillStyle = 'rgba(122, 179, 255, 0.06)';
        ctx.fillRect(KEYS_W, y, width - KEYS_W, ROW_H);
      } else if (isBlackKey(p)) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
        ctx.fillRect(KEYS_W, y, width - KEYS_W, ROW_H);
      } else if (p % 12 === 0) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.028)';
        ctx.fillRect(KEYS_W, y, width - KEYS_W, ROW_H);
      }

      ctx.strokeStyle =
        p % 12 === 0
          ? 'rgba(255, 255, 255, 0.09)'
          : 'rgba(255, 255, 255, 0.04)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(KEYS_W, y + ROW_H - 0.5);
      ctx.lineTo(width, y + ROW_H - 0.5);
      ctx.stroke();
    }

    // Clip boundary shade
    const clipEndX = Math.round(KEYS_W + clipBeats * ppb - sX);
    if (clipEndX < width) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
      ctx.fillRect(Math.max(KEYS_W, clipEndX), RULER_H, width - clipEndX, height - RULER_H);
    }

    // Vertical beat & gridlines
    const stepBeats = Math.min(0.5, project.snapDivision);
    const totalCols = Math.ceil((width - KEYS_W + sX) / (ppb * stepBeats));
    for (let c = 0; c <= totalCols; c++) {
      const beat = c * stepBeats;
      const x = Math.round(KEYS_W + beat * ppb - sX) + 0.5;
      if (x < KEYS_W) continue;
      const isBar = Math.abs(beat % project.timeSigNumerator) < 0.001;
      const isBeat = Math.abs(beat % 1) < 0.001;

      ctx.strokeStyle = isBar
        ? 'rgba(255, 255, 255, 0.14)'
        : isBeat
          ? 'rgba(255, 255, 255, 0.07)'
          : 'rgba(255, 255, 255, 0.025)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, RULER_H);
      ctx.lineTo(x, height);
      ctx.stroke();
    }

    // MIDI Notes
    for (const note of clip.notes) {
      const nx = Math.round(KEYS_W + note.startBeat * ppb - sX);
      const nw = Math.max(8, Math.round(note.durationBeats * ppb) - 1);
      const ny = pitchToY(note.pitch) + 2;
      const nh = ROW_H - 4;
      if (nx + nw < KEYS_W || nx > width || ny + nh < RULER_H || ny > height) continue;

      const isSel = note.id === selId;
      const isHov = note.id === hovId;
      const isDraggingThis = activeDrag && activeDrag.noteId === note.id;

      ctx.save();
      if (isDraggingThis) {
        ctx.shadowColor = 'rgba(122, 179, 255, 0.45)';
        ctx.shadowBlur = 10;
      }

      ctx.globalAlpha = isDraggingThis ? 1 : 0.55 + note.velocity * 0.45;
      ctx.fillStyle = trackColor;
      ctx.beginPath();
      ctx.roundRect(nx, ny, nw, nh, 4);
      ctx.fill();
      ctx.restore();

      // Border
      ctx.beginPath();
      ctx.roundRect(nx + 0.5, ny + 0.5, nw - 1, nh - 1, 4);
      ctx.strokeStyle = isSel
        ? '#ffffff'
        : isHov
          ? 'rgba(255, 255, 255, 0.7)'
          : 'rgba(0, 0, 0, 0.5)';
      ctx.lineWidth = isSel ? 1.5 : 1;
      ctx.stroke();

      // Visible edge resize grips when hovered or selected
      if ((isSel || isHov) && nw > 18) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.fillRect(nx + 2.5, ny + 4, 2, nh - 8);
        ctx.fillRect(nx + nw - 4.5, ny + 4, 2, nh - 8);
      }

      // Note name label
      if (nw > 28) {
        ctx.fillStyle = '#111113';
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.fillText(midiToNoteName(note.pitch), nx + 7, ny + nh - 4);
      }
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

    // 2. Crisp Vector Piano Keys (integer-aligned, realistic raised black keys)
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, RULER_H, KEYS_W, height - RULER_H);
    ctx.clip();

    // Base dark backing
    ctx.fillStyle = '#18181c';
    ctx.fillRect(0, RULER_H, KEYS_W, height - RULER_H);

    // Draw every key row cleanly
    for (let p = LOWEST_PITCH; p <= HIGHEST_PITCH; p++) {
      const y = Math.round(RULER_H + (HIGHEST_PITCH - p) * ROW_H - sY);
      if (y + ROW_H < RULER_H || y > height) continue;

      const black = isBlackKey(p);
      const lit = liveNotes.includes(p);
      const isHovRow = hovPitch === p;

      if (!black) {
        ctx.fillStyle = lit
          ? '#7ab3ff'
          : isHovRow
            ? '#f0f0f5'
            : '#e2e2ea';
        ctx.fillRect(0, y, KEYS_W - 2, ROW_H - 1);

        // Subtle separator line
        ctx.fillStyle = '#26262c';
        ctx.fillRect(0, y + ROW_H - 1, KEYS_W - 1, 1);

        if (p % 12 === 0) {
          ctx.fillStyle = lit ? '#111113' : '#27272d';
          ctx.font = '700 10px "JetBrains Mono", monospace';
          ctx.fillText(midiToNoteName(p), KEYS_W - 24, y + ROW_H - 6);
        }
      } else {
        // White backing behind right tip of black key row
        ctx.fillStyle = '#d4d4de';
        ctx.fillRect(0, y, KEYS_W - 2, ROW_H);

        // Raised rounded black key on left 64%
        const bkW = Math.round((KEYS_W - 2) * 0.64);
        ctx.fillStyle = lit ? '#7ab3ff' : isHovRow ? '#2c2c34' : '#1b1b20';
        ctx.beginPath();
        ctx.roundRect(0, y + 1, bkW, ROW_H - 2, [0, 3, 3, 0]);
        ctx.fill();

        // Subtle top bevel highlight
        ctx.fillStyle = lit ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.08)';
        ctx.fillRect(0, y + 1, bkW - 2, 1);
      }
    }

    // Clean vertical divider between keys and grid
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(KEYS_W - 1, RULER_H, 1, height - RULER_H);
    ctx.restore();

    // 3. Top Beat Ruler
    ctx.fillStyle = '#18181b';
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
        ctx.fillStyle = '#a1a1aa';
        ctx.font = '500 10px "JetBrains Mono", monospace';
        ctx.fillText(String(Math.floor(b / project.timeSigNumerator) + 1), x + 5, 16);
      }
    }

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.beginPath();
    ctx.moveTo(0, RULER_H - 0.5);
    ctx.lineTo(width, RULER_H - 0.5);
    ctx.stroke();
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

  function updateDragHud(note: MidiNote) {
    const nx = KEYS_W + note.startBeat * pixelsPerBeat - scrollX;
    const ny = pitchToY(note.pitch);
    dragHud = {
      x: Math.max(KEYS_W + 8, Math.min(width - 130, nx)),
      y: Math.max(RULER_H + 4, ny - 26),
      text: `${midiToNoteName(note.pitch)} · ${note.startBeat.toFixed(2)}b · ${note.durationBeats.toFixed(2)}b`,
    };
  }

  function handlePointerDown(e: PointerEvent) {
    if (!canvasEl || !activeClip || e.button !== 0) return;
    const rect = canvasEl.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    // Click on left piano keyboard -> audition live note
    if (x < KEYS_W && y > RULER_H) {
      const pitch = yToPitch(y);
      void project.playLiveNoteOn(pitch, 0.85, activeClip.trackId);
      const onUp = () => {
        project.playLiveNoteOff(pitch, activeClip.trackId);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointerup', onUp);
      return;
    }

    if (y <= RULER_H) return;

    const beat = Math.max(0, (x - KEYS_W + scrollX) / pixelsPerBeat);
    const hit = hitTestNote(x, y);

    if (hit) {
      project.selectedMidiNoteId = hit.note.id;
      project.pushHistory();
      if (hit.zone === 'right') {
        drag = {
          type: 'resizeRight',
          noteId: hit.note.id,
          noteStartBeat: hit.note.startBeat,
        };
        cursorStyle = 'ew-resize';
      } else if (hit.zone === 'left') {
        drag = {
          type: 'resizeLeft',
          noteId: hit.note.id,
          noteEndBeat: hit.note.startBeat + hit.note.durationBeats,
        };
        cursorStyle = 'ew-resize';
      } else {
        drag = {
          type: 'move',
          noteId: hit.note.id,
          grabBeatOffset: beat - hit.note.startBeat,
          lastPitch: hit.note.pitch,
        };
        cursorStyle = 'grabbing';
      }
      updateDragHud(hit.note);
      canvasEl.setPointerCapture(e.pointerId);
      return;
    }

    // Empty cell in Draw mode -> place note IN clicked cell (floor-snap) & allow immediate length stretch!
    if (drawMode) {
      const pitch = yToPitch(y);
      const startBeat = snapBeatFloor(beat, e.altKey);
      const defaultDur = Math.min(1, project.snapDivision);
      const created = project.addMidiNote(activeClip.id, pitch, startBeat, defaultDur, 0.85);
      if (created) {
        project.selectedMidiNoteId = created.id;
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
    } else {
      project.selectedMidiNoteId = null;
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

    const beat = Math.max(0, (x - KEYS_W + scrollX) / pixelsPerBeat);
    const pitch = yToPitch(y);
    const created = project.addMidiNote(
      activeClip.id,
      pitch,
      snapBeatFloor(beat, e.altKey),
      Math.min(1, project.snapDivision),
      0.85,
    );
    if (created) {
      project.selectedMidiNoteId = created.id;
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
        cursorStyle = 'default';
        return;
      }
      const hit = hitTestNote(x, y);
      hoverNoteId = hit?.note.id ?? null;
      if (hit) {
        cursorStyle = hit.zone === 'body' ? 'grab' : 'ew-resize';
      } else {
        cursorStyle = drawMode ? 'crosshair' : 'default';
      }
      return;
    }

    const beat = Math.max(0, (x - KEYS_W + scrollX) / pixelsPerBeat);

    if (drag.type === 'move') {
      const nextPitch = yToPitch(y);
      const nextStart = snapBeatNearest(beat - drag.grabBeatOffset, e.altKey);
      project.updateMidiNote(activeClip.id, drag.noteId, {
        pitch: nextPitch,
        startBeat: nextStart,
      });
      const updated = activeClip.notes.find((n) => n.id === drag!.noteId);
      if (updated) updateDragHud(updated);
      if (nextPitch !== drag.lastPitch) {
        drag.lastPitch = nextPitch;
        void project.playLiveNoteOn(nextPitch, 0.75, activeClip.trackId);
        window.setTimeout(() => project.playLiveNoteOff(nextPitch, activeClip.trackId), 110);
      }
    } else if (drag.type === 'resizeRight' || drag.type === 'drawStretch') {
      // Smooth free-length resizing by default; hold Shift to snap length to grid
      const targetEnd = e.shiftKey ? snapBeatNearest(beat, false) : beat;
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
      cursorStyle = drawMode ? 'crosshair' : 'default';
      try {
        canvasEl.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
  }

  function handleWheel(e: WheelEvent) {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      pixelsPerBeat = Math.max(36, Math.min(220, pixelsPerBeat + (e.deltaY < 0 ? 12 : -12)));
    } else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      scrollX = Math.max(0, scrollX + (e.shiftKey ? e.deltaY : e.deltaX));
    } else {
      const maxScrollY = Math.max(0, ROW_COUNT * ROW_H - (height - RULER_H));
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
      <span class="note-count mono">{activeClip.notes.length} notes</span>
      <span class="hint-text">Click+drag to draw · Drag edges for free length · Right-click or Del to remove</span>

      <div class="tb-spacer"></div>

      <button
        class="tb-pill"
        class:active={drawMode}
        onclick={() => (drawMode = !drawMode)}
        title="Draw Mode: click empty grid to place & stretch notes"
      >
        Draw
      </button>
      <button
        class="tb-pill"
        class:active={project.snapEnabled}
        onclick={() => (project.snapEnabled = !project.snapEnabled)}
        title="Snap note start to grid (Alt bypasses)"
      >
        Snap: {project.snapEnabled ? project.gridLabel : 'Off'}
      </button>
      <button
        class="tb-pill"
        onclick={() => project.quantizeMidiClip(activeClip.id)}
        title="Quantize all notes to grid (Ctrl+U)"
      >
        Quantize
      </button>

      {#if selectedNote}
        <div class="vel-control">
          <span class="vel-lbl">Vel</span>
          <input
            type="range"
            min="0.1"
            max="1"
            step="0.02"
            value={selectedNote.velocity}
            oninput={(e) =>
              project.updateMidiNote(activeClip.id, selectedNote.id, {
                velocity: Number((e.target as HTMLInputElement).value),
              })}
          />
          <span class="vel-val mono">{Math.round(selectedNote.velocity * 127)}</span>
          <button
            class="del-note-btn"
            onclick={() => project.deleteMidiNote(activeClip.id, selectedNote.id)}
            title="Delete Selected Note (Del)"
          >
            Delete
          </button>
        </div>
      {/if}
    </div>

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

  .roll-toolbar {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }

  .clip-label {
    font-size: 12px;
    font-weight: 600;
    color: var(--text-primary);
  }

  .note-count {
    font-size: 11px;
    color: var(--text-muted);
  }

  .hint-text {
    font-size: 11px;
    color: var(--text-muted);
    margin-left: 6px;
  }

  .tb-spacer {
    flex: 1;
  }

  .tb-pill {
    height: 24px;
    padding: 0 9px;
    border-radius: var(--radius-xs);
    background: var(--bg-input);
    border: 1px solid var(--border-subtle);
    font-size: 11px;
    color: var(--text-secondary);
  }

  .tb-pill:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .tb-pill.active {
    background: var(--accent-blue-soft);
    border-color: rgba(122, 179, 255, 0.4);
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
    width: 68px;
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

  .drag-hud {
    position: absolute;
    background: #f4f4f6;
    color: #111113;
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
