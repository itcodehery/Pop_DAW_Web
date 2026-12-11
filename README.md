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

## Current Features (Phases 1 & 2)

- **Native Web Audio Engine (`src/audio/`)**
  - Master bus with output gain, mute, peak limiter, and live output metering
  - Sample-accurate lookahead scheduler for audio clips and synthesized metronome clicks
  - Per-track routing (`Gain -> StereoPanner -> Mute/Solo -> Analyser -> Master`) with real-time track level meters
  - Seamless loop playback with draggable loop brace
  - Clip-level pitch transpose (`±24 st`), fine detune (`±50 ct`), playback speed (`0.25x–4.0x`), fade-in/out ramps, reverse, deactivate/mute, and `-0.3 dBFS` peak normalization
  - Procedural **Starter Demo Generator** (`OfflineAudioContext`) that renders a 3-track loop (*909 Drums*, *Warm Rhodes Chords*, *Sub Bass*) on demand
- **Ableton-Style Arrangement & Clip Editing (`src/components/`)**
  - Direct clip dragging across time and tracks (`Alt` to temporarily bypass snap, `Ctrl+Drag` to duplicate on the fly)
  - Non-destructive left & right edge trimming with anchored waveform slicing
  - On-clip Fade-In & Fade-Out handles + fine duration sliders in the Sound Settings inspector
  - Split at playhead (`Ctrl+E`) or interactive Blade/Split tool (`B`) with live cut preview
  - Draggable ruler loop brace (resize left/right edges or slide the entire loop range)
  - Right-click clip & timeline context menu
  - Undo / Redo snapshot history (`Ctrl+Z` / `Ctrl+Shift+Z`)

---

## Keyboard Shortcuts (Ableton Live Workflow)

| Shortcut | Action |
| :--- | :--- |
| `Space` | Play / Pause |
| `Home` | Rewind to start / loop start |
| `Ctrl+E` | Split selected clip at playhead |
| `Ctrl+D` | Duplicate selected clip |
| `Ctrl+Drag` | Duplicate clip while dragging |
| `Alt+Drag` | Temporarily bypass grid snap |
| `Ctrl+C` / `Ctrl+X` / `Ctrl+V` | Copy / Cut / Paste clip at playhead |
| `0` | Deactivate / Activate selected clip |
| `R` | Reverse selected clip |
| `Ctrl+L` | Loop selected clip |
| `L` | Toggle Loop on / off |
| `Ctrl+1` / `Ctrl+2` | Narrow / Widen grid subdivision |
| `Ctrl+4` | Toggle Snap to Grid |
| `B` | Toggle Split / Select tool |
| `Ctrl+T` / `Ctrl+Shift+T` | Insert Audio Track / Insert MIDI Track |
| `Ctrl+B` | Toggle Left Browser / Inspector Panel |
| `Shift+Tab` | Toggle Bottom Dock (Mixer / Piano Roll) |
| `+` / `-` or `Ctrl+Wheel` | Zoom timeline horizontally |
| `Ctrl+Shift+M` | Insert Empty MIDI Clip & open Piano Roll |
| `Ctrl+U` | Quantize selected MIDI clip to grid |
| `M` | Toggle Computer MIDI Keyboard (QWERTY `A–K`) |
| `Z` / `X` | Computer MIDI Keyboard Octave Down / Up |
| `Ctrl+S` | Save project now (auto-save also runs every few seconds) |
| `Ctrl+Shift+R` | Export audio (WAV) |
| `Ctrl+Z` / `Ctrl+Shift+Z` | Undo / Redo |
| `Delete` / `Backspace` | Delete selected clip |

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
- [x] **Phase 2 — Audio Clips, Timeline Editing & Inspector:** Ableton-style workflow — direct clip drag/move across tracks, `Ctrl+Drag` duplicate, left/right non-destructive trim, on-clip fade handles, blade/playhead split (`Ctrl+E`), copy/cut/paste, deactivate (`0`), reverse (`R`), draggable loop brace (`Ctrl+L`), pitch/detune, and normalize.
- [x] **Phase 3 — Mixer Console & Built-in FX Rack:** Full vertical mixer console with custom faders, rotary pan knobs, live meters, Master strip, and per-track Web Audio FX chain (3-Band EQ, Tempo-Synced Stereo Delay, Convolution Reverb, Compressor, Filter, Warm Overdrive) + 100% custom-designed precision UI controls (`NumberField`, `CustomSelect`, `RotaryKnob`).
- [x] **Phase 4 — Built-in Instruments, MIDI Piano Roll & Beat Maker:** Native Web Audio instruments (*Pop Poly Synth*, *Electric Keys*, *808/909 Drum Machine*, *Pluck/Analog Bass*) with presets & ADSR/filter knobs, interactive Canvas MIDI Piano Roll (`Ctrl+Shift+M`, `Ctrl+U` quantize, velocity, note drag/resize), 16-step Drum Beat Maker, QWERTY Musical Typing (`M`, `A–K`, `Z/X`), and Web MIDI API hardware controller support.
- [x] **Phase 5 — BandLab-Style Sample Packs, Online Instrument Packs & Live Recording:** 4 BPM-synced loop packs (*Lo-Fi*, *Trap*, *House*, *Indie Pop*) with instant audition & 1-click timeline insert, 12 real multi-sampled online instrument packs streamed via FluidR3_GM (*Grand Piano*, *Nylon/Clean Guitar*, *Strings*, *Tenor Sax*, *Flute*, *Marimba*, etc.), plus live Microphone audio recording (`getUserMedia`) and live MIDI recording from QWERTY / Web MIDI.
- [x] **Phase 6 — Persistence, Export & Polish:** Welcome screen with recent projects, IndexedDB auto-save (including recorded/imported audio), portable `.popdaw` bundle export/import, offline WAV mixdown (16/24-bit, 44.1/48 kHz, full project or loop region) and per-track stem export.
- [x] **Theme pass:** Vicente display font (always ALL CAPS) for titles & subtitles, DM Sans for everything else, dusk-pastel palette and playful micro-interactions.

---

## License

GPLv3
