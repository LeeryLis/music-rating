import type { App } from "obsidian";
import { t } from "../../../i18n";
import type { QueueModel } from "../../../models/QueueModel";
import { sidebarButton } from "../../utils/buttons";
import { el } from "../../utils/dom";
import { RatingFilterModal } from "../../modals/RatingFilterModal";

export function renderSidebar(
    queue: QueueModel,
    app: App,
    onRerender: () => void
): HTMLElement {
    const sidebar = el("div", "music-rating-sidebar");

    sidebar.appendChild(_renderShuffleButton(queue, onRerender));
    sidebar.appendChild(_renderFilterButton(queue, app, onRerender));
    sidebar.appendChild(_renderAutoAdvanceToggle(queue, onRerender));

    return sidebar;
}

function _renderShuffleButton(queue: QueueModel, onRerender: () => void): HTMLButtonElement {
    return sidebarButton("shuffle", t("sidebar.shuffle"), () => {
        queue.shuffleQueue();
        onRerender();
    });
}

function _renderFilterButton(
    queue: QueueModel,
    app: App,
    onRerender: () => void
): HTMLButtonElement {
    return sidebarButton("filter", t("sidebar.filter"), () => {
        new RatingFilterModal(app, queue, onRerender).open();
    });
}

function _renderAutoAdvanceToggle(queue: QueueModel, onRerender: () => void): HTMLButtonElement {
    const btn = sidebarButton(
        queue.autoAdvance ? "skip-forward" : "pause",
        queue.autoAdvance ? t("sidebar.auto.on") : t("sidebar.auto.off"),
        () => {
            queue.toggleAutoAdvance();
            onRerender();
        }
    );
    if (queue.autoAdvance) btn.classList.add("is-active");
    return btn;
}