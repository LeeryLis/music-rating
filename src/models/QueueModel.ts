import type { FilterState, PersistedQueue, TrackLike } from "../types";
import { DEFAULT_FILTER } from "../types";
import type { TrackRepository } from "./TrackRepository";

export class QueueModel {
    private _state: PersistedQueue;
    private _onTrackChanged: (() => void) | null = null;

    constructor(
        private _repo: TrackRepository,
        initial: PersistedQueue | null,
        private _onPersist: (state: PersistedQueue) => void
    ) {
        this._state = {
            queue: [...(initial?.queue ?? [])],
            index: initial?.index ?? 0,
            autoAdvance: initial?.autoAdvance ?? false,
            filter: {
                unrated: initial?.filter?.unrated ?? DEFAULT_FILTER.unrated,
                ratings: Array.isArray(initial?.filter?.ratings)
                    ? [...initial.filter.ratings]
                    : [...DEFAULT_FILTER.ratings],
            },
            filterPresets: initial?.filterPresets ?? {},
        };
    }

    get snapshot(): PersistedQueue { return this._state; }
    get autoAdvance(): boolean { return this._state.autoAdvance; }
    get filter(): FilterState { return this._state.filter; }
    get filterPresets(): Record<string, FilterState> { return this._state.filterPresets; }

    get paths(): string[] { return this._state.queue; }
    get index(): number { return this._state.index; }

    get currentPath(): string | null {
        const q = this._state.queue;
        return q.length ? q[this._state.index] ?? null : null;
    }

    get currentTrack(): TrackLike | null {
        const path = this.currentPath;
        return path ? this._repo.findTrackByPath(path) : null;
    }

    get position(): { index: number; total: number } {
        return { index: this._state.index, total: this._state.queue.length };
    }

    set onTrackChanged(handler: (() => void) | null) {
        this._onTrackChanged = handler;
    }

    initialize(): void {
        this._withTrackChangeDetection(() => {
            if (this._state.queue.length) this._pruneQueue();
            else this._rebuildQueue();
        });
    }

    next(): boolean { return this._withTrackChangeDetection(() => this._step(+1)); }
    prev(): boolean { return this._withTrackChangeDetection(() => this._step(-1)); }
    autoNext(): boolean { return this._withTrackChangeDetection(() => this._step(+1)); }

    findNextPath(predicate: (path: string) => boolean): string | null {
        const q = this._state.queue;
        if (!q.length) return null;
        const n = q.length;
        for (let step = 1; step <= n; step++) {
            const idx = (this._state.index + step) % n;
            const path = q[idx];
            if (path && predicate(path)) return path;
        }
        return null;
    }

    setIndexByPath(path: string): boolean {
        return this._withTrackChangeDetection(() => {
            const index = this._state.queue.indexOf(path);
            if (index === -1) return false;
            this._state.index = index;
            this._persist();
            return true;
        });
    }

    refresh(): void {
        this._withTrackChangeDetection(() => {
            this._rebuildQueue();
            this._persist();
        });
    }

    sync(): void {
        this._withTrackChangeDetection(() => {
            const allTracks = this._repo.collectTracks();
            const existingPaths = new Set(allTracks.map((t) => t.file.path));

            const previousQueue = this._state.queue;
            const currentPath = previousQueue[this._state.index] ?? null;

            const kept = previousQueue.filter((p) => existingPaths.has(p));
            const present = new Set(kept);

            const matchingPool = this._poolForFilter();
            const toAdd = matchingPool
                .map((t) => t.file.path)
                .filter((p) => !present.has(p));

            this._state.queue = [...kept, ...this._shuffle(toAdd)];

            if (currentPath) {
                const idx = this._state.queue.indexOf(currentPath);
                this._state.index = idx >= 0 ? idx : 0;
            } else {
                this._state.index = 0;
            }

            this._persist();
        });
    }

    setFilter(filter: FilterState): void {
        this._withTrackChangeDetection(() => {
            this._state.filter = {
                unrated: Boolean(filter.unrated),
                ratings: Array.isArray(filter.ratings) ? [...filter.ratings] : [],
            };
            this._rebuildQueue();
            this._persist();
        });
    }

    saveFilterPreset(name: string, filter: FilterState): void {
        const key = name.trim();
        if (!key) return;
        this._state.filterPresets[key] = {
            unrated: Boolean(filter.unrated),
            ratings: Array.isArray(filter.ratings) ? [...filter.ratings] : [],
        };
        this._persist();
    }

    deleteFilterPreset(name: string): void {
        if (this._state.filterPresets[name]) {
            delete this._state.filterPresets[name];
            this._persist();
        }
    }

    toggleAutoAdvance(): void {
        this._state.autoAdvance = !this._state.autoAdvance;
        this._persist();
    }

    shuffleQueue(): void {
        this._withTrackChangeDetection(() => {
            if (!this._state.queue.length) return;

            const currentPath = this.currentPath;
            const shuffled = this._shuffle(this._state.queue);

            this._state.queue = currentPath
                ? [currentPath, ...shuffled.filter((p) => p !== currentPath)]
                : shuffled;

            this._state.index = 0;
            this._persist();
        });
    }

    activeTracks(): TrackLike[] {
        const result: TrackLike[] = [];
        for (const path of this._state.queue) {
            const track = this._repo.findTrackByPath(path);
            if (track) result.push(track);
        }
        return result;
    }

    private _withTrackChangeDetection<T>(fn: () => T): T {
        const before = this.currentPath;
        const result = fn();
        if (this.currentPath !== before) this._onTrackChanged?.();
        return result;
    }

    private _step(direction: 1 | -1): boolean {
        if (!this._state.queue.length) return false;
        this._state.index =
            (this._state.index + direction + this._state.queue.length) %
            this._state.queue.length;
        this._persist();
        return true;
    }

    private _rebuildQueue(): void {
        const currentPath = this._state.queue[this._state.index] ?? null;
        const pool = this._poolForFilter();

        if (pool.length === 0) {
            this._state.queue = [];
            this._state.index = 0;
            return;
        }

        const ordered = this._shuffle(pool.map((t) => t.file.path));
        this._state.queue = this._mergeOrder(this._state.queue, ordered);
        this._state.index = this._indexAfterRebuild(currentPath, this._state.queue);
    }

    private _poolForFilter(): TrackLike[] {
        const all = this._repo.collectTracks();
        const f = this._state.filter;
        return all.filter((t) => {
            if (t.rating == null) return f.unrated;
            return f.ratings.includes(t.rating);
        });
    }

    private _mergeOrder(previous: string[], ordered: string[]): string[] {
        const previousSet = new Set(previous);
        const orderedSet = new Set(ordered);
        const stillValid = previous.filter((p) => orderedSet.has(p));
        const added = ordered.filter((p) => !previousSet.has(p));
        return [...stillValid, ...added];
    }

    private _indexAfterRebuild(currentPath: string | null, queue: string[]): number {
        if (!currentPath) return 0;
        const index = queue.indexOf(currentPath);
        return index >= 0 ? index : 0;
    }

    private _pruneQueue(): void {
        const existing = new Set(this._repo.collectTracks().map((t) => t.file.path));
        const before = this._state.queue.length;
        this._state.queue = this._state.queue.filter((p) => existing.has(p));
        if (this._state.index >= this._state.queue.length) this._state.index = 0;
        if (this._state.queue.length !== before) this._persist();
    }

    private _persist(): void {
        this._onPersist(this._state);
    }

    private _shuffle<T>(items: T[]): T[] {
        return items
            .map((v) => ({ v, r: Math.random() }))
            .sort((a, b) => a.r - b.r)
            .map((x) => x.v);
    }
}