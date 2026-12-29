import { App, TFile } from "obsidian";

const VOLUME_KEY = "music-engine-volume";

export class MusicPlayer {
    private _audio: HTMLAudioElement;
    private _currentSrc: string | null = null;
    private _shouldBePlaying = false;

    private _keepAliveAudio: HTMLAudioElement | null = null;

    onTimeUpdate: (() => void) | null = null;
    onPlayStateChange: (() => void) | null = null;
    onLoaded: (() => void) | null = null;
    onVolumeChange: (() => void) | null = null;
    onEnded: (() => void) | null = null;

    private _visibilityHandler = (): void => {
        if (document.visibilityState === "hidden") {
            if (this._shouldBePlaying) {
                this._startKeepAlive();
            }
            return;
        }

        this._stopKeepAlive();

        if (this._shouldBePlaying && this._audio.paused) {
            void this._audio.play().catch(() => { });
        }
    };

    constructor(private _app: App) {
        this._audio = document.createElement("audio");
        this._audio.controls = false;
        this._audio.preload = "auto";
        this._audio.setAttribute("playsinline", "");
        this._audio.setAttribute("webkit-playsinline", "");
        this._audio.volume = this._loadVolume();

        document.body.appendChild(this._audio);

        this._bindAudioEvents();
        document.addEventListener("visibilitychange", this._visibilityHandler);
    }

    ensureFile(file: TFile): void {
        const src = this._app.vault.getResourcePath(file);
        if (this._currentSrc === src) return;

        this._audio.pause();
        this._audio.src = src;
        this._audio.load();
        this._audio.currentTime = 0;
        this._currentSrc = src;
    }

    playFile(file: TFile): void {
        const prevSrc = this._currentSrc;
        this.ensureFile(file);
        this._restartIfEnded(prevSrc);
        this.play();
    }

    play(): void {
        this._shouldBePlaying = true;
        void this._audio.play().catch(() => { });

        if (document.visibilityState === "hidden") {
            this._startKeepAlive();
        }
    }

    pause(): void {
        this._shouldBePlaying = false;
        this._audio.pause();
        this._stopKeepAlive();
    }

    toggle(): void { this.isPlaying() ? this.pause() : this.play(); }
    isPlaying(): boolean { return !this._audio.paused && !this._audio.ended; }

    getVolume(): number { return this._audio.volume; }
    setVolume(value: number): void {
        this._audio.volume = this._clampVolume(value);
        this._audio.muted = false;
        this.onVolumeChange?.();
    }
    isMuted(): boolean { return this._audio.muted || this._audio.volume === 0; }
    toggleMute(): void {
        this._audio.muted = !this._audio.muted;
        this.onVolumeChange?.();
    }

    getCurrentTime(): number { return this._audio.currentTime || 0; }
    getDuration(): number {
        const duration = this._audio.duration;
        return Number.isFinite(duration) && duration > 0 ? duration : 0;
    }
    seek(seconds: number): void {
        const duration = this.getDuration();
        if (duration <= 0) return;
        this._audio.currentTime = Math.min(Math.max(seconds, 0), duration);
    }

    stop(): void {
        this._shouldBePlaying = false;
        this._audio.pause();
        this._audio.removeAttribute("src");
        this._audio.load();
        this._currentSrc = null;
        this._stopKeepAlive();
    }

    playYoutube(url?: string): void {
        if (!url || url === "-") return;
        window.open(url, "_blank");
    }

    destroy(): void {
        this.stop();
        document.removeEventListener("visibilitychange", this._visibilityHandler);

        this.onTimeUpdate = null;
        this.onPlayStateChange = null;
        this.onLoaded = null;
        this.onVolumeChange = null;
        this.onEnded = null;

        this._audio.remove();
        this._keepAliveAudio?.remove();
        this._keepAliveAudio = null;
    }

    getElement(): HTMLAudioElement {
        return this._audio;
    }

    private _bindAudioEvents(): void {
        this._audio.onvolumechange = () => this._handleVolumeChange();
        this._audio.addEventListener("timeupdate", () => this.onTimeUpdate?.());
        this._audio.addEventListener("play", () => this.onPlayStateChange?.());
        this._audio.addEventListener("pause", () => this.onPlayStateChange?.());
        this._audio.addEventListener("ended", () => this._handleEnded());
        this._audio.addEventListener("loadedmetadata", () => this.onLoaded?.());
    }

    private _handleVolumeChange(): void {
        this._saveVolume(this._audio.volume);
        this.onVolumeChange?.();
    }

    private _handleEnded(): void {
        this._shouldBePlaying = false;
        this.onPlayStateChange?.();
        this.onEnded?.();
    }

    private _restartIfEnded(prevSrc: string | null): void {
        if (prevSrc !== this._currentSrc) return;
        if (!this._audio.ended) return;
        this._audio.currentTime = 0;
    }

    private _loadVolume(): number {
        const stored = localStorage.getItem(VOLUME_KEY);
        return stored === null ? 1 : Number(stored);
    }

    private _saveVolume(volume: number): void {
        localStorage.setItem(VOLUME_KEY, String(volume));
    }

    private _clampVolume(value: number): number {
        return Math.min(Math.max(value, 0), 1);
    }

    private _ensureKeepAliveAudio(): HTMLAudioElement {
        if (this._keepAliveAudio) return this._keepAliveAudio;

        const audio = document.createElement("audio");
        audio.controls = false;
        audio.preload = "auto";
        audio.loop = true;
        audio.volume = 0.001;
        audio.setAttribute("playsinline", "");
        audio.setAttribute("webkit-playsinline", "");
        audio.src = this._createSilenceWavDataUri();

        document.body.appendChild(audio);
        this._keepAliveAudio = audio;
        return audio;
    }

    private _startKeepAlive(): void {
        const audio = this._ensureKeepAliveAudio();
        if (!audio.paused) return;

        void audio.play().catch(() => { });
    }

    private _stopKeepAlive(): void {
        if (!this._keepAliveAudio) return;
        this._keepAliveAudio.pause();
        this._keepAliveAudio.currentTime = 0;
    }

    private _createSilenceWavDataUri(): string {
        const sampleRate = 8000;
        const duration = 0.1;
        const numSamples = Math.floor(sampleRate * duration);
        const dataSize = numSamples;
        const buffer = new ArrayBuffer(44 + dataSize);
        const view = new DataView(buffer);

        const writeString = (offset: number, value: string): void => {
            for (let i = 0; i < value.length; i++) {
                view.setUint8(offset + i, value.charCodeAt(i));
            }
        };

        writeString(0, "RIFF");
        view.setUint32(4, 36 + dataSize, true);
        writeString(8, "WAVE");
        writeString(12, "fmt ");
        view.setUint32(16, 16, true);
        view.setUint16(20, 1, true);
        view.setUint16(22, 1, true);
        view.setUint32(24, sampleRate, true);
        view.setUint32(28, sampleRate, true);
        view.setUint16(32, 1, true);
        view.setUint16(34, 8, true);
        writeString(36, "data");
        view.setUint32(40, dataSize, true);

        for (let i = 0; i < dataSize; i++) {
            view.setUint8(44 + i, 0x80);
        }

        let binary = "";
        const bytes = new Uint8Array(buffer);
        for (let i = 0; i < bytes.length; i++) {
            binary += String.fromCharCode(bytes[i]);
        }
        return "data:audio/wav;base64," + btoa(binary);
    }
}