<script lang="ts">
  import { project } from '../state/project.svelte';
  import { exportAudio } from '../state/projectIO';
  import CustomSelect from './ui/CustomSelect.svelte';

  let range = $state<'project' | 'loop'>('project');
  let bitDepth = $state<'16' | '24'>('16');
  let sampleRate = $state<'44100' | '48000'>('44100');
  let stems = $state(false);
  let busy = $state(false);
  let status = $state('');

  const rangeOptions = [
    { value: 'project', label: 'Entire project' },
    { value: 'loop', label: 'Loop region only' },
  ];
  const bitOptions = [
    { value: '16', label: '16-bit PCM' },
    { value: '24', label: '24-bit PCM' },
  ];
  const rateOptions = [
    { value: '44100', label: '44.1 kHz' },
    { value: '48000', label: '48 kHz' },
  ];

  async function run() {
    busy = true;
    try {
      await exportAudio(
        {
          range,
          bitDepth: Number(bitDepth) as 16 | 24,
          sampleRate: Number(sampleRate) as 44100 | 48000,
          stems,
        },
        (msg) => (status = msg),
      );
      project.exportDialogOpen = false;
    } catch (err) {
      console.error(err);
      project.showToast('Export failed');
    } finally {
      busy = false;
      status = '';
    }
  }

  function close() {
    if (!busy) project.exportDialogOpen = false;
  }
</script>

{#if project.exportDialogOpen}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="scrim" onclick={close}>
    <div class="modal" onclick={(e) => e.stopPropagation()}>
      <h2 class="modal-title">Export Audio</h2>
      <p class="modal-sub">
        Bounce "{project.name}" to a studio-quality WAV — instruments, FX and mixer included.
      </p>

      <div class="field">
        <span class="lbl">Range</span>
        <CustomSelect value={range} options={rangeOptions} onchange={(v) => (range = v as typeof range)} />
      </div>
      <div class="row">
        <div class="field">
          <span class="lbl">Bit depth</span>
          <CustomSelect value={bitDepth} options={bitOptions} onchange={(v) => (bitDepth = v as typeof bitDepth)} />
        </div>
        <div class="field">
          <span class="lbl">Sample rate</span>
          <CustomSelect value={sampleRate} options={rateOptions} onchange={(v) => (sampleRate = v as typeof sampleRate)} />
        </div>
      </div>

      <div class="toggle-row">
        <div>
          <div class="t-title">Also export stems</div>
          <div class="t-sub">One WAV per track (your browser may ask to allow multiple downloads)</div>
        </div>
        <button class="switch" class:on={stems} onclick={() => (stems = !stems)} aria-label="Toggle stems">
          <span class="knob"></span>
        </button>
      </div>

      {#if busy}
        <div class="progress mono">{status || 'Working…'}</div>
      {/if}

      <div class="btns">
        <button class="btn ghost" onclick={close} disabled={busy}>Cancel</button>
        <button class="btn primary" onclick={run} disabled={busy}>
          {busy ? 'Rendering…' : 'Export WAV'}
        </button>
      </div>
    </div>
  </div>
{/if}

<style>
  .scrim {
    position: fixed;
    inset: 0;
    background: rgba(12, 8, 22, 0.62);
    backdrop-filter: blur(6px);
    z-index: 500;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .modal {
    width: 400px;
    background: var(--bg-panel);
    border: 1px solid var(--border-default);
    border-radius: var(--radius-lg);
    padding: 24px;
    box-shadow: var(--shadow-popover);
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .modal-title {
    font-family: var(--font-display);
    font-weight: 400;
    font-size: 24px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    background: linear-gradient(120deg, #f6f1fb, #c9a8ff 70%, #ff9fb2);
    -webkit-background-clip: text;
    background-clip: text;
    color: transparent;
  }

  .modal-sub {
    font-size: 12.5px;
    color: var(--text-secondary);
    line-height: 1.5;
    margin-top: -8px;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 6px;
    flex: 1;
  }

  .row {
    display: flex;
    gap: 10px;
  }

  .lbl {
    font-size: 11px;
    color: var(--text-muted);
    font-weight: 600;
  }

  .toggle-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    background: var(--bg-input);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    padding: 11px 13px;
  }

  .t-title {
    font-size: 13px;
    font-weight: 500;
  }

  .t-sub {
    font-size: 11px;
    color: var(--text-muted);
    margin-top: 2px;
  }

  .switch {
    width: 38px;
    height: 22px;
    border-radius: var(--radius-pill);
    background: var(--bg-active);
    position: relative;
    flex-shrink: 0;
  }

  .switch.on {
    background: var(--accent-purple);
  }

  .knob {
    position: absolute;
    top: 3px;
    left: 3px;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: #fff;
  }

  .switch.on .knob {
    transform: translateX(16px);
  }

  .progress {
    font-size: 11px;
    color: var(--accent-amber);
  }

  .btns {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 4px;
  }

  .btn {
    height: 36px;
    padding: 0 18px;
    border-radius: var(--radius-pill);
    font-size: 13px;
    font-weight: 600;
  }

  .btn.ghost {
    background: var(--bg-input);
    color: var(--text-secondary);
  }

  .btn.primary {
    background: linear-gradient(120deg, #a5c0ff, #c9a8ff);
    color: var(--text-inverse);
  }
</style>
