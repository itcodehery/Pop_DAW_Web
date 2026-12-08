# Pop DAW Web

A modern, browser-based Digital Audio Workstation (DAW) inspired by [Pop DAW](https://github.com/hery/Pop_DAW) and **BandLab**.

Built with **Svelte 5**, **TypeScript**, **HTML5 Canvas**, and a **100% native Web Audio API** engine — intentionally built without React or Next.js for lightweight, 60fps real-time audio studio performance.

---

## Tech Stack

- **UI Framework:** [Svelte 5](https://svelte.dev/) (Runes) + TypeScript + Vite
- **Audio Engine:** Native Web Audio API (`AudioContext`, `OfflineAudioContext`, `AnalyserNode`, `StereoPannerNode`, `DynamicsCompressorNode`)
- **Rendering:** High-DPI HTML5 2D `<canvas>` for the zoomable timeline, bar/beat grid, playhead, and clip waveforms
- **Styling:** Minimalist matte charcoal/obsidian design system using CSS custom properties

---

## Current Features (Phase 1)

- **Native Web Audio Engine (`src/audio/`)**
  - Master bus with output gain, mute, peak limiter, and live output metering
  - Sample-accurate lookahead scheduler for audio clips and synthesized metronome clicks
  - Per-track routing (`Gain -> StereoPanner -> Mute/Solo -> Analyser -> Master`) with real-time track level meters
  - Seamless loop playback with configurable loop region
  - Procedural **Starter Demo Generator** (`OfflineAudioContext`) that renders a 3-track loop (*909 Drums*, *Warm Rhodes Chords*, *Sub Bass*) on demand
- **Studio Shell & Timeline (`src/components/`)**
  - Top transport bar (Rewind, Skip Forward, Stop, Play/Pause, Record, Loop, Timecode + `Bar.Beat`, BPM, Time Signature, Metronome)
  - Slim left icon rail + collapsible drawer (**Sound Settings Inspector**, **Quick Create Track Palette**, and studio settings)
  - HiDPI Canvas timeline with rounded waveform clips, ruler scrubbing, fade indicators, horizontal/vertical scrolling, zoom controls, and drag-and-drop audio import (`.wav`, `.mp3`, `.ogg`, `.flac`)
  - Synchronized track headers with `M` / `S` / `R` controls, volume faders, and live level meters
  - Undo / Redo snapshot history
  - Collapsible bottom dock (`Shift+Tab`) for Mixer & Piano Roll

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Space` | Play / Pause |
| `Home` | Rewind to start / loop start |
| `L` | Toggle Loop |
| `Ctrl+Z` / `Cmd+Z` | Undo |
| `Ctrl+Shift+Z` / `Ctrl+Y` | Redo |
| `Shift+Tab` | Toggle Bottom Dock (Mixer / Piano Roll) |
| `Delete` / `Backspace` | Delete selected clip |
| `Ctrl+Wheel` | Zoom timeline horizontally |

---

## Getting Started

```bash
pnpm install
pnpm dev
```

Open the local Vite URL in a modern Chromium, Firefox, or Safari browser. Click **Load Demo** in the top bar and press `Space` to test multi-track playback immediately, or drag and drop any local audio file onto a track lane.

### Type Checking & Build

```bash
pnpm check
pnpm build
```

---

## Project Structure

```text
Pop_DAW_Web/
├── index.html
├── package.json
├── svelte.config.js
├── tsconfig.json
├── vite.config.ts
└── src/
    ├── main.ts
    ├── App.svelte                   # Studio shell layout & global keyboard shortcuts
    ├── styles/
    │   ├── tokens.css               # Obsidian/charcoal design tokens
    │   └── global.css               # Base reset, sliders, scrollbars
    ├── audio/
    │   ├── types.ts                 # Audio/Track/Clip types & DSP utilities
    │   ├── AudioEngine.ts           # Native Web Audio engine & lookahead scheduler
    │   ├── TrackNode.ts             # Per-track gain, pan, mute/solo & meter node
    │   ├── Metronome.ts             # Synthesized beat/downbeat click generator
    │   └── DemoGenerator.ts         # OfflineAudioContext 3-track starter demo
    ├── state/
    │   └── project.svelte.ts        # Svelte 5 runes store & Undo/Redo history
    └── components/
        ├── Icons.svelte             # Minimalist SVG icon set
        ├── TopBar.svelte            # Transport, timecode, BPM, tools & master meter
        ├── IconRail.svelte          # Left vertical navigation rail
        ├── SidePanel.svelte         # Inspector, Quick Create & browser drawer
        ├── TrackHeaders.svelte      # Track list with M/S/R, volume & meters
        ├── TimelineCanvas.svelte    # HiDPI Canvas timeline & waveform renderer
        └── BottomDock.svelte        # Collapsible Mixer / Piano Roll dock
```

---

## Roadmap

- [x] **Phase 1 — Foundation, Audio Engine Core & Shell UI:** Svelte 5 + Vite scaffold, native Web Audio engine, transport, metronome, starter demo, canvas timeline, basic inspector.
- [ ] **Phase 2 — Audio Clips, Timeline Editing & Inspector:** Direct clip drag/move across tracks, left/right non-destructive trim handles, blade split, duplicate/copy/paste, draggable loop bar, pitch shift, and normalize.
- [ ] **Phase 3 — Mixer Console & Built-in FX Rack:** Full vertical mixer console + per-track Web Audio FX chain (3-Band EQ, Tempo-Synced Stereo Delay, Convolution Reverb, Compressor, Filter, Warm Overdrive).
- [ ] **Phase 4 — Built-in Instruments, MIDI Piano Roll & Beat Maker:** Polyphonic Synth, Electric Keys, 808/909 Drum Machine, Pluck Bass, interactive Canvas Piano Roll, 16/32-step Beat Maker, QWERTY & Web MIDI input.
- [ ] **Phase 5 — BandLab-Style Sample Packs & Live Recording:** Curated offline-ready sample packs (Lo-Fi, Trap 808, House, Indie Pop) with click-to-preview & auto-BPM sync, plus microphone & live MIDI recording.
- [ ] **Phase 6 — Persistence, Export & Polish:** IndexedDB multi-project storage, portable `.popdaw` bundle import/export, and offline 16/24-bit WAV mixdown & stem export.

---

## License

GPLv3
