<script lang="ts">
  import { project } from '../state/project.svelte';
</script>

{#if project.confirmDialog}
  {@const dlg = project.confirmDialog}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="confirm-backdrop"
    onpointerdown={() => project.resolveConfirm(false)}
  >
    <div
      class="confirm-card"
      onpointerdown={(e) => e.stopPropagation()}
      role="dialog"
      aria-label={dlg.title}
    >
      <h3 class="panel-title">{dlg.title}</h3>
      <p class="confirm-desc">{dlg.message}</p>
      <div class="confirm-actions">
        <button class="c-btn" onclick={() => project.resolveConfirm(false)}>
          Cancel
        </button>
        <button class="c-btn danger" onclick={() => project.resolveConfirm(true)}>
          {dlg.confirmLabel ?? 'Delete'}
        </button>
      </div>
    </div>
  </div>
{/if}

<style>
  .confirm-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.42);
    backdrop-filter: blur(4px);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 650;
    padding: 16px;
  }

  .confirm-card {
    width: min(350px, 100%);
    background: var(--bg-elevated);
    border-radius: 6px;
    padding: 18px;
    box-shadow: var(--shadow-popover);
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .confirm-desc {
    font-size: 12.5px;
    color: var(--text-secondary);
    line-height: 1.5;
  }

  .confirm-actions {
    display: flex;
    justify-content: flex-end;
    gap: 6px;
    margin-top: 6px;
  }

  .c-btn {
    height: 32px;
    padding: 0 12px;
    border-radius: 6px;
    background: var(--bg-input);
    color: var(--text-primary);
    font-size: 12px;
    font-weight: 600;
  }

  .c-btn:hover {
    background: var(--bg-hover);
  }

  .c-btn.danger {
    background: var(--accent-red);
    color: #ffffff;
  }
</style>
