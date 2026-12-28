import { t } from "../../../i18n";
import { button } from "../../utils/buttons";
import { el } from "../../utils/dom";

export function renderEmptyNoTracks(): HTMLElement {
    return el("div", "music-rating-empty", t("view.empty.noTracks"));
}

export function renderEmptyFiltered(onResetFilter: () => void): HTMLElement {
    const box = el("div", "music-rating-empty");
    box.appendChild(el("div", "music-rating-empty-msg", t("view.empty.filtered")));

    const btn = button(t("view.empty.resetFilter"), onResetFilter);
    btn.className = "music-rating-empty-action";
    box.appendChild(btn);

    return box;
}