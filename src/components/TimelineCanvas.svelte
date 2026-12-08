<script lang="ts">
  import { onMount } from 'svelte';
  import { project } from '../state/project.svelte';
  import Icons from './Icons.svelte';

  const RULER_HEIGHT = 30;
  const ROW_HEIGHT = 84;
  const CLIP_PAD_Y = 8;

  let containerEl = $state<HTMLDivElement | null>(null);
  let canvasEl = $state<HTMLCanvasElement | null>(null);
  let width = $state(800);
  let height = $state(500);
  let scrollLeft = $state(0);
  let isScrubbing = $state(false);
  let isDragOver = $state(false);

  onMount(() => {
    if (!containerEl) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        width = Math.max(200, Math.floor(entry.contentRect.width));
        height = Math.max(200, Math.floor(entry.contentRect.height));
      }
    });
    ro.observe(containerEl);
    return () => ro.disconnect();
  });

  // Reactive Canvas draw whenever view, transport, tracks, or clips change
  $effect(() => {
    const canvas = canvasEl;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Read reactive dependencies explicitly
    const pps = project.pixelsPerSecond;
    const beatDur = project.beatDurationSeconds;
    const beatsPerBar = project.timeSigNumerator;
    const tracks = project.tracks;
    const playheadSec = project.positionSeconds;
    const selectedTrackId = project.selectedTrackId;
    const selectedClipId = project.selectedClipId;
    const isLooping = project.isLooping;
    const loopStart = project.loopStart;
    const loopEnd = project.loopEnd;
    const sLeft = scrollLeft;
    const sTop = project.scrollTop;

    // 1. Background
    ctx.fillStyle = '#141416';
    ctx.fillRect(0, 0, width, height);

    // 2. Track lane backgrounds & horizontal dividers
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

    // 3. Vertical beat & bar gridlines
    const startSec = sLeft / pps;
    const endSec = (sLeft + width) / pps;
    const firstBeat = Math.max(0, Math.floor(startSec / beatDur));
    const lastBeat = Math.ceil(endSec / beatDur);

    for (let b = firstBeat; b <= lastBeat; b++) {
      const sec = b * beatDur;
      const x = Math.round(sec * pps - sLeft) + 0.5;
      const isBar = b % beatsPerBar === 0;

      ctx.strokeStyle = isBar
        ? 'rgba(255, 255, 255, 0.095)'
        : 'rgba(255, 255, 255, 0.032)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, RULER_HEIGHT);
      ctx.lineTo(x, height);
      ctx.stroke();
    }

    // 4. Audio Clips (Screenshot 1 clean rounded waveform capsules)
    tracks.forEach((track, i) => {
      const laneY = RULER_HEIGHT + i * ROW_HEIGHT - sTop;
      if (laneY + ROW_HEIGHT < RULER_HEIGHT || laneY > height) return;

      for (const clip of track.clips) {
        const cx = clip.startTime * pps - sLeft;
        const cw = Math.max(18, clip.duration * pps);
        if (cx + cw < 0 || cx > width) continue;

        const cy = laneY + CLIP_PAD_Y;
        const ch = ROW_HEIGHT - CLIP_PAD_Y * 2;
        const isSelected = clip.id === selectedClipId;

        // Clip rounded body
        drawRoundedRect(ctx, cx, cy, cw, ch, 10);
        ctx.fillStyle = isSelected ? '#232329' : '#1b1b20';
        ctx.fill();

        // Subtle color tint strip at top
        ctx.save();
        drawRoundedRect(ctx, cx, cy, cw, ch, 10);
        ctx.clip();

        // Waveform vertical bars (mirrored like Ref 1)
        const peaks = clip.peaks;
        if (peaks.length > 0) {
          const barSpacing = 4;
          const barWidth = 2;
          const innerPadX = 10;
          const usableW = Math.max(4, cw - innerPadX * 2);
          const barCount = Math.max(1, Math.floor(usableW / barSpacing));
          const midY = cy + ch / 2 + 4;
          const maxAmp = (ch - 26) / 2;

          ctx.fillStyle = isSelected
            ? 'rgba(245, 245, 248, 0.92)'
            : 'rgba(225, 225, 232, 0.58)';

          for (let k = 0; k < barCount; k++) {
            const normIdx = k / barCount;
            const peakIdx = clip.reversed
              ? Math.floor((1 - normIdx) * (peaks.length - 1))
              : Math.floor(normIdx * (peaks.length - 1));
            const amp = Math.max(0.08, peaks[peakIdx] ?? 0.1);
            const bh = Math.max(3, amp * maxAmp * 2);
            const bx = cx + innerPadX + k * barSpacing;
            drawRoundedRect(ctx, bx, midY - bh / 2, barWidth, bh, 1);
            ctx.fill();
          }
        }

        // Fade-in / Fade-out visual ramps
        if (clip.fadeIn > 0) {
          const fw = Math.min(cw * 0.5, clip.fadeIn * pps);
          ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + fw, cy);
          ctx.lineTo(cx, cy + ch);
          ctx.closePath();
          ctx.fill();
        }
        if (clip.fadeOut > 0) {
          const fw = Math.min(cw * 0.5, clip.fadeOut * pps);
          ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
          ctx.beginPath();
          ctx.moveTo(cx + cw, cy);
          ctx.lineTo(cx + cw - fw, cy);
          ctx.lineTo(cx + cw, cy + ch);
          ctx.closePath();
          ctx.fill();
        }

        // Clip title pill inside top-left
        ctx.fillStyle = track.color;
        ctx.beginPath();
        ctx.arc(cx + 12, cy + 12, 3, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = isSelected ? '#f4f4f6' : '#a1a1aa';
        ctx.font = '500 11px "DM Sans", sans-serif';
        ctx.fillText(clip.name, cx + 20, cy + 16, Math.max(20, cw - 28));

        ctx.restore();

        // Clip border
        drawRoundedRect(ctx, cx + 0.5, cy + 0.5, cw - 1, ch - 1, 10);
        ctx.strokeStyle = isSelected ? '#f4f4f6' : 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = isSelected ? 1.5 : 1;
        ctx.stroke();
      }
    });

    ctx.restore();

    // 5. Top Ruler
    ctx.fillStyle = '#18181b';
    ctx.fillRect(0, 0, width, RULER_HEIGHT);

    // Loop range highlight on ruler
    if (isLooping) {
      const lx = loopStart * pps - sLeft;
      const lw = (loopEnd - loopStart) * pps;
      ctx.fillStyle = 'rgba(122, 179, 255, 0.18)';
      ctx.fillRect(lx, 0, lw, RULER_HEIGHT);
      ctx.fillStyle = '#7ab3ff';
      ctx.fillRect(lx, 0, lw, 2);
    }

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
      ctx.moveTo(x, isBar ? 8 : 20);
      ctx.lineTo(x, RULER_HEIGHT);
      ctx.stroke();

      if (isBar) {
        const barNum = Math.floor(b / beatsPerBar) + 1;
        ctx.fillStyle = '#a1a1aa';
        ctx.font = '500 11px "JetBrains Mono", monospace';
        ctx.fillText(String(barNum), x + 6, 18);
      }
    }

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.beginPath();
    ctx.moveTo(0, RULER_HEIGHT - 0.5);
    ctx.lineTo(width, RULER_HEIGHT - 0.5);
    ctx.stroke();

    // 6. Playhead line + top pill cap (Ref 1 style)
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

  function pointerToTime(e: PointerEvent): number {
    if (!canvasEl) return 0;
    const rect = canvasEl.getBoundingClientRect();
    const x = e.clientX - rect.left + scrollLeft;
    return Math.max(0, x / project.pixelsPerSecond);
  }

  function handlePointerDown(e: PointerEvent) {
    if (!canvasEl) return;
    const rect = canvasEl.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    // Click in ruler => seek playhead
    if (y <= RULER_HEIGHT) {
      isScrubbing = true;
      canvasEl.setPointerCapture(e.pointerId);
      const sec = pointerToTime(e);
      project.seek(project.snapEnabled ? project.snapTime(sec) : sec);
      return;
    }

    // Hit-test track lane & clips
    const trackIndex = Math.floor((y - RULER_HEIGHT + project.scrollTop) / ROW_HEIGHT);
    const track = project.tracks[trackIndex];
    if (!track) return;

    const clickSec = (x + scrollLeft) / project.pixelsPerSecond;
    const hitClip = track.clips.find(
      (c) => clickSec >= c.startTime && clickSec <= c.startTime + c.duration,
    );

    if (hitClip) {
      project.selectClip(track.id, hitClip.id);
    } else {
      project.selectClip(track.id, null);
    }
  }

  function handlePointerMove(e: PointerEvent) {
    if (!isScrubbing) return;
    const sec = pointerToTime(e);
    project.seek(project.snapEnabled ? project.snapTime(sec) : sec);
  }

  function handlePointerUp(e: PointerEvent) {
    if (isScrubbing && canvasEl) {
      isScrubbing = false;
      canvasEl.releasePointerCapture(e.pointerId);
    }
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
    onpointerdown={handlePointerDown}
    onpointermove={handlePointerMove}
    onpointerup={handlePointerUp}
    onwheel={handleWheel}
  ></canvas>

  {#if isDragOver}
    <div class="drop-overlay">
      <Icons name="upload" size={22} />
      <span>Drop audio clip onto track</span>
    </div>
  {/if}

  <!-- Floating zoom controls -->
  <div class="zoom-controls">
    <button class="zoom-btn" onclick={() => project.zoomOut()} title="Zoom Out">
      <Icons name="zoomOut" size={14} />
    </button>
    <button class="zoom-btn" onclick={() => project.zoomIn()} title="Zoom In">
      <Icons name="zoomIn" size={14} />
    </button>
  </div>
</div>

<style>
  .timeline-wrap {
    flex: 1;
    position: relative;
    overflow: hidden;
    background: #141416;
  }

  .timeline-canvas {
    display: block;
    width: 100%;
    height: 100%;
    cursor: default;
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

  .zoom-controls {
    position: absolute;
    bottom: 12px;
    right: 14px;
    display: flex;
    gap: 2px;
    background: rgba(24, 24, 27, 0.88);
    backdrop-filter: blur(8px);
    border: 1px solid var(--border-default);
    border-radius: var(--radius-sm);
    padding: 3px;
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
</style>
