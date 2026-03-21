import type { QuantumNumbers } from "./wavefunction";

export function initControls(
  container: HTMLElement,
  onChange: (qn: QuantumNumbers) => void,
): void {
  let n = 1;
  let l = 0;
  let m = 0;

  const nValueEl = createControlGroup(container, "n");
  const lValueEl = createControlGroup(container, "l");
  const mValueEl = createControlGroup(container, "m");

  function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
  }

  function applyConstraints(): void {
    l = clamp(l, 0, n - 1);
    m = clamp(m, -l, l);
  }

  function updateDisplay(): void {
    nValueEl.valueEl.textContent = String(n);
    lValueEl.valueEl.textContent = String(l);
    mValueEl.valueEl.textContent = String(m);

    setDisabled(nValueEl.decBtn, n <= 1);
    setDisabled(nValueEl.incBtn, n >= 7);
    setDisabled(lValueEl.decBtn, l <= 0);
    setDisabled(lValueEl.incBtn, l >= n - 1);
    setDisabled(mValueEl.decBtn, m <= -l);
    setDisabled(mValueEl.incBtn, m >= l);
  }

  function setDisabled(btn: HTMLButtonElement, disabled: boolean): void {
    btn.disabled = disabled;
  }

  function emit(): void {
    onChange({ n, l, m });
  }

  nValueEl.decBtn.addEventListener("click", () => {
    n = clamp(n - 1, 1, 7);
    applyConstraints();
    updateDisplay();
    emit();
  });

  nValueEl.incBtn.addEventListener("click", () => {
    n = clamp(n + 1, 1, 7);
    applyConstraints();
    updateDisplay();
    emit();
  });

  lValueEl.decBtn.addEventListener("click", () => {
    l = clamp(l - 1, 0, n - 1);
    applyConstraints();
    updateDisplay();
    emit();
  });

  lValueEl.incBtn.addEventListener("click", () => {
    l = clamp(l + 1, 0, n - 1);
    applyConstraints();
    updateDisplay();
    emit();
  });

  mValueEl.decBtn.addEventListener("click", () => {
    m = clamp(m - 1, -l, l);
    updateDisplay();
    emit();
  });

  mValueEl.incBtn.addEventListener("click", () => {
    m = clamp(m + 1, -l, l);
    updateDisplay();
    emit();
  });

  updateDisplay();
  emit();
}

type ControlGroup = {
  valueEl: HTMLElement;
  decBtn: HTMLButtonElement;
  incBtn: HTMLButtonElement;
};

function createControlGroup(
  container: HTMLElement,
  label: string,
): ControlGroup {
  const group = document.createElement("div");
  group.className = "control-group";

  const labelEl = document.createElement("div");
  labelEl.className = "control-label";
  labelEl.textContent = label;

  const row = document.createElement("div");
  row.className = "control-row";

  const decBtn = document.createElement("button");
  decBtn.className = "control-btn";
  decBtn.textContent = "−";
  decBtn.type = "button";

  const valueEl = document.createElement("div");
  valueEl.className = "control-value";
  valueEl.textContent = "0";

  const incBtn = document.createElement("button");
  incBtn.className = "control-btn";
  incBtn.textContent = "+";
  incBtn.type = "button";

  row.appendChild(decBtn);
  row.appendChild(valueEl);
  row.appendChild(incBtn);

  group.appendChild(labelEl);
  group.appendChild(row);

  container.appendChild(group);

  return { valueEl, decBtn, incBtn };
}
