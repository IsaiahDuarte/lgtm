/**
 * Reusable accessible controls for the Settings modal: switches (`role="switch"`), range sliders
 * with tabular readouts ("Off" at 0), segmented Theme toggle, and select pickers.
 */
import { button, el, writeAttr, writeText } from "./dom";

const VOLUME_SCALE = 100;
let switchSeq = 0;

export interface SwitchControl {
  readonly row: HTMLDivElement;
  readonly button: HTMLButtonElement;
  setChecked(checked: boolean): void;
}

export interface SliderControl {
  readonly row: HTMLDivElement;
  readonly input: HTMLInputElement;
  readonly readout: HTMLSpanElement;
  setValue(unitVolume: number): void;
}

export interface ThemeControl {
  readonly row: HTMLDivElement;
  readonly darkBtn: HTMLButtonElement;
  readonly lightBtn: HTMLButtonElement;
  setTheme(theme: "dark" | "light"): void;
}

export interface SelectOption {
  readonly id: string;
  readonly label: string;
}

export interface SelectControl {
  readonly row: HTMLDivElement;
  readonly select: HTMLSelectElement;
  setOptions(options: readonly SelectOption[]): void;
  setValue(value: string): void;
}

function formatVolumeText(pct: number): string {
  return pct <= 0 ? "Off" : `${String(pct)}%`;
}

/** Builds a labelled 44px `role="switch"` row with visible On/Off text (never colour alone). */
export function buildSwitch(
  label: string,
  hint: string,
  onToggle: (next: boolean) => void,
  extra?: HTMLElement,
): SwitchControl {
  switchSeq += 1;
  const hintId = `settings-hint-${String(switchSeq)}`;
  const row = el("div", "settings-row");
  const txt = el("div", "settings-txt");
  const hintEl = el("span", "settings-hint", hint);
  hintEl.id = hintId;
  txt.append(el("span", "settings-lbl", label), hintEl);
  if (extra) txt.append(extra);
  const toggle = button("settings-toggle settings-ctl tactile-btn tactile-sm", "Off");
  toggle.setAttribute("role", "switch");
  toggle.setAttribute("aria-checked", "false");
  toggle.setAttribute("aria-label", label);
  toggle.setAttribute("aria-describedby", hintId);
  toggle.addEventListener("click", () => {
    onToggle(toggle.getAttribute("aria-checked") !== "true");
  });
  row.append(txt, toggle);
  return {
    row,
    button: toggle,
    setChecked(checked) {
      writeAttr(toggle, "aria-checked", String(checked));
      writeAttr(toggle, "data-pressed", checked ? "true" : null);
      writeText(toggle, checked ? "On" : "Off");
    },
  };
}

function buildRangeInput(id: string): HTMLInputElement {
  const input = el("input", "settings-range");
  input.id = id;
  input.type = "range";
  input.min = "0";
  input.max = "100";
  input.step = "5";
  input.setAttribute("aria-valuetext", "Off");
  return input;
}

/** Builds a labelled 0–100% range slider that emits unit volume (0..1) and reads "Off" at 0. */
export function buildSlider(
  id: string,
  label: string,
  onChange: (volume: number) => void,
): SliderControl {
  const row = el("div", "settings-row settings-row-slider");
  const txt = el("div", "settings-txt");
  const lbl = el("label", "settings-lbl", label);
  lbl.htmlFor = id;
  txt.append(lbl);
  const control = el("div", "settings-slider settings-ctl");
  const input = buildRangeInput(id);
  const readout = el("span", "settings-val num", "Off");
  input.addEventListener("input", () => {
    const pct = Number(input.value);
    const labelPct = formatVolumeText(pct);
    writeText(readout, labelPct);
    writeAttr(input, "aria-valuetext", labelPct);
    onChange(Math.min(1, Math.max(0, pct / VOLUME_SCALE)));
  });
  control.append(input, readout);
  row.append(txt, control);
  return {
    row,
    input,
    readout,
    setValue(unitVolume) {
      const pct = Math.round(Math.min(1, Math.max(0, unitVolume)) * VOLUME_SCALE);
      const labelPct = formatVolumeText(pct);
      if (input.value !== String(pct)) input.value = String(pct);
      writeText(readout, labelPct);
      writeAttr(input, "aria-valuetext", labelPct);
    },
  };
}

/** Builds the Dark / Light segmented theme selector. */
export function buildThemeControl(onTheme: (theme: "dark" | "light") => void): ThemeControl {
  const row = el("div", "settings-row");
  const txt = el("div", "settings-txt");
  txt.append(el("span", "settings-lbl", "Theme"), el("span", "settings-hint", "Graphite or paper"));
  const group = el("div", "seg-group settings-ctl");
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", "Theme");
  const darkBtn = button("tactile-btn tactile-sm seg-btn", "Dark");
  const lightBtn = button("tactile-btn tactile-sm seg-btn", "Light");
  darkBtn.addEventListener("click", () => {
    onTheme("dark");
  });
  lightBtn.addEventListener("click", () => {
    onTheme("light");
  });
  group.append(darkBtn, lightBtn);
  row.append(txt, group);
  return {
    row,
    darkBtn,
    lightBtn,
    setTheme(theme) {
      writeAttr(darkBtn, "aria-pressed", String(theme === "dark"));
      writeAttr(lightBtn, "aria-pressed", String(theme === "light"));
      writeAttr(darkBtn, "data-pressed", theme === "dark" ? "true" : null);
      writeAttr(lightBtn, "data-pressed", theme === "light" ? "true" : null);
    },
  };
}

/** Builds a labelled 44px select row for picking one option (e.g. soundtrack). */
export function buildSelect(
  id: string,
  label: string,
  hint: string,
  onChange: (value: string) => void,
): SelectControl {
  const row = el("div", "settings-row");
  const txt = el("div", "settings-txt");
  const lbl = el("label", "settings-lbl", label);
  lbl.htmlFor = id;
  txt.append(lbl, el("span", "settings-hint", hint));
  const select = el("select", "settings-select settings-ctl");
  select.id = id;
  select.addEventListener("change", () => {
    onChange(select.value);
  });
  row.append(txt, select);
  let lastKey = "";
  return {
    row,
    select,
    setOptions(options) {
      const key = options.map((opt) => `${opt.id}:${opt.label}`).join("|");
      if (key === lastKey) return;
      lastKey = key;
      const current = select.value;
      select.replaceChildren(
        ...options.map((opt) => {
          const node = el("option", "", opt.label);
          node.value = opt.id;
          return node;
        }),
      );
      if (current) select.value = current;
    },
    setValue(value) {
      if (select.value !== value) select.value = value;
    },
  };
}
