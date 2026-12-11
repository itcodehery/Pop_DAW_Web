<script lang="ts">
  import { onMount } from 'svelte';
  import { project } from '../state/project.svelte';
  import type { AudioClip, MidiClip, Track } from '../audio/types';
  import Icons from './Icons.svelte';

  const RULER_HEIGHT = 30;
  const ROW_HEIGHT = 84;
  const CLIP_PAD_Y = 8;
  const EDGE_HIT_PX = 8;
  const FADE_HANDLE_R = 6;

  type DragMode =
    | null
    | { type: 'scrub' }
    | {
        type: 'moveClip';
        clipId: string;
        grabOffsetSec: number;
      }
    | {
        type: 'moveMidiClip';
        clipId: string;
        grabOffsetSec: number;
      }
    | {
        type: 'trimMidiRight';
        clipId: string;
        clipStart: number;
      }
    | {
        type: 'trimLeft';
        clipId: string;
      }
    | {
        type: 'trimRight';
        clipId: string;
        clipStart: number;
      }
    | {
        type: 'fadeIn';
        clipId: string;
        clipStart: number;
      }
    | {
        type: 'fadeOut';
        clipId: string;
        clipEnd: number;
      }
    | {
        type: 'loopStart';
      }
    | {
        type: 'loopEnd';
      }
    | {
        type: 'loopMove';
        grabOffsetSec: number;
        loopLength: number;
      };

  interface ContextMenuState {
    x: number;
    y: number;
    clipId: string | null;
    midiClipId: string | null;
    trackId: string | null;
    timeSec: number;
  }

  let containerEl = $state<HTMLDivElement | null>(null);
  let canvasEl = $state<HTMLCanvasElement | null>(null);
  let width = $state(800);
  let height = $state(500);
  let scrollLeft = $state(0);
  let cursorStyle = $state('default');
  let dragMode = $state<DragMode>(null);
  let hoverSplit = $state<{ trackIdx: number; sec: number } | null>(null);
  let hoverClipId = $state<string | null>(null);
  let fadeHud = $state<{ x: number; y: number; text: string } | null>(null);
  let isDragOver = $state(false);
  let contextMenu = $state<ContextMenuState | null>(null);

  onMount(() => {
    if (!containerEl) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        width = Math.max(120, Math.floor(entry.contentRect.width));
        height = Math.max(40, Math.floor(entry.contentRect.height));
      }
    });
    ro.observe(containerEl);

    const closeMenu = () => {
      if (contextMenu) contextMenu = null;
    };
    window.addEventListener('pointerdown', closeMenu);
    return () => {
      ro.disconnect();
      window.removeEventListener('pointerdown', closeMenu);
    };
  });

  // Reactive Canvas draw
  $effect(() => {
    const canvas = canvasEl;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const pps = project.pixelsPerSecond;
    const beatDur = project.beatDurationSeconds;
    const beatsPerBar = project.timeSigNumerator;
    const snapDiv = project.snapDivision;
    const tracks = project.tracks;
    const playheadSec = project.positionSeconds;
    const selectedTrackId = project.selectedTrackId;
    const selectedClipId = project.selectedClipId;
    const selectedMidiClipId = project.selectedMidiClipId;
    const hoveredClip = hoverClipId;
    const isLooping = project.isLooping;
    const loopStart = project.loopStart;
    const loopEnd = project.loopEnd;
    const sLeft = scrollLeft;
    const sTop = project.scrollTop;
    const splitPreview = hoverSplit;

    // 1. Background
    ctx.fillStyle = '#17151d';
    ctx.fillRect(0, 0, width, height);

    // 2. Track lanes & dividers
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, RULER_HEIGHT, width, height - RULER_HEIGHT);
    ctx.clip();

    tracks.forEach((track, i) => {
      const y = RULER_HEIGHT + i * ROW_HEIGHT - sTop;
      if (y + ROW_HEIGHT < RULER_HEIGHT || y > height) return;

      if (track.id === selectedTrackId) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.022)';
        ctx.fillRect(0, y, width, ROW_HEIGHT);
      }

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, y + ROW_HEIGHT + 0.5);
      ctx.lineTo(width, y + ROW_HEIGHT + 0.5);
      ctx.stroke();
    });

    // 3. Vertical Gridlines (Bars, Beats, and Subdivision when zoomed in)
    const startSec = sLeft / pps;
    const endSec = (sLeft + width) / pps;
    const gridSec = beatDur * Math.min(1, snapDiv);
    const gridPx = gridSec * pps;

    // Draw subdivision lines if >= 14px apart
    if (gridPx >= 14 && snapDiv < 1) {
      const firstSub = Math.max(0, Math.floor(startSec / gridSec));
      const lastSub = Math.ceil(endSec / gridSec);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.018)';
      ctx.lineWidth = 1;
      for (let s = firstSub; s <= lastSub; s++) {
        const x = Math.round(s * gridSec * pps - sLeft) + 0.5;
        ctx.beginPath();
        ctx.moveTo(x, RULER_HEIGHT);
        ctx.lineTo(x, height);
        ctx.stroke();
      }
    }

    const firstBeat = Math.max(0, Math.floor(startSec / beatDur));
    const lastBeat = Math.ceil(endSec / beatDur);
    for (let b = firstBeat; b <= lastBeat; b++) {
      const sec = b * beatDur;
      const x = Math.round(sec * pps - sLeft) + 0.5;
      const isBar = b % beatsPerBar === 0;

      ctx.strokeStyle = isBar
        ? 'rgba(255, 255, 255, 0.095)'
        : 'rgba(255, 255, 255, 0.036)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, RULER_HEIGHT);
      ctx.lineTo(x, height);
      ctx.stroke();
    }

    // 4. Audio Clips
    tracks.forEach((track, i) => {
      const laneY = RULER_HEIGHT + i * ROW_HEIGHT - sTop;
      if (laneY + ROW_HEIGHT < RULER_HEIGHT || laneY > height) return;

      for (const clip of track.clips) {
        const cx = clip.startTime * pps - sLeft;
        const cw = Math.max(14, clip.duration * pps);
        if (cx + cw < 0 || cx > width) continue;

        const cy = laneY + CLIP_PAD_Y;
        const ch = ROW_HEIGHT - CLIP_PAD_Y * 2;
        const isSelected = clip.id === selectedClipId;
        const isDisabled = clip.disabled;

        // Clip rounded body
        drawRoundedRect(ctx, cx, cy, cw, ch, 10);
        ctx.fillStyle = isDisabled
          ? 'rgba(24, 24, 28, 0.55)'
          : isSelected
            ? '#2b2637'
            : '#1f1c28';
        ctx.fill();

        ctx.save();
        drawRoundedRect(ctx, cx, cy, cw, ch, 10);
        ctx.clip();

        // Looped waveform rendering + Ableton loop-seam notches
        const peaks = clip.peaks;
        const speed = clip.speed || 1;
        const singleCycleDur = Math.max(
          0.05,
          (clip.sourceDuration - clip.offset) / speed,
        );
        if (peaks.length > 0 && clip.sourceDuration > 0) {
          const barSpacing = 4;
          const barWidth = 2;
          const innerPadX = 8;
          const usableW = Math.max(4, cw - innerPadX * 2);
          const barCount = Math.max(1, Math.floor(usableW / barSpacing));
          const midY = cy + ch / 2 + 5;
          const maxAmp = (ch - 26) / 2;

          ctx.fillStyle = isDisabled
            ? 'rgba(160, 160, 175, 0.22)'
            : isSelected
              ? 'rgba(245, 245, 248, 0.92)'
              : 'rgba(225, 225, 232, 0.58)';

          for (let k = 0; k < barCount; k++) {
            const localSec = ((innerPadX + k * barSpacing) / cw) * clip.duration;
            const secInCycle = localSec % singleCycleDur;
            const srcSec = clip.offset + secInCycle * speed;
            const rawNorm = Math.max(0, Math.min(1, srcSec / clip.sourceDuration));
            const srcNorm = clip.reversed ? 1 - rawNorm : rawNorm;
            const peakIdx = Math.max(
              0,
              Math.min(peaks.length - 1, Math.floor(srcNorm * (peaks.length - 1))),
            );
            const amp = Math.max(0.08, peaks[peakIdx] ?? 0.1);
            const bh = Math.max(3, amp * maxAmp * 2);
            const bx = cx + innerPadX + k * barSpacing;
            drawRoundedRect(ctx, bx, midY - bh / 2, barWidth, bh, 1);
            ctx.fill();
          }
        }

        // Draw subtle Ableton loop-seam notches when audio clip is extended past 1 cycle
        if (clip.duration > singleCycleDur + 0.02) {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
          ctx.lineWidth = 1;
          ctx.setLineDash([3, 3]);
          for (let t = singleCycleDur; t < clip.duration - 0.02; t += singleCycleDur) {
            const sx = Math.round(cx + t * pps) + 0.5;
            ctx.beginPath();
            ctx.moveTo(sx, cy);
            ctx.lineTo(sx, cy + ch);
            ctx.stroke();
          }
          ctx.setLineDash([]);
        }

        // Fade-in visual curve
        if (clip.fadeIn > 0.005) {
          const fw = Math.min(cw, clip.fadeIn * pps);
          ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + fw, cy);
          ctx.lineTo(cx, cy + ch);
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(cx, cy + ch);
          ctx.lineTo(cx + fw, cy);
          ctx.stroke();
        }

        // Fade-out visual curve
        if (clip.fadeOut > 0.005) {
          const fw = Math.min(cw, clip.fadeOut * pps);
          ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
          ctx.beginPath();
          ctx.moveTo(cx + cw, cy);
          ctx.lineTo(cx + cw - fw, cy);
          ctx.lineTo(cx + cw, cy + ch);
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(cx + cw - fw, cy);
          ctx.lineTo(cx + cw, cy + ch);
          ctx.stroke();
        }

        // Clip color dot & header text
        ctx.fillStyle = isDisabled ? '#6a6280' : track.color;
        ctx.beginPath();
        ctx.arc(cx + 12, cy + 12, 3, 0, Math.PI * 2);
        ctx.fill();

        const badges: string[] = [];
        if (clip.reversed) badges.push('REV');
        if (clip.pitchSemitones !== 0)
          badges.push(`${clip.pitchSemitones > 0 ? '+' : ''}${clip.pitchSemitones}st`);
        if (Math.abs(clip.speed - 1) > 0.01) badges.push(`${clip.speed.toFixed(1)}x`);
        if (isDisabled) badges.push('MUTED');

        const titleText =
          badges.length > 0 ? `${clip.name}  ·  ${badges.join(' ')}` : clip.name;

        ctx.fillStyle = isDisabled
          ? '#857d9a'
          : isSelected
            ? '#f6f1fb'
            : '#b9b0cc';
        ctx.font = '500 11px "DM Sans", sans-serif';
        ctx.fillText(titleText, cx + 20, cy + 16, Math.max(16, cw - 28));

        ctx.restore();

        // Clip outline
        drawRoundedRect(ctx, cx + 0.5, cy + 0.5, cw - 1, ch - 1, 10);
        ctx.strokeStyle = isSelected
          ? '#f6f1fb'
          : isDisabled
            ? 'rgba(255, 255, 255, 0.07)'
            : 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = isSelected ? 1.5 : 1;
        ctx.stroke();

        // Tactile Ableton-style Fade-In & Fade-Out corner markers (visible on hover, selection, or when fade > 0)
        const showFades =
          isSelected || hoveredClip === clip.id || clip.fadeIn > 0.005 || clip.fadeOut > 0.005;
        if (showFades && cw > 32) {
          const fiX = cx + Math.min(cw - 10, Math.max(8, clip.fadeIn * pps));
          const foX = cx + cw - Math.min(cw - 10, Math.max(8, clip.fadeOut * pps));
          const handleY = cy + 7;

          // Fade-In marker
          ctx.fillStyle = clip.fadeIn > 0.005 || isSelected ? '#ffffff' : 'rgba(255,255,255,0.65)';
          ctx.beginPath();
          ctx.roundRect(fiX - 4.5, handleY - 4.5, 9, 9, 2.5);
          ctx.fill();
          ctx.strokeStyle = '#17151d';
          ctx.lineWidth = 1;
          ctx.stroke();

          // Fade-Out marker
          ctx.fillStyle = clip.fadeOut > 0.005 || isSelected ? '#ffffff' : 'rgba(255,255,255,0.65)';
          ctx.beginPath();
          ctx.roundRect(foX - 4.5, handleY - 4.5, 9, 9, 2.5);
          ctx.fill();
          ctx.strokeStyle = '#17151d';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }

      // MIDI Clips with looped mini piano-roll note preview + loop notches
      for (const mClip of track.midiClips ?? []) {
        const cx = mClip.startTime * pps - sLeft;
        const cw = Math.max(18, mClip.duration * pps);
        if (cx + cw < 0 || cx > width) continue;

        const cy = laneY + CLIP_PAD_Y;
        const ch = ROW_HEIGHT - CLIP_PAD_Y * 2;
        const isSelected = mClip.id === selectedMidiClipId;
        const isDisabled = mClip.disabled;

        drawRoundedRect(ctx, cx, cy, cw, ch, 10);
        ctx.fillStyle = isDisabled
          ? 'rgba(24, 24, 28, 0.5)'
          : isSelected
            ? '#2b2637'
            : '#231f2d';
        ctx.fill();

        ctx.save();
        drawRoundedRect(ctx, cx, cy, cw, ch, 10);
        ctx.clip();

        const clipTotalBeats = mClip.duration / beatDur;
        const cycleBeats = Math.max(0.5, mClip.loopLengthBeats ?? clipTotalBeats);
        const cycleSec = cycleBeats * beatDur;
        const numCycles = Math.max(1, Math.ceil(mClip.duration / cycleSec));

        // Draw mini MIDI note bars repeated across loop cycles
        if (mClip.notes.length > 0) {
          let minP = 127;
          let maxP = 0;
          for (const n of mClip.notes) {
            if (n.pitch < minP) minP = n.pitch;
            if (n.pitch > maxP) maxP = n.pitch;
          }
          const spanP = Math.max(12, maxP - minP + 2);
          const noteAreaTop = cy + 22;
          const noteAreaH = ch - 28;
          ctx.fillStyle = isDisabled ? 'rgba(160,160,175,0.25)' : track.color;

          for (let cyc = 0; cyc < numCycles; cyc++) {
            const cycOffsetPx = cyc * cycleSec * pps;
            for (const n of mClip.notes) {
              if (n.muted || n.startBeat >= cycleBeats - 0.001) continue;
              const nx = cx + cycOffsetPx + n.startBeat * beatDur * pps;
              const nw = Math.max(3, n.durationBeats * beatDur * pps - 1);
              if (nx > cx + cw) continue;
              const relY = 1 - (n.pitch - minP + 1) / spanP;
              const ny = noteAreaTop + relY * (noteAreaH - 4);
              ctx.fillRect(nx, ny, Math.min(nw, cx + cw - nx), 3.5);
            }
          }
        }

        // Loop seam notches for extended MIDI clips
        if (numCycles > 1) {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
          ctx.lineWidth = 1;
          ctx.setLineDash([3, 3]);
          for (let cyc = 1; cyc < numCycles; cyc++) {
            const sx = Math.round(cx + cyc * cycleSec * pps) + 0.5;
            ctx.beginPath();
            ctx.moveTo(sx, cy);
            ctx.lineTo(sx, cy + ch);
            ctx.stroke();
          }
          ctx.setLineDash([]);
        }

        // MIDI tag & clip title
        ctx.fillStyle = isDisabled ? '#6a6280' : track.color;
        ctx.beginPath();
        ctx.arc(cx + 12, cy + 12, 3, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = isDisabled
          ? '#857d9a'
          : isSelected
            ? '#f6f1fb'
            : '#b9b0cc';
        ctx.font = '500 11px "DM Sans", sans-serif';
        const label = isDisabled ? `${mClip.name}  ·  MUTED` : `${mClip.name}  ·  MIDI`;
        ctx.fillText(label, cx + 20, cy + 16, Math.max(16, cw - 28));

        ctx.restore();

        drawRoundedRect(ctx, cx + 0.5, cy + 0.5, cw - 1, ch - 1, 10);
        ctx.strokeStyle = isSelected
          ? '#f6f1fb'
          : isDisabled
            ? 'rgba(255, 255, 255, 0.07)'
            : 'rgba(165, 192, 255, 0.28)';
        ctx.lineWidth = isSelected ? 1.5 : 1;
        ctx.stroke();
      }
    });

    // Split tool preview guide
    if (splitPreview && project.activeTool === 'split') {
      const sy = RULER_HEIGHT + splitPreview.trackIdx * ROW_HEIGHT - sTop;
      const sx = Math.round(splitPreview.sec * pps - sLeft) + 0.5;
      ctx.strokeStyle = '#a5c0ff';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(sx, sy + CLIP_PAD_Y);
      ctx.lineTo(sx, sy + ROW_HEIGHT - CLIP_PAD_Y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();

    // 5. Top Ruler
    ctx.fillStyle = '#1e1b26';
    ctx.fillRect(0, 0, width, RULER_HEIGHT);

    // Draggable Loop Brace (Ableton-style)
    const lx = loopStart * pps - sLeft;
    const lw = Math.max(8, (loopEnd - loopStart) * pps);
    ctx.fillStyle = isLooping
      ? 'rgba(165, 192, 255, 0.22)'
      : 'rgba(255, 255, 255, 0.06)';
    ctx.fillRect(lx, 0, lw, 12);

    ctx.fillStyle = isLooping ? '#a5c0ff' : 'rgba(255, 255, 255, 0.22)';
    ctx.fillRect(lx, 0, lw, 2.5);
    // Loop brace end markers
    ctx.fillRect(lx, 0, 3, 12);
    ctx.fillRect(lx + lw - 3, 0, 3, 12);

    // Ruler ticks & bar numbers
    for (let b = firstBeat; b <= lastBeat; b++) {
      const sec = b * beatDur;
      const x = Math.round(sec * pps - sLeft) + 0.5;
      const isBar = b % beatsPerBar === 0;

      ctx.strokeStyle = isBar
        ? 'rgba(255, 255, 255, 0.24)'
        : 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, isBar ? 12 : 22);
      ctx.lineTo(x, RULER_HEIGHT);
      ctx.stroke();

      if (isBar) {
        const barNum = Math.floor(b / beatsPerBar) + 1;
        ctx.fillStyle = '#b9b0cc';
        ctx.font = '500 11px "JetBrains Mono", monospace';
        ctx.fillText(String(barNum), x + 5, 23);
      }
    }

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.beginPath();
    ctx.moveTo(0, RULER_HEIGHT - 0.5);
    ctx.lineTo(width, RULER_HEIGHT - 0.5);
    ctx.stroke();

    // 6. Playhead
    const px = Math.round(playheadSec * pps - sLeft) + 0.5;
    if (px >= -10 && px <= width + 10) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px, RULER_HEIGHT - 8);
      ctx.lineTo(px, height);
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      drawRoundedRect(ctx, px - 5.5, RULER_HEIGHT - 14, 11, 12, 4);
      ctx.fill();
    }
  });

  function drawRoundedRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function getPointerCoords(e: MouseEvent | PointerEvent) {
    const rect = canvasEl!.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const sec = Math.max(0, (x + scrollLeft) / project.pixelsPerSecond);
    return { x, y, sec };
  }

  function maybeSnap(sec: number, bypassSnap: boolean): number {
    if (!project.snapEnabled || bypassSnap) return Math.max(0, sec);
    return project.snapTime(sec);
  }

  function hitTestClip(
    x: number,
    y: number,
  ): {
    track: Track;
    trackIdx: number;
    clip: AudioClip;
    zone: 'fadeIn' | 'fadeOut' | 'leftEdge' | 'rightEdge' | 'body';
  } | null {
    if (y <= RULER_HEIGHT) return null;
    const trackIdx = Math.floor((y - RULER_HEIGHT + project.scrollTop) / ROW_HEIGHT);
    const track = project.tracks[trackIdx];
    if (!track) return null;

    const pps = project.pixelsPerSecond;
    const laneY = RULER_HEIGHT + trackIdx * ROW_HEIGHT - project.scrollTop;
    const cy = laneY + CLIP_PAD_Y;
    const ch = ROW_HEIGHT - CLIP_PAD_Y * 2;
    if (y < cy || y > cy + ch) return null;

    // Reverse order so top-most drawn clip wins
    for (let i = track.clips.length - 1; i >= 0; i--) {
      const clip = track.clips[i];
      const cx = clip.startTime * pps - scrollLeft;
      const cw = Math.max(14, clip.duration * pps);

      if (x >= cx - 3 && x <= cx + cw + 3) {
        // Check Fade handles on ANY hovered/selected audio clip (Ableton style!)
        if (cw > 32) {
          const fiX = cx + Math.min(cw - 10, Math.max(8, clip.fadeIn * pps));
          const foX = cx + cw - Math.min(cw - 10, Math.max(8, clip.fadeOut * pps));
          const handleY = cy + 7;
          if (Math.abs(x - fiX) <= FADE_HANDLE_R + 2 && Math.abs(y - handleY) <= FADE_HANDLE_R + 2) {
            return { track, trackIdx, clip, zone: 'fadeIn' };
          }
          if (Math.abs(x - foX) <= FADE_HANDLE_R + 2 && Math.abs(y - handleY) <= FADE_HANDLE_R + 2) {
            return { track, trackIdx, clip, zone: 'fadeOut' };
          }
        }

        if (x - cx <= EDGE_HIT_PX && cw > 20) {
          return { track, trackIdx, clip, zone: 'leftEdge' };
        }
        if (cx + cw - x <= EDGE_HIT_PX && cw > 20) {
          return { track, trackIdx, clip, zone: 'rightEdge' };
        }
        return { track, trackIdx, clip, zone: 'body' };
      }
    }
    return null;
  }

  function hitTestMidiClip(
    x: number,
    y: number,
  ): { track: Track; clip: MidiClip; rightEdge: boolean } | null {
    if (y <= RULER_HEIGHT) return null;
    const trackIdx = Math.floor((y - RULER_HEIGHT + project.scrollTop) / ROW_HEIGHT);
    const track = project.tracks[trackIdx];
    if (!track) return null;

    const pps = project.pixelsPerSecond;
    const laneY = RULER_HEIGHT + trackIdx * ROW_HEIGHT - project.scrollTop;
    const cy = laneY + CLIP_PAD_Y;
    const ch = ROW_HEIGHT - CLIP_PAD_Y * 2;
    if (y < cy || y > cy + ch) return null;

    const midiClips = track.midiClips ?? [];
    for (let i = midiClips.length - 1; i >= 0; i--) {
      const clip = midiClips[i];
      const cx = clip.startTime * pps - scrollLeft;
      const cw = Math.max(18, clip.duration * pps);
      if (x >= cx - 2 && x <= cx + cw + 3) {
        return { track, clip, rightEdge: cx + cw - x <= EDGE_HIT_PX };
      }
    }
    return null;
  }

  function handleDblClick(e: MouseEvent) {
    if (!canvasEl) return;
    const { x, y, sec } = getPointerCoords(e);
    if (y <= RULER_HEIGHT) return;

    const midiHit = hitTestMidiClip(x, y);
    if (midiHit) {
      project.selectMidiClip(midiHit.track.id, midiHit.clip.id, true);
      return;
    }

    const audioHit = hitTestClip(x, y);
    if (audioHit) return;

    const trackIdx = Math.floor((y - RULER_HEIGHT + project.scrollTop) / ROW_HEIGHT);
    const track = project.tracks[trackIdx];
    if (track && (track.type === 'instrument' || track.type === 'drums')) {
      project.createMidiClip(track.id, sec, 2);
    }
  }
  function hitTestLoopBrace(x: number, y: number): 'loopStart' | 'loopEnd' | 'loopMove' | null {
    if (y > 14) return null;
    const pps = project.pixelsPerSecond;
    const lx = project.loopStart * pps - scrollLeft;
    const rx = project.loopEnd * pps - scrollLeft;
    if (Math.abs(x - lx) <= 7) return 'loopStart';
    if (Math.abs(x - rx) <= 7) return 'loopEnd';
    if (x > lx + 7 && x < rx - 7) return 'loopMove';
    return null;
  }

  function handlePointerDown(e: PointerEvent) {
    if (!canvasEl || e.button !== 0) return;
    contextMenu = null;
    const { x, y, sec } = getPointerCoords(e);

    // 1. Ruler / Loop Brace
    if (y <= RULER_HEIGHT) {
      const loopHit = hitTestLoopBrace(x, y);
      if (loopHit === 'loopStart') {
        dragMode = { type: 'loopStart' };
      } else if (loopHit === 'loopEnd') {
        dragMode = { type: 'loopEnd' };
      } else if (loopHit === 'loopMove') {
        dragMode = {
          type: 'loopMove',
          grabOffsetSec: sec - project.loopStart,
          loopLength: project.loopEnd - project.loopStart,
        };
      } else {
        dragMode = { type: 'scrub' };
        project.seek(maybeSnap(sec, e.altKey));
      }
      canvasEl.setPointerCapture(e.pointerId);
      return;
    }

    // 2. Track / Clip hit test
    const midiHit = hitTestMidiClip(x, y);
    if (midiHit) {
      project.selectMidiClip(midiHit.track.id, midiHit.clip.id, false);
      if (midiHit.rightEdge) {
        project.pushHistory();
        dragMode = {
          type: 'trimMidiRight',
          clipId: midiHit.clip.id,
          clipStart: midiHit.clip.startTime,
        };
      } else {
        let activeId = midiHit.clip.id;
        if (e.ctrlKey || e.metaKey) {
          const copy = project.duplicateMidiClip(
            midiHit.clip.id,
            midiHit.clip.startTime,
            midiHit.track.id,
          );
          if (copy) activeId = copy.id;
        } else {
          project.pushHistory();
        }
        dragMode = {
          type: 'moveMidiClip',
          clipId: activeId,
          grabOffsetSec: sec - midiHit.clip.startTime,
        };
      }
      canvasEl.setPointerCapture(e.pointerId);
      return;
    }

    const hit = hitTestClip(x, y);
    if (!hit) {
      const trackIdx = Math.floor((y - RULER_HEIGHT + project.scrollTop) / ROW_HEIGHT);
      const track = project.tracks[trackIdx];
      if (track) project.selectClip(track.id, null);
      // Clicking empty timeline also places playhead like Ableton Arrangement
      project.seek(maybeSnap(sec, e.altKey));
      return;
    }

    // Split tool click
    if (project.activeTool === 'split') {
      const cutSec = maybeSnap(sec, e.altKey);
      project.splitClipAt(hit.clip.id, cutSec);
      return;
    }

    project.selectClip(hit.track.id, hit.clip.id);

    if (hit.zone === 'fadeIn') {
      project.pushHistory();
      dragMode = { type: 'fadeIn', clipId: hit.clip.id, clipStart: hit.clip.startTime };
    } else if (hit.zone === 'fadeOut') {
      project.pushHistory();
      dragMode = {
        type: 'fadeOut',
        clipId: hit.clip.id,
        clipEnd: hit.clip.startTime + hit.clip.duration,
      };
    } else if (hit.zone === 'leftEdge') {
      project.pushHistory();
      dragMode = { type: 'trimLeft', clipId: hit.clip.id };
    } else if (hit.zone === 'rightEdge') {
      project.pushHistory();
      dragMode = {
        type: 'trimRight',
        clipId: hit.clip.id,
        clipStart: hit.clip.startTime,
      };
    } else {
      // Body drag: Ctrl+Drag (Ableton style) duplicates the clip on the fly
      let activeClipId = hit.clip.id;
      if (e.ctrlKey || e.metaKey) {
        const copy = project.duplicateClip(hit.clip.id, hit.clip.startTime, hit.track.id);
        if (copy) activeClipId = copy.id;
      } else {
        project.pushHistory();
      }
      dragMode = {
        type: 'moveClip',
        clipId: activeClipId,
        grabOffsetSec: sec - hit.clip.startTime,
      };
    }

    canvasEl.setPointerCapture(e.pointerId);
  }

  function handlePointerMove(e: PointerEvent) {
    if (!canvasEl) return;
    const { x, y, sec } = getPointerCoords(e);

    if (!dragMode) {
      // Hover cursor & split guide
      if (y <= RULER_HEIGHT) {
        const loopHit = hitTestLoopBrace(x, y);
        cursorStyle =
          loopHit === 'loopStart' || loopHit === 'loopEnd'
            ? 'ew-resize'
            : loopHit === 'loopMove'
              ? 'grab'
              : 'pointer';
        hoverSplit = null;
        return;
      }

      const hit = hitTestClip(x, y);
      hoverClipId = hit?.clip.id ?? null;
      if (project.activeTool === 'split' && hit) {
        cursorStyle = 'col-resize';
        hoverSplit = { trackIdx: hit.trackIdx, sec: maybeSnap(sec, e.altKey) };
        return;
      }
      hoverSplit = null;

      if (!hit) {
        const midiHit = hitTestMidiClip(x, y);
        cursorStyle = midiHit
          ? midiHit.rightEdge
            ? 'ew-resize'
            : 'grab'
          : 'default';
      } else if (
        hit.zone === 'leftEdge' ||
        hit.zone === 'rightEdge' ||
        hit.zone === 'fadeIn' ||
        hit.zone === 'fadeOut'
      ) {
        cursorStyle = 'ew-resize';
      } else {
        cursorStyle = 'grab';
      }
      return;
    }

    // Active Dragging
    const bypassSnap = e.altKey;
    switch (dragMode.type) {
      case 'scrub':
        project.seek(maybeSnap(sec, bypassSnap));
        break;
      case 'loopStart': {
        const nextStart = maybeSnap(sec, bypassSnap);
        project.setLoopRange(Math.min(nextStart, project.loopEnd - 0.25), project.loopEnd);
        break;
      }
      case 'loopEnd': {
        const nextEnd = maybeSnap(sec, bypassSnap);
        project.setLoopRange(project.loopStart, Math.max(project.loopStart + 0.25, nextEnd));
        break;
      }
      case 'loopMove': {
        const nextStart = maybeSnap(sec - dragMode.grabOffsetSec, bypassSnap);
        project.setLoopRange(nextStart, nextStart + dragMode.loopLength);
        break;
      }
      case 'moveClip': {
        cursorStyle = 'grabbing';
        const rawStart = Math.max(0, sec - dragMode.grabOffsetSec);
        const nextStart = maybeSnap(rawStart, bypassSnap);
        const trackIdx = Math.max(
          0,
          Math.min(
            project.tracks.length - 1,
            Math.floor((y - RULER_HEIGHT + project.scrollTop) / ROW_HEIGHT),
          ),
        );
        const targetTrack = project.tracks[trackIdx];
        if (targetTrack) {
          project.moveClip(dragMode.clipId, targetTrack.id, nextStart);
        }
        break;
      }
      case 'moveMidiClip': {
        cursorStyle = 'grabbing';
        const rawStart = Math.max(0, sec - dragMode.grabOffsetSec);
        const nextStart = maybeSnap(rawStart, bypassSnap);
        const trackIdx = Math.max(
          0,
          Math.min(
            project.tracks.length - 1,
            Math.floor((y - RULER_HEIGHT + project.scrollTop) / ROW_HEIGHT),
          ),
        );
        const targetTrack = project.tracks[trackIdx];
        if (targetTrack) {
          project.moveMidiClip(dragMode.clipId, targetTrack.id, nextStart);
        }
        break;
      }
      case 'trimMidiRight': {
        const nextEnd = maybeSnap(sec, bypassSnap);
        project.trimMidiClipRight(dragMode.clipId, nextEnd - dragMode.clipStart);
        break;
      }
      case 'trimLeft': {
        const nextStart = maybeSnap(sec, bypassSnap);
        project.trimClipLeft(dragMode.clipId, nextStart);
        break;
      }
      case 'trimRight': {
        const nextEnd = maybeSnap(sec, bypassSnap);
        project.trimClipRight(dragMode.clipId, nextEnd - dragMode.clipStart);
        break;
      }
      case 'fadeIn': {
        const val = Math.max(0, sec - dragMode.clipStart);
        project.setClipFadeIn(dragMode.clipId, val);
        fadeHud = { x: x + 10, y: Math.max(RULER_HEIGHT + 6, y - 24), text: `Fade In: ${val.toFixed(2)}s` };
        break;
      }
      case 'fadeOut': {
        const val = Math.max(0, dragMode.clipEnd - sec);
        project.setClipFadeOut(dragMode.clipId, val);
        fadeHud = { x: x - 90, y: Math.max(RULER_HEIGHT + 6, y - 24), text: `Fade Out: ${val.toFixed(2)}s` };
        break;
      }
    }
  }

  function handlePointerUp(e: PointerEvent) {
    if (dragMode && canvasEl) {
      dragMode = null;
      fadeHud = null;
      cursorStyle = 'default';
      try {
        canvasEl.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
  }

  function handleContextMenu(e: MouseEvent) {
    e.preventDefault();
    if (!canvasEl) return;
    const { x, y, sec } = getPointerCoords(e);
    const midiHit = hitTestMidiClip(x, y);
    if (midiHit) {
      project.selectMidiClip(midiHit.track.id, midiHit.clip.id, false);
      contextMenu = {
        x: e.clientX,
        y: e.clientY,
        clipId: null,
        midiClipId: midiHit.clip.id,
        trackId: midiHit.track.id,
        timeSec: maybeSnap(sec, e.altKey),
      };
      return;
    }

    const hit = hitTestClip(x, y);
    if (hit) {
      project.selectClip(hit.track.id, hit.clip.id);
    }

    const trackIdx = Math.max(
      0,
      Math.min(
        project.tracks.length - 1,
        Math.floor((y - RULER_HEIGHT + project.scrollTop) / ROW_HEIGHT),
      ),
    );
    const clickedTrack = project.tracks[trackIdx] ?? null;

    contextMenu = {
      x: e.clientX,
      y: e.clientY,
      clipId: hit?.clip.id ?? null,
      midiClipId: null,
      trackId: clickedTrack?.id ?? null,
      timeSec: maybeSnap(sec, e.altKey),
    };
  }

  function handleWheel(e: WheelEvent) {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      if (e.deltaY < 0) project.zoomIn();
      else project.zoomOut();
      return;
    }

    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey) {
      const delta = e.shiftKey ? e.deltaY : e.deltaX;
      scrollLeft = Math.max(0, scrollLeft + delta);
    } else {
      const maxScrollY = Math.max(
        0,
        project.tracks.length * ROW_HEIGHT - (height - RULER_HEIGHT),
      );
      project.scrollTop = Math.max(0, Math.min(maxScrollY, project.scrollTop + e.deltaY));
    }
  }

  function handleDragOver(e: DragEvent) {
    e.preventDefault();
    isDragOver = true;
  }

  function handleDragLeave() {
    isDragOver = false;
  }

  async function handleDrop(e: DragEvent) {
    e.preventDefault();
    isDragOver = false;
    if (!canvasEl || !e.dataTransfer?.files.length) return;

    const rect = canvasEl.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const dropSec = Math.max(0, (x + scrollLeft) / project.pixelsPerSecond);
    const trackIndex = Math.max(
      0,
      Math.min(
        project.tracks.length - 1,
        Math.floor((y - RULER_HEIGHT + project.scrollTop) / ROW_HEIGHT),
      ),
    );
    const targetTrack = project.tracks[trackIndex];

    for (const file of Array.from(e.dataTransfer.files)) {
      if (file.type.startsWith('audio/') || /\.(wav|mp3|ogg|flac|m4a)$/i.test(file.name)) {
        await project.importAudioFile(file, targetTrack?.id, dropSec);
      }
    }
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="timeline-wrap"
  class:drag-over={isDragOver}
  bind:this={containerEl}
  ondragover={handleDragOver}
  ondragleave={handleDragLeave}
  ondrop={handleDrop}
>
  <canvas
    bind:this={canvasEl}
    class="timeline-canvas"
    style:cursor={cursorStyle}
    onpointerdown={handlePointerDown}
    onpointermove={handlePointerMove}
    onpointerup={handlePointerUp}
    onpointerleave={() => {
      hoverSplit = null;
      hoverClipId = null;
    }}
    ondblclick={handleDblClick}
    oncontextmenu={handleContextMenu}
    onwheel={handleWheel}
  ></canvas>

  {#if fadeHud}
    <div
      class="fade-hud mono"
      style:left={`${fadeHud.x}px`}
      style:top={`${fadeHud.y}px`}
    >
      {fadeHud.text}
    </div>
  {/if}

  {#if isDragOver}
    <div class="drop-overlay">
      <Icons name="upload" size={22} />
      <span>Drop audio clip onto track</span>
    </div>
  {/if}

  <!-- Floating Grid + Zoom controls -->
  <div class="floating-bar">
    <button
      class="grid-pill mono"
      onclick={() => project.narrowGrid()}
      title="Grid Division (Ctrl+1 Narrow / Ctrl+2 Widen / Ctrl+4 Toggle)"
    >
      {project.snapEnabled ? project.gridLabel : 'Off'}
    </button>
    <div class="sep"></div>
    <button class="zoom-btn" onclick={() => project.zoomOut()} title="Zoom Out (-)">
      <Icons name="zoomOut" size={14} />
    </button>
    <button class="zoom-btn" onclick={() => project.zoomIn()} title="Zoom In (+)">
      <Icons name="zoomIn" size={14} />
    </button>
  </div>

  <!-- Ableton-style Clip Context Menu -->
  {#if contextMenu}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="ctx-menu"
      style:left={`${contextMenu.x}px`}
      style:top={`${contextMenu.y}px`}
      onpointerdown={(e) => e.stopPropagation()}
    >
      {#if contextMenu.clipId}
        {@const cid = contextMenu.clipId}
        {@const timeAtClick = contextMenu.timeSec}
        <button
          class="ctx-item"
          onclick={() => {
            project.splitClipAt(cid, timeAtClick);
            contextMenu = null;
          }}
        >
          <span>Split</span><kbd>Ctrl+E</kbd>
        </button>
        <button
          class="ctx-item"
          onclick={() => {
            project.duplicateClip(cid);
            contextMenu = null;
          }}
        >
          <span>Duplicate</span><kbd>Ctrl+D</kbd>
        </button>
        <div class="ctx-sep"></div>
        <button
          class="ctx-item"
          onclick={() => {
            project.copySelectedClip();
            contextMenu = null;
          }}
        >
          <span>Copy</span><kbd>Ctrl+C</kbd>
        </button>
        <button
          class="ctx-item"
          onclick={() => {
            project.cutSelectedClip();
            contextMenu = null;
          }}
        >
          <span>Cut</span><kbd>Ctrl+X</kbd>
        </button>
        <div class="ctx-sep"></div>
        <button
          class="ctx-item"
          onclick={() => {
            project.toggleClipDisabled(cid);
            contextMenu = null;
          }}
        >
          <span>Deactivate / Activate</span><kbd>0</kbd>
        </button>
        <button
          class="ctx-item"
          onclick={() => {
            project.toggleClipReverse(cid);
            contextMenu = null;
          }}
        >
          <span>Reverse</span><kbd>R</kbd>
        </button>
        <button
          class="ctx-item"
          onclick={() => {
            project.loopSelectedClip();
            contextMenu = null;
          }}
        >
          <span>Loop Selection</span><kbd>Ctrl+L</kbd>
        </button>
        <button
          class="ctx-item"
          onclick={() => {
            project.normalizeClip(cid);
            contextMenu = null;
          }}
        >
          <span>Normalize (-0.3 dB)</span>
        </button>
        <div class="ctx-sep"></div>
        <button
          class="ctx-item danger"
          onclick={() => {
            project.deleteClip(cid);
            contextMenu = null;
          }}
        >
          <span>Delete</span><kbd>Del</kbd>
        </button>
      {:else if contextMenu.midiClipId}
        {@const mcid = contextMenu.midiClipId}
        {@const mtid = contextMenu.trackId}
        <button
          class="ctx-item"
          onclick={() => {
            if (mtid) project.selectMidiClip(mtid, mcid, true);
            contextMenu = null;
          }}
        >
          <span>Open in Piano Roll</span><kbd>Dbl-Click</kbd>
        </button>
        <div class="ctx-sep"></div>
        <button
          class="ctx-item"
          onclick={() => {
            project.duplicateMidiClip(mcid);
            contextMenu = null;
          }}
        >
          <span>Duplicate</span><kbd>Ctrl+D</kbd>
        </button>
        <button
          class="ctx-item"
          onclick={() => {
            project.quantizeMidiClip(mcid);
            contextMenu = null;
          }}
        >
          <span>Quantize</span><kbd>Ctrl+U</kbd>
        </button>
        <button
          class="ctx-item"
          onclick={() => {
            project.toggleClipDisabled(mcid);
            contextMenu = null;
          }}
        >
          <span>Deactivate / Activate</span><kbd>0</kbd>
        </button>
        <button
          class="ctx-item"
          onclick={() => {
            project.loopSelectedClip();
            contextMenu = null;
          }}
        >
          <span>Loop Selection</span><kbd>Ctrl+L</kbd>
        </button>
        <div class="ctx-sep"></div>
        <button
          class="ctx-item danger"
          onclick={() => {
            project.deleteMidiClip(mcid);
            contextMenu = null;
          }}
        >
          <span>Delete</span><kbd>Del</kbd>
        </button>
      {:else}
        {@const targetTrackId = contextMenu.trackId ?? undefined}
        {@const clickedTrack = project.tracks.find((t) => t.id === targetTrackId)}
        {@const clickTime = contextMenu.timeSec}
        {#if clickedTrack && clickedTrack.type !== 'audio'}
          <button
            class="ctx-item"
            onclick={() => {
              project.createMidiClip(targetTrackId, clickTime, 2);
              contextMenu = null;
            }}
          >
            <span>Insert Empty MIDI Clip</span><kbd>Ctrl+Shift+M</kbd>
          </button>
          <div class="ctx-sep"></div>
        {/if}
        <button
          class="ctx-item"
          onclick={() => {
            project.pasteClipAtPlayhead();
            contextMenu = null;
          }}
        >
          <span>Paste at Playhead</span><kbd>Ctrl+V</kbd>
        </button>
        <button
          class="ctx-item"
          onclick={() => {
            project.addTrack('audio');
            contextMenu = null;
          }}
        >
          <span>Insert Audio Track</span><kbd>Ctrl+T</kbd>
        </button>
        <button
          class="ctx-item"
          onclick={() => {
            project.addTrack('instrument', 'MIDI Track');
            contextMenu = null;
          }}
        >
          <span>Insert MIDI Track</span><kbd>Ctrl+Shift+T</kbd>
        </button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .timeline-wrap {
    flex: 1;
    position: relative;
    overflow: hidden;
    background: #17151d;
  }

  .timeline-canvas {
    display: block;
    width: 100%;
    height: 100%;
  }

  .fade-hud {
    position: absolute;
    background: #f6f1fb;
    color: #1e1b26;
    font-size: 10px;
    font-weight: 600;
    padding: 3px 7px;
    border-radius: 5px;
    box-shadow: var(--shadow-popover);
    pointer-events: none;
    z-index: 30;
    white-space: nowrap;
  }

  .drop-overlay {
    position: absolute;
    inset: 12px;
    border: 1.5px dashed var(--accent-blue);
    border-radius: var(--radius-md);
    background: rgba(17, 17, 19, 0.78);
    backdrop-filter: blur(4px);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    color: var(--accent-blue);
    font-weight: 500;
    pointer-events: none;
  }

  .floating-bar {
    position: absolute;
    bottom: 12px;
    right: 14px;
    display: flex;
    align-items: center;
    gap: 3px;
    background: rgba(24, 24, 27, 0.9);
    backdrop-filter: blur(8px);
    border: 1px solid var(--border-default);
    border-radius: var(--radius-sm);
    padding: 3px 5px;
  }

  .grid-pill {
    font-size: 11px;
    color: var(--text-secondary);
    padding: 0 7px;
    height: 24px;
    border-radius: 5px;
  }

  .grid-pill:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .sep {
    width: 1px;
    height: 14px;
    background: var(--border-default);
    margin: 0 2px;
  }

  .zoom-btn {
    width: 26px;
    height: 24px;
    border-radius: 5px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--text-secondary);
  }

  .zoom-btn:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .ctx-menu {
    position: fixed;
    min-width: 210px;
    background: var(--bg-elevated);
    border: 1px solid var(--border-default);
    border-radius: var(--radius-md);
    padding: 5px;
    box-shadow: var(--shadow-popover);
    z-index: 200;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .ctx-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 6px 10px;
    border-radius: 6px;
    font-size: 12px;
    color: var(--text-primary);
    text-align: left;
  }

  .ctx-item:hover {
    background: var(--bg-hover);
  }

  .ctx-item.danger {
    color: var(--accent-red);
  }

  .ctx-item.danger:hover {
    background: var(--accent-red-soft);
  }

  .ctx-item kbd {
    font-family: var(--font-mono);
    font-size: 10px;
    color: var(--text-muted);
  }

  .ctx-sep {
    height: 1px;
    background: var(--border-subtle);
    margin: 4px 6px;
  }
</style>
