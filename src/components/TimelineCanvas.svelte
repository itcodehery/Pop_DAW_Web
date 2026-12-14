<script lang="ts">
  import { onMount } from 'svelte';
  import { project } from '../state/project.svelte';
  import { collab } from '../state/collab.svelte';
  import { boostAccent } from '../utils/color';
  import {
    getTrackAutomatableParams,
    type AudioClip,
    type AutomationPoint,
    type MidiClip,
    type Track,
  } from '../audio/types';
  import Icons from './Icons.svelte';

  const RULER_HEIGHT = 30;
  const CLIP_PAD_Y = 10;
  const EDGE_HIT_PX = 8;
  const FADE_HANDLE_R = 6;

  function clipPadFor(rowH: number): number {
    return Math.min(CLIP_PAD_Y, Math.max(4, Math.floor(rowH * 0.14)));
  }

  let snapMenuOpen = $state(false);
  const SNAP_PRESETS: { label: string; value: number | null }[] = [
    { label: 'Off', value: null },
    { label: '1/16', value: 0.25 },
    { label: '1/8', value: 0.5 },
    { label: '1/4', value: 1 },
    { label: '1/2', value: 2 },
    { label: 'Bar', value: 4 },
    { label: '2 Bars', value: 8 },
  ];

  type DragMode =
    | null
    | { type: 'scrub' }
    | {
        type: 'pan';
        startX: number;
        startY: number;
        startScrollLeft: number;
        startScrollTop: number;
      }
    | {
        type: 'moveClip';
        clipId: string;
        grabOffsetSec: number;
        anchorStart: number;
        initialAudio: Map<string, { trackId: string; startTime: number }>;
        initialMidi: Map<string, { trackId: string; startTime: number }>;
      }
    | {
        type: 'moveMidiClip';
        clipId: string;
        grabOffsetSec: number;
        anchorStart: number;
        initialAudio: Map<string, { trackId: string; startTime: number }>;
        initialMidi: Map<string, { trackId: string; startTime: number }>;
      }
    | {
        type: 'marqueeClips';
        startX: number;
        startY: number;
        curX: number;
        curY: number;
        additive: boolean;
        baseAudio: string[];
        baseMidi: string[];
        startSec: number;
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
      }
    | {
        type: 'autoPoint';
        trackId: string;
        paramId: string;
        pointId: string;
        trackIdx: number;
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
  let hoverMidiClipId = $state<string | null>(null);
  let fadeHud = $state<{ x: number; y: number; text: string } | null>(null);
  let isDragOver = $state(false);
  let contextMenu = $state<ContextMenuState | null>(null);
  let renamingClip = $state<{
    kind: 'audio' | 'midi';
    id: string;
    x: number;
    y: number;
  } | null>(null);
  let renameDraft = $state('');
  let renameInputEl = $state<HTMLInputElement | null>(null);

  function startRenameClip(kind: 'audio' | 'midi', id: string, x: number, y: number) {
    let currentName = '';
    for (const track of project.tracks) {
      if (kind === 'audio') {
        const c = track.clips.find((cl) => cl.id === id);
        if (c) {
          currentName = c.name;
          break;
        }
      } else {
        const mc = (track.midiClips ?? []).find((cl) => cl.id === id);
        if (mc) {
          currentName = mc.name;
          break;
        }
      }
    }
    renameDraft = currentName;
    renamingClip = { kind, id, x, y };
    contextMenu = null;
    queueMicrotask(() => {
      renameInputEl?.focus();
      renameInputEl?.select();
    });
  }

  function commitRenameClip() {
    if (!renamingClip) return;
    if (renamingClip.kind === 'audio') {
      project.renameClip(renamingClip.id, renameDraft);
    } else {
      project.renameMidiClip(renamingClip.id, renameDraft);
    }
    renamingClip = null;
  }

  function cancelRenameClip() {
    renamingClip = null;
  }

  // Smooth hover animation state per clip (0 = resting, 1 = hovered)
  const hoverProgress = new Map<string, number>();
  let animTick = $state(0);
  let hoverRafId: number | null = null;
  let lastAnimTime = 0;

  function ensureHoverAnim() {
    if (hoverRafId !== null) return;
    lastAnimTime = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastAnimTime) / 1000));
      lastAnimTime = now;
      const activeId =
        (dragMode !== null && 'clipId' in dragMode ? dragMode.clipId : null) ??
        hoverClipId ??
        hoverMidiClipId;

      let moving = false;
      const speed = 1 / 0.14; // crisp ~140ms transition

      if (activeId && !hoverProgress.has(activeId)) {
        hoverProgress.set(activeId, 0);
      }

      for (const [id, cur] of hoverProgress.entries()) {
        const target = id === activeId ? 1 : 0;
        if (Math.abs(target - cur) < 0.004) {
          if (target === 0) hoverProgress.delete(id);
          else hoverProgress.set(id, 1);
        } else {
          const next =
            target > cur
              ? Math.min(1, cur + dt * speed * 1.15)
              : Math.max(0, cur - dt * speed * 0.9);
          hoverProgress.set(id, next);
          moving = true;
        }
      }

      animTick++;
      if (moving) {
        hoverRafId = requestAnimationFrame(step);
      } else {
        hoverRafId = null;
      }
    };
    hoverRafId = requestAnimationFrame(step);
  }

  function easeOutCubic(t: number): number {
    return 1 - Math.pow(1 - t, 3);
  }

  $effect(() => {
    void hoverClipId;
    void hoverMidiClipId;
    void dragMode;
    ensureHoverAnim();
  });

  onMount(() => {
    if (!containerEl) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        width = Math.max(120, Math.floor(entry.contentRect.width));
        height = Math.max(40, Math.floor(entry.contentRect.height));
        project.timelineViewportWidth = width;
        project.timelineViewportHeight = height;
      }
    });
    ro.observe(containerEl);

    const closeMenu = () => {
      if (contextMenu) contextMenu = null;
      if (renamingClip) renamingClip = null;
      if (snapMenuOpen) snapMenuOpen = false;
    };
    window.addEventListener('pointerdown', closeMenu);
    return () => {
      ro.disconnect();
      window.removeEventListener('pointerdown', closeMenu);
      if (hoverRafId !== null) cancelAnimationFrame(hoverRafId);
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
    const tracks = project.visibleTracks;
    const playheadSec = project.positionSeconds;
    const selectedTrackId = project.selectedTrackId;
    const selectedClipId = project.selectedClipId;
    const selectedMidiClipId = project.selectedMidiClipId;
    const selAudioSet = new Set(
      project.selectedClipIds.length > 0
        ? project.selectedClipIds
        : selectedClipId
          ? [selectedClipId]
          : [],
    );
    const selMidiSet = new Set(
      project.selectedMidiClipIds.length > 0
        ? project.selectedMidiClipIds
        : selectedMidiClipId
          ? [selectedMidiClipId]
          : [],
    );
    const hoveredClip = hoverClipId;
    const hoveredMidiClip = hoverMidiClipId;
    const activeDrag = dragMode;
    const isAutoMode = project.automationMode;
    void animTick;
    const isLooping = project.isLooping;
    const loopStart = project.loopStart;
    const loopEnd = project.loopEnd;
    const sLeft = scrollLeft;
    const sTop = project.scrollTop;
    const splitPreview = hoverSplit;
    const isLight = project.theme === 'light';

    // 1. Background
    ctx.fillStyle = isLight ? '#f2f2ef' : '#141416';
    ctx.fillRect(0, 0, width, height);

    // 2. Track lanes & subtle dividers
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, RULER_HEIGHT, width, height - RULER_HEIGHT);
    ctx.clip();

    tracks.forEach((track, i) => {
      const rowH = project.getTrackHeight(track);
      const y = RULER_HEIGHT + project.getTrackTop(i) - sTop;
      if (y + rowH < RULER_HEIGHT || y > height) return;

      if (track.id === selectedTrackId) {
        ctx.fillStyle = isLight ? 'rgba(20, 20, 22, 0.03)' : 'rgba(255, 255, 255, 0.025)';
        ctx.fillRect(0, y, width, rowH);
      }

      ctx.strokeStyle = isLight ? 'rgba(20, 20, 22, 0.06)' : 'rgba(255, 255, 255, 0.05)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, y + rowH + 0.5);
      ctx.lineTo(width, y + rowH + 0.5);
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
      ctx.strokeStyle = isLight ? 'rgba(20, 20, 22, 0.028)' : 'rgba(255, 255, 255, 0.018)';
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
        ? isLight
          ? 'rgba(20, 20, 22, 0.11)'
          : 'rgba(255, 255, 255, 0.1)'
        : isLight
          ? 'rgba(20, 20, 22, 0.045)'
          : 'rgba(255, 255, 255, 0.036)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, RULER_HEIGHT);
      ctx.lineTo(x, height);
      ctx.stroke();
    }

    // 4. Group Bus lane tint + Audio & MIDI Clips
    tracks.forEach((track, i) => {
      const accent = boostAccent(track.color);
      const rowH = project.getTrackHeight(track);
      const padY = clipPadFor(rowH);
      const laneY = RULER_HEIGHT + project.getTrackTop(i) - sTop;
      if (laneY + rowH < RULER_HEIGHT || laneY > height) return;

      if (track.type === 'group') {
        ctx.fillStyle = hexToRgba(track.color, 0.045);
        ctx.fillRect(0, laneY, width, rowH);
        ctx.strokeStyle = hexToRgba(track.color, 0.16);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, laneY + rowH / 2 + 0.5);
        ctx.lineTo(width, laneY + rowH / 2 + 0.5);
        ctx.stroke();
      }

      for (const clip of track.clips) {
        const cx = clip.startTime * pps - sLeft;
        const cw = Math.max(14, clip.duration * pps);
        if (cx + cw < 0 || cx > width) continue;

        const baseCy = laneY + padY;
        const baseCh = rowH - padY * 2;
        const isSelected = selAudioSet.has(clip.id);
        const isDisabled = clip.disabled;
        const rawT = hoverProgress.get(clip.id) ?? 0;
        const hT = easeOutCubic(rawT);
        const cy = baseCy;
        const ch = baseCh;
        const isHovered = hT > 0.01;

        const speed = clip.speed || 1;
        const singleCycleDur = Math.max(
          0.05,
          (clip.sourceDuration - clip.offset) / speed,
        );
        const isExtended = clip.duration > singleCycleDur + 0.02;
        const primaryW = isExtended ? Math.min(cw, Math.max(14, singleCycleDur * pps)) : cw;

        // Clean flat clip fill (minimalist TE style)
        const clipInkDark = isLightHex(accent);
        const clipFg = clipInkDark ? '#141416' : '#ffffff';
        const clipFgMuted = clipInkDark ? 'rgba(20, 20, 22, 0.52)' : 'rgba(255, 255, 255, 0.55)';
        const clipBadgeBg = clipInkDark ? 'rgba(20, 20, 22, 0.12)' : 'rgba(255, 255, 255, 0.24)';
        const clipWaveFg = clipInkDark ? 'rgba(20, 20, 22, 0.76)' : 'rgba(255, 255, 255, 0.88)';

        drawRoundedRect(ctx, cx, cy, cw, ch, 6);
        ctx.fillStyle = isDisabled
          ? isLight
            ? 'rgba(20, 20, 22, 0.14)'
            : 'rgba(255, 255, 255, 0.1)'
          : isExtended
            ? hexToRgba(accent, 0.28)
            : accent;
        ctx.fill();

        ctx.save();
        drawRoundedRect(ctx, cx, cy, cw, ch, 6);
        ctx.clip();

        // Solid primary cycle bar when extended/looped
        if (!isDisabled && isExtended) {
          drawRoundedRect(ctx, cx, cy, primaryW, ch, 6);
          ctx.fillStyle = accent;
          ctx.fill();
        }

        // Looped waveform rendering — smoothly fades IN on hover (no dimming overlay)
        const peaks = clip.peaks;
        if (isHovered && peaks.length > 0 && clip.sourceDuration > 0) {
          ctx.save();
          ctx.globalAlpha = hT;

          const barSpacing = 4;
          const barWidth = 2;
          const innerPadX = 10;
          const usableW = Math.max(4, cw - innerPadX * 2);
          const barCount = Math.max(1, Math.floor(usableW / barSpacing));
          const midY = cy + ch / 2;
          const maxAmp = (ch - 12) / 2;

          for (let k = 0; k < barCount; k++) {
            const bx = cx + innerPadX + k * barSpacing;
            const inPrimary = !isExtended || bx < cx + primaryW;
            ctx.fillStyle = isDisabled
              ? isLight
                ? 'rgba(20, 20, 22, 0.35)'
                : 'rgba(255, 255, 255, 0.3)'
              : inPrimary
                ? clipWaveFg
                : hexToRgba(track.color, 0.9);

            const localSec = ((innerPadX + k * barSpacing) / cw) * clip.duration;
            const secInCycle = localSec % singleCycleDur;
            const srcSec = clip.offset + secInCycle * speed;
            const rawNorm = Math.max(0, Math.min(1, srcSec / clip.sourceDuration));
            const srcNorm = clip.reversed ? 1 - rawNorm : rawNorm;
            const peakIdx = Math.max(
              0,
              Math.min(peaks.length - 1, Math.floor(srcNorm * (peaks.length - 1))),
            );
            const amp = Math.max(0.1, peaks[peakIdx] ?? 0.12);
            const bh = Math.max(3, amp * maxAmp * 2 * (0.45 + 0.55 * hT));
            drawRoundedRect(ctx, bx, midY - bh / 2, barWidth, bh, 1);
            ctx.fill();
          }
          ctx.restore();
        }

        // Loop seam notches when audio clip is extended past 1 cycle
        if (isExtended && isHovered) {
          ctx.save();
          ctx.globalAlpha = hT;
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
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
          ctx.restore();
        }

        // Fade-in visual curve
        if (clip.fadeIn > 0.005) {
          const fw = Math.min(cw, clip.fadeIn * pps);
          ctx.fillStyle = 'rgba(18, 14, 28, 0.36)';
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + fw, cy);
          ctx.lineTo(cx, cy + ch);
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(cx, cy + ch);
          ctx.lineTo(cx + fw, cy);
          ctx.stroke();
        }

        // Fade-out visual curve
        if (clip.fadeOut > 0.005) {
          const fw = Math.min(cw, clip.fadeOut * pps);
          ctx.fillStyle = 'rgba(18, 14, 28, 0.36)';
          ctx.beginPath();
          ctx.moveTo(cx + cw, cy);
          ctx.lineTo(cx + cw - fw, cy);
          ctx.lineTo(cx + cw, cy + ch);
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(cx + cw - fw, cy);
          ctx.lineTo(cx + cw, cy + ch);
          ctx.stroke();
        }

        // Icon badge, title & metadata — visible at rest, smoothly fades OUT on hover
        if (hT < 0.99) {
          ctx.save();
          ctx.globalAlpha = 1 - hT;

          const badges: string[] = [];
          if (clip.reversed) badges.push('REV');
          if (clip.pitchSemitones !== 0)
            badges.push(`${clip.pitchSemitones > 0 ? '+' : ''}${clip.pitchSemitones}st`);
          if (Math.abs(clip.speed - 1) > 0.01) badges.push(`${clip.speed.toFixed(1)}x`);
          if (isDisabled) badges.push('MUTED');
          const titleText =
            badges.length > 0 ? `${clip.name}  ·  ${badges.join(' ')}` : clip.name;

          const labelY = cy + ch / 2;
          const badgeSize = 20;
          const badgeX = cx + 9;
          const badgeY = labelY - badgeSize / 2;

          if (cw > 34) {
            drawRoundedRect(ctx, badgeX, badgeY, badgeSize, badgeSize, 4);
            ctx.fillStyle = isDisabled
              ? 'rgba(255, 255, 255, 0.14)'
              : clipBadgeBg;
            ctx.fill();

            ctx.fillStyle = isDisabled ? clipFgMuted : clipFg;
            const gx = badgeX + (badgeSize - 11.5) / 2;
            const gy = badgeY + badgeSize / 2;
            [4, 8.5, 11, 6.5, 3.5].forEach((h, idx) => {
              ctx.fillRect(gx + idx * 2.5, gy - h / 2, 1.4, h);
            });
          }

          ctx.fillStyle = isDisabled ? clipFgMuted : clipFg;
          ctx.font = '600 11.5px "Plus Jakarta Sans", sans-serif';
          ctx.textBaseline = 'middle';
          ctx.fillText(
            titleText,
            cx + (cw > 34 ? 36 : 9),
            labelY,
            Math.max(16, (isExtended ? primaryW : cw) - (cw > 34 ? 46 : 16)),
          );
          ctx.textBaseline = 'alphabetic';

          if (isExtended && cw - primaryW > 46) {
            const cycles = Math.round((clip.duration / singleCycleDur) * 10) / 10;
            ctx.fillStyle = isDisabled ? clipFgMuted : accent;
            ctx.font = '600 10px "IBM Plex Mono", monospace';
            ctx.textBaseline = 'middle';
            ctx.fillText(`↻ ${cycles}x`, cx + cw - 44, cy + ch / 2);
            ctx.textBaseline = 'alphabetic';
          }

          ctx.restore();
        }

        ctx.restore();

        // Clip outline (crisp light ring when selected)
        if (isSelected) {
          drawRoundedRect(ctx, cx + 1, cy + 1, cw - 2, ch - 2, 6);
          ctx.strokeStyle = isLight ? '#141416' : '#ffffff';
          ctx.lineWidth = 2;
          ctx.stroke();
        }

        // Highlight clip currently selected/edited by a remote collaborator
        const editorPeer = collab.peers.find((p) => p.activeClipId === clip.id);
        if (editorPeer) {
          ctx.save();
          drawRoundedRect(ctx, cx, cy, cw, ch, 6);
          ctx.strokeStyle = editorPeer.color;
          ctx.lineWidth = 2.5;
          ctx.stroke();
          ctx.font = '700 9.5px "Plus Jakarta Sans", sans-serif';
          const ptw = ctx.measureText(editorPeer.name).width + 10;
          drawRoundedRect(ctx, cx + cw - ptw - 2, cy - 15, ptw, 14, 4);
          ctx.fillStyle = editorPeer.color;
          ctx.fill();
          ctx.fillStyle = isLightHex(editorPeer.color) ? '#141416' : '#ffffff';
          ctx.textBaseline = 'middle';
          ctx.fillText(editorPeer.name, cx + cw - ptw + 3, cy - 8);
          ctx.textBaseline = 'alphabetic';
          ctx.restore();
        }

        // Tactile Ableton-style Fade-In & Fade-Out corner markers
        const fadeAlpha =
          isSelected || clip.fadeIn > 0.005 || clip.fadeOut > 0.005 ? 1 : hT;
        if (fadeAlpha > 0.05 && cw > 32) {
          ctx.save();
          ctx.globalAlpha = fadeAlpha;
          const fiX = cx + Math.min(cw - 10, Math.max(8, clip.fadeIn * pps));
          const foX = cx + cw - Math.min(cw - 10, Math.max(8, clip.fadeOut * pps));
          const handleY = cy + 7;

          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.roundRect(fiX - 4, handleY - 4, 8, 8, 2);
          ctx.fill();
          ctx.strokeStyle = '#17151d';
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.roundRect(foX - 4, handleY - 4, 8, 8, 2);
          ctx.fill();
          ctx.strokeStyle = '#17151d';
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.restore();
        }
      }

      // MIDI Clips — clean solid track-colored blocks; notes shown on hover (no title, no dimming)
      for (const mClip of track.midiClips ?? []) {
        const cx = mClip.startTime * pps - sLeft;
        const cw = Math.max(18, mClip.duration * pps);
        if (cx + cw < 0 || cx > width) continue;

        const baseCy = laneY + padY;
        const baseCh = rowH - padY * 2;
        const isSelected = selMidiSet.has(mClip.id);
        const isDisabled = mClip.disabled;
        const rawT = hoverProgress.get(mClip.id) ?? 0;
        const hT = easeOutCubic(rawT);
        const cy = baseCy;
        const ch = baseCh;
        const isHovered = hT > 0.01;

        const clipTotalBeats = mClip.duration / beatDur;
        const cycleBeats = Math.max(0.5, mClip.loopLengthBeats ?? clipTotalBeats);
        const cycleSec = cycleBeats * beatDur;
        const numCycles = Math.max(1, Math.ceil(mClip.duration / cycleSec));
        const isExtended = numCycles > 1;
        const primaryW = isExtended ? Math.min(cw, Math.max(18, cycleSec * pps)) : cw;

        const mClipInkDark = isLightHex(accent);
        const mClipFg = mClipInkDark ? '#141416' : '#ffffff';
        const mClipFgMuted = mClipInkDark ? 'rgba(20, 20, 22, 0.52)' : 'rgba(255, 255, 255, 0.55)';
        const mClipBadgeBg = mClipInkDark ? 'rgba(20, 20, 22, 0.12)' : 'rgba(255, 255, 255, 0.24)';
        const mClipNoteFg = mClipInkDark ? 'rgba(20, 20, 22, 0.78)' : 'rgba(255, 255, 255, 0.9)';
        const mClipMetaFg = mClipInkDark ? 'rgba(20, 20, 22, 0.65)' : 'rgba(255, 255, 255, 0.8)';

        drawRoundedRect(ctx, cx, cy, cw, ch, 6);
        ctx.fillStyle = isDisabled
          ? isLight
            ? 'rgba(20, 20, 22, 0.14)'
            : 'rgba(255, 255, 255, 0.1)'
          : isExtended
            ? hexToRgba(accent, 0.28)
            : accent;
        ctx.fill();

        ctx.save();
        drawRoundedRect(ctx, cx, cy, cw, ch, 6);
        ctx.clip();

        if (!isDisabled && isExtended) {
          drawRoundedRect(ctx, cx, cy, primaryW, ch, 6);
          ctx.fillStyle = accent;
          ctx.fill();
        }

        // Draw mini MIDI note bars — smoothly fades IN on hover (no dimming overlay)
        if (isHovered && mClip.notes.length > 0) {
          ctx.save();
          ctx.globalAlpha = hT;

          let minP = 127;
          let maxP = 0;
          for (const n of mClip.notes) {
            if (n.pitch < minP) minP = n.pitch;
            if (n.pitch > maxP) maxP = n.pitch;
          }
          const spanP = Math.max(12, maxP - minP + 2);
          const noteAreaTop = cy + 6;
          const noteAreaH = ch - 12;

          for (let cyc = 0; cyc < numCycles; cyc++) {
            const cycOffsetPx = cyc * cycleSec * pps;
            ctx.fillStyle = isDisabled
              ? isLight
                ? 'rgba(20, 20, 22, 0.35)'
                : 'rgba(255, 255, 255, 0.3)'
              : cyc === 0
                ? mClipNoteFg
                : hexToRgba(track.color, 0.92);
            for (const n of mClip.notes) {
              if (n.muted || n.startBeat >= cycleBeats - 0.001) continue;
              const nx = cx + cycOffsetPx + n.startBeat * beatDur * pps;
              const nw = Math.max(3, n.durationBeats * beatDur * pps - 1);
              if (nx > cx + cw) continue;
              const relY = 1 - (n.pitch - minP + 1) / spanP;
              const ny = noteAreaTop + relY * (noteAreaH - 3.5);
              drawRoundedRect(ctx, nx, ny, Math.min(nw, cx + cw - nx), 3.5, 1.5);
              ctx.fill();
            }
          }
          ctx.restore();
        }

        if (isExtended && isHovered) {
          ctx.save();
          ctx.globalAlpha = hT;
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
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
          ctx.restore();
        }

        // Icon badge, title & metadata — visible at rest, smoothly fades OUT on hover
        if (hT < 0.99) {
          ctx.save();
          ctx.globalAlpha = 1 - hT;

          const label = isDisabled ? `${mClip.name}  ·  MUTED` : mClip.name;
          const labelY = cy + ch / 2;
          const badgeSize = 20;
          const badgeX = cx + 9;
          const badgeY = labelY - badgeSize / 2;

          if (cw > 34) {
            drawRoundedRect(ctx, badgeX, badgeY, badgeSize, badgeSize, 4);
            ctx.fillStyle = isDisabled
              ? 'rgba(255, 255, 255, 0.14)'
              : mClipBadgeBg;
            ctx.fill();

            ctx.fillStyle = isDisabled ? mClipFgMuted : mClipFg;
            ctx.fillRect(badgeX + 3.5, badgeY + 5.5, 6.5, 2.2);
            ctx.fillRect(badgeX + 9, badgeY + 9, 7.5, 2.2);
            ctx.fillRect(badgeX + 4.5, badgeY + 12.5, 8, 2.2);
          }

          ctx.fillStyle = isDisabled ? mClipFgMuted : mClipFg;
          ctx.font = '600 11.5px "Plus Jakarta Sans", sans-serif';
          ctx.textBaseline = 'middle';
          ctx.fillText(
            label,
            cx + (cw > 34 ? 36 : 9),
            labelY,
            Math.max(16, (isExtended ? primaryW : cw) - (cw > 34 ? 46 : 16)),
          );
          ctx.textBaseline = 'alphabetic';

          if (cw > 105) {
            const metaText = isExtended
              ? `${mClip.notes.length}♪  ↻ ${numCycles}x`
              : `${mClip.notes.length}♪`;
            ctx.fillStyle = isDisabled
              ? mClipFgMuted
              : isExtended
                ? accent
                : mClipMetaFg;
            ctx.font = '600 10px "IBM Plex Mono", monospace';
            ctx.textBaseline = 'middle';
            const tw = ctx.measureText(metaText).width;
            ctx.fillText(metaText, cx + cw - tw - 11, cy + ch / 2);
            ctx.textBaseline = 'alphabetic';
          }

          ctx.restore();
        }

        ctx.restore();

        if (isSelected) {
          drawRoundedRect(ctx, cx + 1, cy + 1, cw - 2, ch - 2, 6);
          ctx.strokeStyle = isLight ? '#141416' : '#ffffff';
          ctx.lineWidth = 2;
          ctx.stroke();
        }

        // Highlight clip currently selected/edited by a remote collaborator
        // Fade corner handles are audio-only; skip here
        const editorPeer = collab.peers.find((p) => p.activeClipId === mClip.id);
        if (editorPeer) {
          ctx.save();
          drawRoundedRect(ctx, cx, cy, cw, ch, 6);
          ctx.strokeStyle = editorPeer.color;
          ctx.lineWidth = 2.5;
          ctx.stroke();
          ctx.font = '700 9.5px "Plus Jakarta Sans", sans-serif';
          const ptw = ctx.measureText(editorPeer.name).width + 10;
          drawRoundedRect(ctx, cx + cw - ptw - 2, cy - 15, ptw, 14, 4);
          ctx.fillStyle = editorPeer.color;
          ctx.fill();
          ctx.fillStyle = isLightHex(editorPeer.color) ? '#141416' : '#ffffff';
          ctx.textBaseline = 'middle';
          ctx.fillText(editorPeer.name, cx + cw - ptw + 3, cy - 8);
          ctx.textBaseline = 'alphabetic';
          ctx.restore();
        }
      }
    });

    // 4.5 Automation Curves Overlay (when Automation Mode is ON)
    if (isAutoMode) {
      tracks.forEach((track, i) => {
        const rowH = project.getTrackHeight(track);
        const laneY = RULER_HEIGHT + project.getTrackTop(i) - sTop;
        if (laneY + rowH < RULER_HEIGHT || laneY > height) return;

        // Soft veil over clips so automation envelopes stand out cleanly
        ctx.fillStyle = 'rgba(18, 15, 26, 0.56)';
        ctx.fillRect(0, laneY, width, rowH);

        const paramId = track.activeAutomationParam ?? 'volume';
        const params = getTrackAutomatableParams(track);
        const meta = params.find((p) => p.id === paramId) ?? params[0];
        const pts = track.automations?.[meta.id] ?? [];

        const padY = 8;
        const innerH = rowH - padY * 2;
        const valToY = (val: number) => {
          const norm = Math.max(0, Math.min(1, (val - meta.min) / (meta.max - meta.min || 1)));
          return laneY + padY + (1 - norm) * innerH;
        };

        const defaultY = valToY(meta.defaultValue);

        if (pts.length === 0) {
          // Flat dashed baseline at current parameter value
          ctx.strokeStyle = hexToRgba(track.color, 0.55);
          ctx.lineWidth = 1.5;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(0, defaultY);
          ctx.lineTo(width, defaultY);
          ctx.stroke();
          ctx.setLineDash([]);
        } else {
          // Shaded fill under curve
          ctx.beginPath();
          const firstX = pts[0].timeSec * pps - sLeft;
          const firstY = valToY(pts[0].value);
          ctx.moveTo(0, laneY + rowH);
          ctx.lineTo(0, firstY);
          ctx.lineTo(firstX, firstY);
          for (const pt of pts) {
            ctx.lineTo(pt.timeSec * pps - sLeft, valToY(pt.value));
          }
          const lastPt = pts[pts.length - 1];
          ctx.lineTo(width, valToY(lastPt.value));
          ctx.lineTo(width, laneY + rowH);
          ctx.closePath();
          ctx.fillStyle = hexToRgba(track.color, 0.14);
          ctx.fill();

          // Crisp envelope line
          ctx.strokeStyle = track.color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(0, firstY);
          ctx.lineTo(firstX, firstY);
          for (const pt of pts) {
            ctx.lineTo(pt.timeSec * pps - sLeft, valToY(pt.value));
          }
          ctx.lineTo(width, valToY(lastPt.value));
          ctx.stroke();

          // Glowing breakpoint dots
          for (const pt of pts) {
            const px = pt.timeSec * pps - sLeft;
            if (px < -10 || px > width + 10) continue;
            const py = valToY(pt.value);
            ctx.fillStyle = '#17151d';
            ctx.beginPath();
            ctx.arc(px, py, 5.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = track.color;
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.fillStyle = '#f6f1fb';
            ctx.beginPath();
            ctx.arc(px, py, 2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      });
    }

    // Split tool preview guide
    if (splitPreview && project.activeTool === 'split') {
      const spTrack = tracks[splitPreview.trackIdx];
      const spH = project.getTrackHeight(spTrack);
      const spPad = clipPadFor(spH);
      const sy = RULER_HEIGHT + project.getTrackTop(splitPreview.trackIdx) - sTop;
      const sx = Math.round(splitPreview.sec * pps - sLeft) + 0.5;
      ctx.strokeStyle = '#a5c0ff';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(sx, sy + spPad);
      ctx.lineTo(sx, sy + spH - spPad);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Marquee clip selection box
    if (activeDrag?.type === 'marqueeClips') {
      const rx = Math.min(activeDrag.startX, activeDrag.curX);
      const ry = Math.min(activeDrag.startY, activeDrag.curY);
      const rw = Math.abs(activeDrag.curX - activeDrag.startX);
      const rh = Math.abs(activeDrag.curY - activeDrag.startY);
      if (rw > 2 || rh > 2) {
        ctx.fillStyle = isLight ? 'rgba(47, 102, 243, 0.12)' : 'rgba(92, 141, 255, 0.16)';
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeStyle = isLight ? '#2f66f3' : '#5c8dff';
        ctx.lineWidth = 1;
        ctx.strokeRect(Math.round(rx) + 0.5, Math.round(ry) + 0.5, rw, rh);
      }
    }

    ctx.restore();

    // 5. Top Ruler (Image 1 minimalist hardware ruler)
    ctx.fillStyle = isLight ? '#ecece8' : '#1b1b1e';
    ctx.fillRect(0, 0, width, RULER_HEIGHT);

    // Draggable Loop Brace (Ableton-style)
    const lx = loopStart * pps - sLeft;
    const lw = Math.max(8, (loopEnd - loopStart) * pps);
    ctx.fillStyle = isLooping
      ? isLight
        ? 'rgba(20, 20, 22, 0.12)'
        : 'rgba(255, 255, 255, 0.14)'
      : isLight
        ? 'rgba(20, 20, 22, 0.04)'
        : 'rgba(255, 255, 255, 0.05)';
    ctx.fillRect(lx, 0, lw, 10);

    ctx.fillStyle = isLooping
      ? isLight
        ? '#141416'
        : '#f4f4f1'
      : isLight
        ? 'rgba(20, 20, 22, 0.2)'
        : 'rgba(255, 255, 255, 0.22)';
    ctx.fillRect(lx, 0, lw, 2);
    ctx.fillRect(lx, 0, 2.5, 10);
    ctx.fillRect(lx + lw - 2.5, 0, 2.5, 10);

    // Ruler ticks & bar numbers
    for (let b = firstBeat; b <= lastBeat; b++) {
      const sec = b * beatDur;
      const x = Math.round(sec * pps - sLeft) + 0.5;
      const isBar = b % beatsPerBar === 0;

      ctx.strokeStyle = isBar
        ? isLight
          ? 'rgba(20, 20, 22, 0.45)'
          : 'rgba(255, 255, 255, 0.28)'
        : isLight
          ? 'rgba(20, 20, 22, 0.18)'
          : 'rgba(255, 255, 255, 0.09)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, isBar ? 12 : 22);
      ctx.lineTo(x, RULER_HEIGHT);
      ctx.stroke();

      if (isBar) {
        const barNum = Math.floor(b / beatsPerBar) + 1;
        ctx.fillStyle = isLight ? '#141416' : '#d4d4d8';
        ctx.font = '500 10.5px "IBM Plex Mono", monospace';
        ctx.fillText(String(barNum), x + 5, 22);
      }
    }

    ctx.strokeStyle = isLight ? 'rgba(20, 20, 22, 0.12)' : 'rgba(255, 255, 255, 0.08)';
    ctx.beginPath();
    ctx.moveTo(0, RULER_HEIGHT - 0.5);
    ctx.lineTo(width, RULER_HEIGHT - 0.5);
    ctx.stroke();

    // 6. Playhead
    const px = Math.round(playheadSec * pps - sLeft) + 0.5;
    if (px >= -10 && px <= width + 10) {
      const phColor = isLight ? '#141416' : '#f4f4f1';
      ctx.strokeStyle = phColor;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px, RULER_HEIGHT - 8);
      ctx.lineTo(px, height);
      ctx.stroke();

      ctx.fillStyle = phColor;
      drawRoundedRect(ctx, px - 5, RULER_HEIGHT - 12, 10, 10, 2);
      ctx.fill();
    }

    // 7. Live Collab peer playheads (bold line + ruler name flag) & high-contrast cursors
    const remotePeers = collab.peers;
    if (remotePeers.length > 0) {
      for (const peer of remotePeers) {
        const peerPx = Math.round(peer.positionSeconds * pps - sLeft) + 0.5;
        if (peerPx >= -24 && peerPx <= width + 24) {
          ctx.save();
          ctx.strokeStyle = peer.color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(peerPx, 0);
          ctx.lineTo(peerPx, height);
          ctx.stroke();

          // Ruler flag badge with peer name
          ctx.font = '700 9.5px "Plus Jakarta Sans", sans-serif';
          const flagLabel = peer.name.slice(0, 10).toUpperCase();
          const flagW = ctx.measureText(flagLabel).width + 10;
          drawRoundedRect(ctx, peerPx - 1, 2, flagW, 15, 4);
          ctx.fillStyle = peer.color;
          ctx.fill();
          ctx.fillStyle = isLightHex(peer.color) ? '#141416' : '#ffffff';
          ctx.textBaseline = 'middle';
          ctx.fillText(flagLabel, peerPx + 4, 9.5);
          ctx.textBaseline = 'alphabetic';
          ctx.restore();
        }

        if (peer.cursorX !== null && peer.cursorY !== null) {
          const cx = peer.cursorX * pps - sLeft;
          const cy = RULER_HEIGHT + peer.cursorY - sTop;
          if (cx >= -20 && cx <= width + 20 && cy >= 0 && cy <= height) {
            ctx.save();
            ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
            ctx.shadowBlur = 6;
            ctx.fillStyle = peer.color;
            ctx.strokeStyle = isLight ? '#ffffff' : '#141416';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(cx, cy + 16);
            ctx.lineTo(cx + 5, cy + 12);
            ctx.lineTo(cx + 12, cy + 12);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
            const tagW = ctx.measureText(peer.name).width + 12;
            drawRoundedRect(ctx, cx + 11, cy + 11, tagW, 18, 4);
            ctx.fillStyle = peer.color;
            ctx.fill();
            ctx.shadowBlur = 0;
            ctx.fillStyle = isLightHex(peer.color) ? '#141416' : '#ffffff';
            ctx.textBaseline = 'middle';
            ctx.fillText(peer.name, cx + 17, cy + 20);
            ctx.textBaseline = 'alphabetic';
            ctx.restore();
          }
        }
      }
    }
  });

  function isLightHex(hex: string): boolean {
    const clean = hex.replace('#', '');
    if (clean.length !== 6) return false;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.56;
  }

  function hexToRgba(hex: string, alpha: number): string {
    const clean = hex.replace('#', '');
    if (clean.length !== 6) return `rgba(165, 192, 255, ${alpha})`;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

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
    const trackIdx = project.getTrackIndexAtY(y - RULER_HEIGHT + project.scrollTop);
    const track = project.visibleTracks[trackIdx];
    if (!track) return null;

    const pps = project.pixelsPerSecond;
    const rowH = project.getTrackHeight(track);
    const padY = clipPadFor(rowH);
    const laneY = RULER_HEIGHT + project.getTrackTop(trackIdx) - project.scrollTop;
    const cy = laneY + padY;
    const ch = rowH - padY * 2;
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
    const trackIdx = project.getTrackIndexAtY(y - RULER_HEIGHT + project.scrollTop);
    const track = project.visibleTracks[trackIdx];
    if (!track) return null;

    const pps = project.pixelsPerSecond;
    const rowH = project.getTrackHeight(track);
    const padY = clipPadFor(rowH);
    const laneY = RULER_HEIGHT + project.getTrackTop(trackIdx) - project.scrollTop;
    const cy = laneY + padY;
    const ch = rowH - padY * 2;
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

    const trackIdx = project.getTrackIndexAtY(y - RULER_HEIGHT + project.scrollTop);
    const track = project.visibleTracks[trackIdx];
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

  function getSelectedAudioIds(): string[] {
    if (project.selectedClipIds.length > 0) return [...project.selectedClipIds];
    return project.selectedClipId ? [project.selectedClipId] : [];
  }

  function getSelectedMidiIds(): string[] {
    if (project.selectedMidiClipIds.length > 0) return [...project.selectedMidiClipIds];
    return project.selectedMidiClipId ? [project.selectedMidiClipId] : [];
  }

  function toggleAudioClipSelection(trackId: string, clipId: string) {
    const cur = getSelectedAudioIds();
    const idx = cur.indexOf(clipId);
    const next = idx >= 0 ? cur.filter((id) => id !== clipId) : [...cur, clipId];
    project.selectedClipIds = next;
    project.selectedClipId = next.length > 0 ? next[next.length - 1] : null;
    project.selectedTrackId = trackId;
  }

  function toggleMidiClipSelection(trackId: string, clipId: string) {
    const cur = getSelectedMidiIds();
    const idx = cur.indexOf(clipId);
    const next = idx >= 0 ? cur.filter((id) => id !== clipId) : [...cur, clipId];
    project.selectedMidiClipIds = next;
    project.selectedMidiClipId = next.length > 0 ? next[next.length - 1] : null;
    project.selectedTrackId = trackId;
  }

  function captureSelectedClipStarts(): {
    initialAudio: Map<string, { trackId: string; startTime: number }>;
    initialMidi: Map<string, { trackId: string; startTime: number }>;
  } {
    const audioSet = new Set(getSelectedAudioIds());
    const midiSet = new Set(getSelectedMidiIds());
    const initialAudio = new Map<string, { trackId: string; startTime: number }>();
    const initialMidi = new Map<string, { trackId: string; startTime: number }>();
    for (const track of project.tracks) {
      for (const c of track.clips) {
        if (audioSet.has(c.id)) initialAudio.set(c.id, { trackId: track.id, startTime: c.startTime });
      }
      for (const mc of track.midiClips ?? []) {
        if (midiSet.has(mc.id)) initialMidi.set(mc.id, { trackId: track.id, startTime: mc.startTime });
      }
    }
    return { initialAudio, initialMidi };
  }

  function handlePointerDown(e: PointerEvent) {
    if (!canvasEl) return;
    // Middle-click (button 1) pans the entire timeline horizontally & vertically
    if (e.button === 1) {
      e.preventDefault();
      contextMenu = null;
      const { x, y } = getPointerCoords(e);
      dragMode = {
        type: 'pan',
        startX: x,
        startY: y,
        startScrollLeft: scrollLeft,
        startScrollTop: project.scrollTop,
      };
      cursorStyle = 'grabbing';
      canvasEl.setPointerCapture(e.pointerId);
      return;
    }
    if (e.button !== 0) return;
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

    // 1.5 Automation Mode pointer handling
    if (project.automationMode && y > RULER_HEIGHT) {
      const trackIdx = project.getTrackIndexAtY(y - RULER_HEIGHT + project.scrollTop);
      const track = project.visibleTracks[trackIdx];
      if (!track) return;
      project.selectTrack(track.id, 'single');

      const paramId = track.activeAutomationParam ?? 'volume';
      const params = getTrackAutomatableParams(track);
      const meta = params.find((p) => p.id === paramId) ?? params[0];
      const rowH = project.getTrackHeight(track);
      const laneY = RULER_HEIGHT + project.getTrackTop(trackIdx) - project.scrollTop;
      const padY = 8;
      const innerH = rowH - padY * 2;
      const valToY = (v: number) =>
        laneY + padY + (1 - Math.max(0, Math.min(1, (v - meta.min) / (meta.max - meta.min || 1)))) * innerH;
      const yToVal = (py: number) => {
        const norm = Math.max(0, Math.min(1, 1 - (py - (laneY + padY)) / innerH));
        return meta.min + norm * (meta.max - meta.min);
      };

      const pts = track.automations?.[meta.id] ?? [];
      const hitPt = pts.find((pt) => {
        const px = pt.timeSec * project.pixelsPerSecond - scrollLeft;
        const py = valToY(pt.value);
        return Math.hypot(x - px, y - py) <= 9;
      });

      if (hitPt) {
        project.pushHistory();
        dragMode = {
          type: 'autoPoint',
          trackId: track.id,
          paramId: meta.id,
          pointId: hitPt.id,
          trackIdx,
        };
        fadeHud = { x: x + 10, y: Math.max(RULER_HEIGHT + 6, y - 24), text: `${meta.label}: ${meta.format(hitPt.value)}` };
      } else {
        const tSec = maybeSnap(sec, e.altKey);
        const val = yToVal(y);
        const created = project.addAutomationPoint(track.id, meta.id, tSec, val);
        if (created) {
          dragMode = {
            type: 'autoPoint',
            trackId: track.id,
            paramId: meta.id,
            pointId: created.id,
            trackIdx,
          };
          fadeHud = { x: x + 10, y: Math.max(RULER_HEIGHT + 6, y - 24), text: `${meta.label}: ${meta.format(val)}` };
        }
      }
      canvasEl.setPointerCapture(e.pointerId);
      return;
    }

    // 2. Track / Clip hit test
    const toggleMod = e.ctrlKey || e.metaKey || e.shiftKey;
    const midiHit = hitTestMidiClip(x, y);
    if (midiHit) {
      if (midiHit.rightEdge) {
        project.selectMidiClip(midiHit.track.id, midiHit.clip.id, false);
        project.pushHistory();
        dragMode = {
          type: 'trimMidiRight',
          clipId: midiHit.clip.id,
          clipStart: midiHit.clip.startTime,
        };
      } else if (toggleMod) {
        toggleMidiClipSelection(midiHit.track.id, midiHit.clip.id);
        return;
      } else {
        const curMidi = getSelectedMidiIds();
        if (!curMidi.includes(midiHit.clip.id)) {
          project.selectMidiClip(midiHit.track.id, midiHit.clip.id, false);
        } else {
          project.selectedTrackId = midiHit.track.id;
          project.selectedMidiClipId = midiHit.clip.id;
        }
        project.pushHistory();
        const { initialAudio, initialMidi } = captureSelectedClipStarts();
        dragMode = {
          type: 'moveMidiClip',
          clipId: midiHit.clip.id,
          grabOffsetSec: sec - midiHit.clip.startTime,
          anchorStart: midiHit.clip.startTime,
          initialAudio,
          initialMidi,
        };
      }
      canvasEl.setPointerCapture(e.pointerId);
      return;
    }

    const hit = hitTestClip(x, y);
    if (!hit) {
      // Start marquee clip selection; if user barely drags (<4px), pointerup seeks playhead
      dragMode = {
        type: 'marqueeClips',
        startX: x,
        startY: y,
        curX: x,
        curY: y,
        additive: toggleMod,
        baseAudio: toggleMod ? getSelectedAudioIds() : [],
        baseMidi: toggleMod ? getSelectedMidiIds() : [],
        startSec: maybeSnap(sec, e.altKey),
      };
      canvasEl.setPointerCapture(e.pointerId);
      return;
    }

    // Split tool click
    if (project.activeTool === 'split') {
      const cutSec = maybeSnap(sec, e.altKey);
      project.splitClipAt(hit.clip.id, cutSec);
      return;
    }

    if (hit.zone === 'fadeIn') {
      project.selectClip(hit.track.id, hit.clip.id);
      project.pushHistory();
      dragMode = { type: 'fadeIn', clipId: hit.clip.id, clipStart: hit.clip.startTime };
    } else if (hit.zone === 'fadeOut') {
      project.selectClip(hit.track.id, hit.clip.id);
      project.pushHistory();
      dragMode = {
        type: 'fadeOut',
        clipId: hit.clip.id,
        clipEnd: hit.clip.startTime + hit.clip.duration,
      };
    } else if (hit.zone === 'leftEdge') {
      project.selectClip(hit.track.id, hit.clip.id);
      project.pushHistory();
      dragMode = { type: 'trimLeft', clipId: hit.clip.id };
    } else if (hit.zone === 'rightEdge') {
      project.selectClip(hit.track.id, hit.clip.id);
      project.pushHistory();
      dragMode = {
        type: 'trimRight',
        clipId: hit.clip.id,
        clipStart: hit.clip.startTime,
      };
    } else if (toggleMod) {
      toggleAudioClipSelection(hit.track.id, hit.clip.id);
      return;
    } else {
      const curAudio = getSelectedAudioIds();
      if (!curAudio.includes(hit.clip.id)) {
        project.selectClip(hit.track.id, hit.clip.id);
      } else {
        project.selectedTrackId = hit.track.id;
        project.selectedClipId = hit.clip.id;
      }
      project.pushHistory();
      const { initialAudio, initialMidi } = captureSelectedClipStarts();
      dragMode = {
        type: 'moveClip',
        clipId: hit.clip.id,
        grabOffsetSec: sec - hit.clip.startTime,
        anchorStart: hit.clip.startTime,
        initialAudio,
        initialMidi,
      };
    }

    canvasEl.setPointerCapture(e.pointerId);
  }

  function handlePointerMove(e: PointerEvent) {
    if (!canvasEl) return;
    const { x, y, sec } = getPointerCoords(e);
    if (collab.connected) {
      collab.updateCursor(sec, y > RULER_HEIGHT ? y - RULER_HEIGHT + project.scrollTop : null);
    }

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
      const midiHit = !hit ? hitTestMidiClip(x, y) : null;
      hoverClipId = hit?.clip.id ?? null;
      hoverMidiClipId = midiHit?.clip.id ?? null;
      if (project.activeTool === 'split' && hit) {
        cursorStyle = 'col-resize';
        hoverSplit = { trackIdx: hit.trackIdx, sec: maybeSnap(sec, e.altKey) };
        return;
      }
      hoverSplit = null;

      if (!hit) {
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
      case 'pan': {
        cursorStyle = 'grabbing';
        const dx = x - dragMode.startX;
        const dy = y - dragMode.startY;
        scrollLeft = Math.max(0, dragMode.startScrollLeft - dx);
        const maxScrollY = Math.max(
          0,
          project.getTotalTracksHeight() + 120 - (height - RULER_HEIGHT),
        );
        project.scrollTop = Math.max(0, Math.min(maxScrollY, dragMode.startScrollTop - dy));
        break;
      }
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
      case 'marqueeClips': {
        cursorStyle = 'crosshair';
        const curX = x;
        const curY = Math.max(RULER_HEIGHT, y);
        dragMode = { ...dragMode, curX, curY };
        const rx1 = Math.min(dragMode.startX, curX);
        const rx2 = Math.max(dragMode.startX, curX);
        const ry1 = Math.min(dragMode.startY, curY);
        const ry2 = Math.max(dragMode.startY, curY);

        if (rx2 - rx1 > 3 || ry2 - ry1 > 3) {
          const pps = project.pixelsPerSecond;
          const nextAudio = new Set<string>(dragMode.baseAudio);
          const nextMidi = new Set<string>(dragMode.baseMidi);
          project.visibleTracks.forEach((track, i) => {
            const rowH = project.getTrackHeight(track);
            const padY = clipPadFor(rowH);
            const laneY = RULER_HEIGHT + project.getTrackTop(i) - project.scrollTop;
            const cy1 = laneY + padY;
            const cy2 = laneY + rowH - padY;
            if (cy2 < ry1 || cy1 > ry2) return;
            for (const c of track.clips) {
              const cx1 = c.startTime * pps - scrollLeft;
              const cx2 = cx1 + Math.max(14, c.duration * pps);
              if (cx2 >= rx1 && cx1 <= rx2) nextAudio.add(c.id);
            }
            for (const mc of track.midiClips ?? []) {
              const cx1 = mc.startTime * pps - scrollLeft;
              const cx2 = cx1 + Math.max(18, mc.duration * pps);
              if (cx2 >= rx1 && cx1 <= rx2) nextMidi.add(mc.id);
            }
          });
          const aArr = [...nextAudio];
          const mArr = [...nextMidi];
          project.selectedClipIds = aArr;
          project.selectedClipId = aArr.length > 0 ? aArr[aArr.length - 1] : null;
          project.selectedMidiClipIds = mArr;
          project.selectedMidiClipId = mArr.length > 0 ? mArr[mArr.length - 1] : null;
        }
        break;
      }
      case 'moveClip': {
        cursorStyle = 'grabbing';
        const rawStart = Math.max(0, sec - dragMode.grabOffsetSec);
        const nextStart = maybeSnap(rawStart, bypassSnap);
        const totalSel = dragMode.initialAudio.size + dragMode.initialMidi.size;
        if (totalSel > 1) {
          const deltaSec = nextStart - dragMode.anchorStart;
          for (const [id, info] of dragMode.initialAudio) {
            project.moveClip(id, info.trackId, Math.max(0, info.startTime + deltaSec));
          }
          for (const [id, info] of dragMode.initialMidi) {
            project.moveMidiClip(id, info.trackId, Math.max(0, info.startTime + deltaSec));
          }
        } else {
          const trackIdx = Math.max(
            0,
            Math.min(
              project.visibleTracks.length - 1,
              project.getTrackIndexAtY(y - RULER_HEIGHT + project.scrollTop),
            ),
          );
          const targetTrack = project.visibleTracks[trackIdx];
          if (targetTrack) {
            project.moveClip(dragMode.clipId, targetTrack.id, nextStart);
          }
        }
        break;
      }
      case 'moveMidiClip': {
        cursorStyle = 'grabbing';
        const rawStart = Math.max(0, sec - dragMode.grabOffsetSec);
        const nextStart = maybeSnap(rawStart, bypassSnap);
        const totalSel = dragMode.initialAudio.size + dragMode.initialMidi.size;
        if (totalSel > 1) {
          const deltaSec = nextStart - dragMode.anchorStart;
          for (const [id, info] of dragMode.initialAudio) {
            project.moveClip(id, info.trackId, Math.max(0, info.startTime + deltaSec));
          }
          for (const [id, info] of dragMode.initialMidi) {
            project.moveMidiClip(id, info.trackId, Math.max(0, info.startTime + deltaSec));
          }
        } else {
          const trackIdx = Math.max(
            0,
            Math.min(
              project.visibleTracks.length - 1,
              project.getTrackIndexAtY(y - RULER_HEIGHT + project.scrollTop),
            ),
          );
          const targetTrack = project.visibleTracks[trackIdx];
          if (targetTrack) {
            project.moveMidiClip(dragMode.clipId, targetTrack.id, nextStart);
          }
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
      case 'autoPoint': {
        const track = project.tracks.find((t) => t.id === dragMode!.trackId);
        if (!track) break;
        const params = getTrackAutomatableParams(track);
        const meta = params.find((p) => p.id === dragMode!.paramId) ?? params[0];
        const rowH = project.getTrackHeight(track);
        const laneY = RULER_HEIGHT + project.getTrackTop(dragMode.trackIdx) - project.scrollTop;
        const padY = 8;
        const innerH = rowH - padY * 2;
        const norm = Math.max(0, Math.min(1, 1 - (y - (laneY + padY)) / innerH));
        const val = meta.min + norm * (meta.max - meta.min);
        const tSec = maybeSnap(sec, bypassSnap);
        project.updateAutomationPoint(dragMode.trackId, dragMode.paramId, dragMode.pointId, tSec, val);
        fadeHud = { x: x + 10, y: Math.max(RULER_HEIGHT + 6, y - 24), text: `${meta.label}: ${meta.format(val)}` };
        break;
      }
    }
  }

  function handlePointerUp(e: PointerEvent) {
    if (dragMode && canvasEl) {
      if (dragMode.type === 'marqueeClips') {
        const dx = Math.abs(dragMode.curX - dragMode.startX);
        const dy = Math.abs(dragMode.curY - dragMode.startY);
        if (dx < 4 && dy < 4) {
          if (!dragMode.additive) {
            project.selectedClipIds = [];
            project.selectedClipId = null;
            project.selectedMidiClipIds = [];
            project.selectedMidiClipId = null;
          }
          const trackIdx = project.getTrackIndexAtY(dragMode.startY - RULER_HEIGHT + project.scrollTop);
          const track = project.visibleTracks[trackIdx];
          if (track) project.selectedTrackId = track.id;
          project.seek(dragMode.startSec);
        }
      }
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

    // Right-clicking an automation breakpoint deletes it
    if (project.automationMode && y > RULER_HEIGHT) {
      const trackIdx = project.getTrackIndexAtY(y - RULER_HEIGHT + project.scrollTop);
      const track = project.visibleTracks[trackIdx];
      if (track) {
        const paramId = track.activeAutomationParam ?? 'volume';
        const params = getTrackAutomatableParams(track);
        const meta = params.find((p) => p.id === paramId) ?? params[0];
        const rowH = project.getTrackHeight(track);
        const laneY = RULER_HEIGHT + project.getTrackTop(trackIdx) - project.scrollTop;
        const padY = 8;
        const innerH = rowH - padY * 2;
        const pts = track.automations?.[meta.id] ?? [];
        const hitPt = pts.find((pt) => {
          const px = pt.timeSec * project.pixelsPerSecond - scrollLeft;
          const py =
            laneY + padY + (1 - Math.max(0, Math.min(1, (pt.value - meta.min) / (meta.max - meta.min || 1)))) * innerH;
          return Math.hypot(x - px, y - py) <= 10;
        });
        if (hitPt) {
          project.deleteAutomationPoint(track.id, meta.id, hitPt.id);
          return;
        }
      }
    }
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
        project.visibleTracks.length - 1,
        project.getTrackIndexAtY(y - RULER_HEIGHT + project.scrollTop),
      ),
    );
    const clickedTrack = project.visibleTracks[trackIdx] ?? null;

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

    if (e.altKey) {
      e.preventDefault();
      const deltaPx = e.deltaY < 0 ? 12 : -12;
      const avg =
        project.visibleTracks.length > 0
          ? project.getTotalTracksHeight() / project.visibleTracks.length
          : 68;
      project.setAllTracksHeight(avg + deltaPx);
      return;
    }

    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey) {
      const delta = e.shiftKey ? e.deltaY : e.deltaX;
      scrollLeft = Math.max(0, scrollLeft + delta);
    } else {
      const maxScrollY = Math.max(
        0,
        project.getTotalTracksHeight() + 120 - (height - RULER_HEIGHT),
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
        project.visibleTracks.length - 1,
        project.getTrackIndexAtY(y - RULER_HEIGHT + project.scrollTop),
      ),
    );
    const targetTrack = project.visibleTracks[trackIndex];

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
    onauxclick={(e) => {
      if (e.button === 1) e.preventDefault();
    }}
    onpointerleave={() => {
      hoverSplit = null;
      hoverClipId = null;
      hoverMidiClipId = null;
      if (collab.connected) collab.updateCursor(null, null);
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
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="snap-wrap" onpointerdown={(e) => e.stopPropagation()}>
      <button
        class="grid-pill mono"
        onclick={() => (snapMenuOpen = !snapMenuOpen)}
        title="Snap Division Presets (Ctrl+1 / Ctrl+2 / Ctrl+4)"
      >
        {project.snapEnabled ? project.gridLabel : 'Off'}
      </button>

      {#if snapMenuOpen}
        <div class="snap-menu">
          {#each SNAP_PRESETS as preset}
            <button
              class="snap-opt mono"
              class:active={preset.value === null
                ? !project.snapEnabled
                : project.snapEnabled && Math.abs(project.snapDivision - preset.value) < 0.001}
              onclick={() => {
                if (preset.value === null) {
                  project.snapEnabled = false;
                } else {
                  project.snapEnabled = true;
                  project.snapDivision = preset.value;
                }
                snapMenuOpen = false;
              }}
            >
              {preset.label}
            </button>
          {/each}
        </div>
      {/if}
    </div>
    <div class="sep"></div>
    <button class="zoom-btn" onclick={() => project.zoomOut()} title="Zoom Out (-)">
      <Icons name="zoomOut" size={14} />
    </button>
    <button class="zoom-btn" onclick={() => project.zoomIn()} title="Zoom In (+)">
      <Icons name="zoomIn" size={14} />
    </button>
  </div>

  {#if renamingClip}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="rename-popover"
      style:left={`${Math.min(renamingClip.x, width + 180)}px`}
      style:top={`${Math.max(40, renamingClip.y - 12)}px`}
      onpointerdown={(e) => e.stopPropagation()}
    >
      <label class="rename-label" for="clip-rename-input">Rename Clip</label>
      <div class="rename-row">
        <input
          id="clip-rename-input"
          bind:this={renameInputEl}
          class="rename-input"
          type="text"
          bind:value={renameDraft}
          onkeydown={(e) => {
            if (e.key === 'Enter') commitRenameClip();
            else if (e.key === 'Escape') cancelRenameClip();
          }}
        />
        <button class="rename-btn primary" onclick={commitRenameClip}>Save</button>
        <button class="rename-btn" onclick={cancelRenameClip}>Cancel</button>
      </div>
    </div>
  {/if}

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
        {@const menuX = contextMenu.x}
        {@const menuY = contextMenu.y}
        <button
          class="ctx-item"
          onclick={() => startRenameClip('audio', cid, menuX, menuY)}
        >
          <span>Rename</span>
        </button>
        {#if collab.connected}
          <button
            class="ctx-item"
            onclick={() => {
              for (const t of project.tracks) {
                const c = t.clips.find((x) => x.id === cid);
                if (c) {
                  collab.addChatRef({
                    kind: 'audioClip',
                    label: c.name,
                    sublabel: t.name,
                    color: boostAccent(t.color),
                    trackId: t.id,
                    clipId: c.id,
                    timeSec: c.startTime,
                  });
                  break;
                }
              }
              contextMenu = null;
            }}
          >
            <span>Reference in Chat</span>
          </button>
        {/if}
        <div class="ctx-sep"></div>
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
            contextMenu = null;
            project.askConfirm({
              title: 'DELETE CLIP?',
              message: 'Remove this audio clip from the timeline? You can undo with Ctrl+Z.',
              confirmLabel: 'Delete Clip',
              onConfirm: () => project.deleteClip(cid),
            });
          }}
        >
          <span>Delete</span><kbd>Del</kbd>
        </button>
      {:else if contextMenu.midiClipId}
        {@const mcid = contextMenu.midiClipId}
        {@const mtid = contextMenu.trackId}
        {@const menuX = contextMenu.x}
        {@const menuY = contextMenu.y}
        <button
          class="ctx-item"
          onclick={() => {
            if (mtid) project.selectMidiClip(mtid, mcid, true);
            contextMenu = null;
          }}
        >
          <span>Open in Piano Roll</span><kbd>Dbl-Click</kbd>
        </button>
        <button
          class="ctx-item"
          onclick={() => startRenameClip('midi', mcid, menuX, menuY)}
        >
          <span>Rename</span>
        </button>
        {#if collab.connected}
          <button
            class="ctx-item"
            onclick={() => {
              for (const t of project.tracks) {
                const mc = (t.midiClips ?? []).find((x) => x.id === mcid);
                if (mc) {
                  collab.addChatRef({
                    kind: 'midiClip',
                    label: mc.name,
                    sublabel: t.name,
                    color: boostAccent(t.color),
                    trackId: t.id,
                    clipId: mc.id,
                    timeSec: mc.startTime,
                  });
                  break;
                }
              }
              contextMenu = null;
            }}
          >
            <span>Reference in Chat</span>
          </button>
        {/if}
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
            contextMenu = null;
            project.askConfirm({
              title: 'DELETE MIDI CLIP?',
              message: 'Remove this MIDI clip from the timeline? You can undo with Ctrl+Z.',
              confirmLabel: 'Delete Clip',
              onConfirm: () => project.deleteMidiClip(mcid),
            });
          }}
        >
          <span>Delete</span><kbd>Del</kbd>
        </button>
      {:else}
        {@const targetTrackId = contextMenu.trackId ?? undefined}
        {@const clickedTrack = project.visibleTracks.find((t) => t.id === targetTrackId)}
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
        {#if collab.connected}
          <button
            class="ctx-item"
            onclick={() => {
              const beat = clickTime / project.beatDurationSeconds;
              const bar = Math.floor(beat / project.timeSigNumerator) + 1;
              const sub = Math.floor(beat % project.timeSigNumerator) + 1;
              collab.addChatRef({
                kind: 'time',
                label: `Bar ${bar}.${sub}`,
                sublabel: clickedTrack ? clickedTrack.name : 'Timeline',
                color: clickedTrack ? boostAccent(clickedTrack.color) : '#5c8dff',
                trackId: clickedTrack?.id,
                timeSec: clickTime,
              });
              contextMenu = null;
            }}
          >
            <span>Reference Bar in Chat</span>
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
    bottom: 72px;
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

  .snap-wrap {
    position: relative;
  }

  .snap-menu {
    position: absolute;
    bottom: calc(100% + 8px);
    right: 0;
    min-width: 92px;
    background: var(--bg-elevated);
    border-radius: 6px;
    padding: 4px;
    box-shadow: var(--shadow-popover);
    z-index: 220;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .snap-opt {
    padding: 5px 10px;
    border-radius: 5px;
    font-size: 11px;
    text-align: left;
    color: var(--text-secondary);
  }

  .snap-opt:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .snap-opt.active {
    background: var(--text-primary);
    color: var(--text-inverse);
    font-weight: 700;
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

  .rename-popover {
    position: fixed;
    min-width: 240px;
    background: var(--bg-elevated);
    border: 1px solid var(--border-default);
    border-radius: var(--radius-md);
    padding: 8px 10px;
    box-shadow: var(--shadow-popover);
    z-index: 250;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .rename-label {
    font-size: 10.5px;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--text-muted);
  }

  .rename-row {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .rename-input {
    flex: 1;
    min-width: 0;
    background: rgba(18, 16, 24, 0.8);
    border: 1px solid var(--border-default);
    border-radius: 5px;
    padding: 5px 8px;
    font-size: 12px;
    color: var(--text-primary);
    outline: none;
  }

  .rename-input:focus {
    border-color: var(--accent-blue, #a5c0ff);
  }

  .rename-btn {
    padding: 5px 8px;
    border-radius: 5px;
    font-size: 11px;
    font-weight: 600;
    color: var(--text-secondary);
    background: rgba(255, 255, 255, 0.06);
  }

  .rename-btn:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .rename-btn.primary {
    background: #a5c0ff;
    color: #17151d;
  }

  .rename-btn.primary:hover {
    filter: brightness(1.06);
  }
</style>
