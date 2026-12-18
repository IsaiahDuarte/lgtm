/**
 * Reusable accessible controls for the Settings modal: switches (`role="switch"`), range sliders
 * with tabular readouts, segmented Theme toggle, and section wrapper.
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

/** Builds a labelled 44px `role="switch"` row with visible On/Off text (never colour alone). */
export function buildSwitch(
  label: string,
  hint: string,
  onToggle: (next: boolean) => void,
): SwitchControl {
  switchSeq += 1;
  const hintId = `settings-hint-${String(switchSeq)}`;
  const row = el("div", "settings-row");
  const txt = el("div", "settings-txt");
  const hintEl = el("span", "settings-hint", hint);
  hintEl.id = hintId;
  txt.append(el("span", "settings-lbl", label), hintEl);
  const toggle = button("settings-toggle tactile-btn tactile-sm", "Off");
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

/** Builds a labelled 0–100% range slider that emits unit volume (0..1). */
export function buildSlider(
  id: string,
  label: string,
  onChange: (volume: number) => void,
): SliderControl {
  const row = el("div", "settings-row settings-row-slider");
  const lbl = el("label", "settings-lbl", label);
  lbl.htmlFor = id;
  const control = el("div", "settings-slider");
  const input = el("input", "settings-range");
  input.id = id;
  input.type = "range";
  input.min = "0";
  input.max = "100";
  input.step = "5";
  const readout = el("span", "settings-val num", "0%");
  input.setAttribute("aria-valuetext", "0%");
  input.addEventListener("input", () => {
    const pct = Number(input.value);
    const labelPct = `${String(pct)}%`;
    writeText(readout, labelPct);
    writeAttr(input, "aria-valuetext", labelPct);
    onChange(Math.min(1, Math.max(0, pct / VOLUME_SCALE)));
  });
  control.append(input, readout);
  row.append(lbl, control);
  return {
    row,
    input,
    readout,
    setValue(unitVolume) {
      const pct = Math.round(Math.min(1, Math.max(0, unitVolume)) * VOLUME_SCALE);
      const str = String(pct);
      const labelPct = `${str}%`;
      if (input.value !== str) input.value = str;
      writeText(readout, labelPct);
      writeAttr(input, "aria-valuetext", labelPct);
    },
  };
}

/** Builds the two-button Dark / Light segmented theme selector. */
export function buildThemeControl(onTheme: (theme: "dark" | "light") => void): ThemeControl {
  const row = el("div", "settings-row");
  const txt = el("div", "settings-txt");
  txt.append(el("span", "settings-lbl", "Theme"), el("span", "settings-hint", "Graphite or paper"));
  const group = el("div", "seg-group");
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
  const select = el("select", "settings-select");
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

/** Wraps a titled settings section. */
export function buildSection(heading: string, ...children: HTMLElement[]): HTMLElement {
  const section = el("section", "settings-sec");
  section.append(el("h3", "settings-sec-title", heading), ...children);
  return section;
}
