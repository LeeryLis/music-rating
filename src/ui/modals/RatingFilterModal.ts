import { App, Modal, Notice } from "obsidian";
import { t } from "../../i18n";
import type { QueueModel } from "../../models/QueueModel";
import type { FilterState } from "../../types";

type RatingTier = "low" | "mid" | "high" | "top";

const RATINGS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

export class RatingFilterModal extends Modal {
    private _state: FilterState;
    private _presetsListEl: HTMLElement | null = null;

    constructor(
        app: App,
        private readonly _queue: QueueModel,
        private readonly _onApply: () => void
    ) {
        super(app);
        const current = _queue.filter;
        this._state = {
            unrated: current.unrated,
            ratings: [...current.ratings].sort((a, b) => a - b),
        };
    }

    onOpen(): void {
        this._render();
    }

    private _render(): void {
        const root = this.contentEl;
        root.empty();
        root.addClass("music-filter-modal");

        this._presetsListEl = null;

        this._renderHeader(root);
        this._renderRatingsSection(root);
        // this._renderSummary(root);
        this._renderPresets(root);
        this._renderSavePreset(root);
        this._renderFooter(root);
    }

    private _renderHeader(parent: HTMLElement): void {
        const header = parent.createDiv({ cls: "music-filter-header" });
        header.createDiv({ cls: "music-filter-title", text: t("filter.title") });
    }

    private _renderRatingsSection(parent: HTMLElement): void {
        const section = parent.createDiv({ cls: "music-filter-section" });
        const grid = section.createDiv({ cls: "music-filter-grid" });

        for (const rating of RATINGS) {
            this._renderRatingButton(grid, rating);
        }
        this._renderUnratedButton(grid);
    }

    private _renderRatingButton(parent: HTMLElement, rating: number): void {
        const selected = this._state.ratings.includes(rating);
        const btn = this._createButton(parent, {
            cls: `music-filter-rating-btn${selected ? " is-selected" : ""}`,
            text: String(rating),
        });
        btn.dataset.ratingTier = this._tierFor(rating);

        btn.addEventListener("click", () => {
            this._toggleRating(rating);
            btn.classList.toggle("is-selected", this._state.ratings.includes(rating));
            this._updateSummary();
            this._refreshPresetHighlights();
        });
    }

    private _toggleRating(rating: number): void {
        const index = this._state.ratings.indexOf(rating);
        if (index >= 0) {
            this._state.ratings.splice(index, 1);
            return;
        }
        this._state.ratings.push(rating);
        this._state.ratings.sort((a, b) => a - b);
    }

    private _renderUnratedButton(parent: HTMLElement): void {
        const label = t("filter.unrated");
        const selected = this._state.unrated;
        const btn = this._createButton(parent, {
            cls: `music-filter-unrated-btn${selected ? " is-selected" : ""}`,
        });
        btn.setAttribute("aria-label", label);

        btn.createSpan({ cls: "music-filter-unrated-glyph", text: "?" });

        btn.addEventListener("click", () => {
            this._state.unrated = !this._state.unrated;
            btn.classList.toggle("is-selected", this._state.unrated);
            this._updateSummary();
            this._refreshPresetHighlights();
        });
    }

    private _renderSummary(parent: HTMLElement): void {
        const summary = parent.createDiv({ cls: "music-filter-summary" });
        summary.dataset.role = "summary";
        this._updateSummary();
    }

    private _updateSummary(): void {
        const summary = this.contentEl.querySelector<HTMLElement>('[data-role="summary"]');
        if (!summary) return;

        const parts: string[] = [];
        if (this._state.ratings.length > 0) {
            parts.push(this._state.ratings.join(", "));
        }
        if (this._state.unrated) {
            parts.push(t("filter.unrated"));
        }
        summary.setText(parts.length > 0 ? parts.join(" · ") : t("filter.nothingSelected"));
    }

    private _renderPresets(parent: HTMLElement): void {
        const presets = this._queue.filterPresets;
        const names = Object.keys(presets).sort();
        if (names.length === 0) return;

        const section = parent.createDiv({ cls: "music-filter-section" });
        section.createDiv({ cls: "music-filter-section-label", text: t("filter.presets") });

        const list = section.createDiv({ cls: "music-filter-presets" });
        this._presetsListEl = list;
        this._fillPresetChips(list, names, presets);
    }

    private _fillPresetChips(
        list: HTMLElement,
        names: string[],
        presets: Record<string, FilterState>
    ): void {
        list.empty();
        for (const name of names) {
            this._renderPresetChip(list, name, presets[name]);
        }
    }

    private _renderPresetChip(parent: HTMLElement, name: string, preset: FilterState): void {
        const active = this._isSameState(preset, this._state);
        const chip = parent.createDiv({
            cls: `music-filter-preset-chip${active ? " is-active" : ""}`,
        });

        const loadBtn = this._createButton(chip, {
            cls: "music-filter-preset-name",
            text: name,
        });
        loadBtn.setAttribute("title", name);
        loadBtn.addEventListener("click", () => {
            this._state = {
                unrated: preset.unrated,
                ratings: [...preset.ratings].sort((a, b) => a - b),
            };
            this._render();
        });

        const deleteBtn = this._createButton(chip, {
            cls: "music-filter-preset-del",
            text: "×",
        });
        deleteBtn.setAttribute("aria-label", t("filter.deletePreset"));
        deleteBtn.addEventListener("click", (event) => {
            event.stopPropagation();
            this._queue.deleteFilterPreset(name);
            this._render();
        });
    }

    private _renderSavePreset(parent: HTMLElement): void {
        const section = parent.createDiv({ cls: "music-filter-section" });
        section.createDiv({
            cls: "music-filter-section-label",
            text: t("filter.savePresetTitle"),
        });

        const row = section.createDiv({ cls: "music-filter-save" });
        const input = row.createEl("input", {
            type: "text",
            cls: "music-filter-input",
            placeholder: t("filter.presetNamePlaceholder"),
        });

        const saveBtn = this._createButton(row, {
            cls: "music-filter-btn music-filter-btn-secondary",
            text: t("filter.savePresetBtn"),
        });

        const submit = (): void => {
            const name = input.value.trim();
            if (!name) {
                new Notice(t("filter.presetNameRequired"));
                return;
            }
            this._queue.saveFilterPreset(name, this._state);
            new Notice(t("filter.presetSaved", { name }));
            this._render();
        };

        saveBtn.addEventListener("click", submit);
        input.addEventListener("keydown", (event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            submit();
        });
    }

    private _renderFooter(parent: HTMLElement): void {
        const footer = parent.createDiv({ cls: "music-filter-actions" });

        const cancelBtn = this._createButton(footer, {
            cls: "music-filter-btn music-filter-btn-secondary",
            text: t("common.cancel"),
        });
        cancelBtn.addEventListener("click", () => this.close());

        const applyBtn = this._createButton(footer, {
            cls: "music-filter-btn music-filter-btn-primary",
            text: t("common.apply"),
        });
        applyBtn.addEventListener("click", () => {
            this._queue.setFilter(this._state);
            this._onApply();
            this.close();
        });
    }

    private _refreshPresetHighlights(): void {
        if (!this._presetsListEl) return;
        const presets = this._queue.filterPresets;
        const chips = this._presetsListEl.querySelectorAll<HTMLElement>(".music-filter-preset-chip");
        let index = 0;
        for (const name of Object.keys(presets).sort()) {
            const chip = chips[index++];
            if (!chip) continue;
            const active = this._isSameState(presets[name], this._state);
            chip.classList.toggle("is-active", active);
        }
    }

    private _createButton(
        parent: HTMLElement,
        options: { cls: string; text?: string }
    ): HTMLButtonElement {
        const btn = parent.createEl("button", {
            cls: options.cls,
            text: options.text,
        }) as HTMLButtonElement;
        btn.setAttribute("type", "button");
        return btn;
    }

    private _isSameState(a: FilterState, b: FilterState): boolean {
        if (a.unrated !== b.unrated) return false;
        return this._ratingsKey(a.ratings) === this._ratingsKey(b.ratings);
    }

    private _ratingsKey(ratings: number[]): string {
        return [...ratings].sort((x, y) => x - y).join(",");
    }

    private _tierFor(rating: number): RatingTier {
        if (rating <= 3) return "low";
        if (rating <= 6) return "mid";
        if (rating <= 8) return "high";
        return "top";
    }
}