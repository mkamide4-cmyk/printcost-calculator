"use strict";

const form = document.querySelector("#calculator-form");
const requiredInputs = [...form.querySelectorAll("[data-required]")];
const targetProfitInput = document.querySelector("#target-profit");
const targetMarginInput = document.querySelector("#target-margin");
const STORAGE_KEY = "printCostCalculator.v1.1";
const yenFormatter = new Intl.NumberFormat("ja-JP", {
  style: "currency",
  currency: "JPY",
  maximumFractionDigits: 0
});
const numberFormatter = new Intl.NumberFormat("ja-JP", {
  maximumFractionDigits: 1
});

const resultElements = {
  material: document.querySelector("#material-result"),
  electricity: document.querySelector("#electricity-result"),
  depreciation: document.querySelector("#depreciation-result"),
  totalCost: document.querySelector("#total-cost-result"),
  commission: document.querySelector("#commission-result"),
  profit: document.querySelector("#profit-result"),
  margin: document.querySelector("#margin-result")
};

let printers = [];
let filaments = [];
let activePrinter = null;
let storageAvailable = true;

function formatYen(value) {
  return yenFormatter.format(value);
}

function roundUpPrice(value, unit) {
  const incrementCount = value / unit;
  const tolerance = Number.EPSILON * Math.max(1, Math.abs(incrementCount)) * 4;
  return Math.ceil(incrementCount - tolerance) * unit;
}

function setFieldError(input, message) {
  const errorElement = document.querySelector(`#${input.id}-error`);
  if (errorElement) errorElement.textContent = message;
  input.setAttribute("aria-invalid", String(Boolean(message)));
}

function readInput(input, required) {
  if (input.validity.badInput) {
    return { value: null, error: "数値を入力してください。" };
  }

  if (input.value === "") {
    return required
      ? { value: null, error: "この項目を入力してください。" }
      : { value: null, error: "" };
  }

  const value = input.valueAsNumber;
  if (!Number.isFinite(value)) {
    return { value: null, error: "有効な数値を入力してください。" };
  }
  if (input.validity.rangeUnderflow) {
    return { value: null, error: "0以上の数値を入力してください。" };
  }
  if (input.validity.rangeOverflow) {
    return { value: null, error: "100以下の数値を入力してください。" };
  }

  return { value, error: "" };
}

function setResultsToPlaceholder() {
  Object.values(resultElements).forEach((element) => {
    element.textContent = "—";
  });
  document.querySelector("#target-price-result").textContent = "—";
  document.querySelector("#target-margin-price-result").textContent = "—";
  document.querySelector("#target-price-formula").textContent = "計算式：—";
  document.querySelector("#target-margin-price-formula").textContent = "計算式：—";
  document.querySelector("#profit-panel").dataset.status = "neutral";
  document.querySelector("#profit-status").textContent = "入力すると利益を計算します";
}

function resetTargetResults(message) {
  document.querySelector("#target-price-result").textContent = "—";
  document.querySelector("#target-margin-price-result").textContent = "—";
  document.querySelector("#target-price-note").textContent = message;
  document.querySelector("#target-margin-price-note").textContent = message;
  document.querySelector("#target-price-formula").textContent = "計算式：—";
  document.querySelector("#target-margin-price-formula").textContent = "計算式：—";
}

function updateTargetPrices(totalCost, commissionRate) {
  const targetProfit = readInput(targetProfitInput, false);
  const targetMargin = readInput(targetMarginInput, false);
  setFieldError(targetProfitInput, targetProfit.error);
  setFieldError(targetMarginInput, targetMargin.error);

  const roundingUnit = Number(document.querySelector("#rounding-unit").value);
  const profitOutput = document.querySelector("#target-price-result");
  const profitNote = document.querySelector("#target-price-note");
  const profitFormula = document.querySelector("#target-price-formula");
  const marginOutput = document.querySelector("#target-margin-price-result");
  const marginNote = document.querySelector("#target-margin-price-note");
  const marginFormula = document.querySelector("#target-margin-price-formula");

  if (targetProfit.error) {
    profitOutput.textContent = "—";
    profitNote.textContent = targetProfit.error;
    profitFormula.textContent = "計算式：—";
  } else if (targetProfit.value === null) {
    profitOutput.textContent = "—";
    profitNote.textContent = "目標利益額を入力すると必要価格を表示します。";
    profitFormula.textContent = "計算式：—";
  } else {
    const denominator = 1 - commissionRate;
    if (denominator <= 0) {
      profitOutput.textContent = "算出できません";
      profitNote.textContent = "販売手数料が100%の場合、必要販売価格を計算できません。";
      profitFormula.textContent = "計算式：—";
    } else {
      // Required price = (cost + target profit) / (1 - commission rate); round up to the selected price increment.
      const rawPrice = (totalCost + targetProfit.value) / denominator;
      const requiredPrice = roundUpPrice(rawPrice, roundingUnit);
      if (!Number.isFinite(requiredPrice)) {
        profitOutput.textContent = "算出できません";
        profitNote.textContent = "入力値が大きすぎるため、販売価格を計算できません。";
        profitFormula.textContent = "計算式：—";
      } else {
        profitOutput.textContent = formatYen(requiredPrice);
        profitNote.textContent = "手数料を差し引いて目標利益を確保できる価格です。";
        profitFormula.textContent =
          `計算式：切り上げ((総原価 ${formatYen(totalCost)} + 目標利益 ${formatYen(targetProfit.value)}) ÷ (1 − 手数料率 ${numberFormatter.format(commissionRate * 100)}%) / ${roundingUnit}) × ${roundingUnit}`;
      }
    }
  }

  if (targetMargin.error) {
    marginOutput.textContent = "—";
    marginNote.textContent = targetMargin.error;
    marginFormula.textContent = "計算式：—";
  } else if (targetMargin.value === null) {
    marginOutput.textContent = "—";
    marginNote.textContent = "目標利益率を入力すると必要価格を表示します。";
    marginFormula.textContent = "計算式：—";
  } else {
    const targetRate = targetMargin.value / 100;
    const denominator = 1 - commissionRate - targetRate;
    if (denominator <= 0) {
      marginOutput.textContent = "算出できません";
      marginNote.textContent = "目標利益率と販売手数料の合計が100%以上のため算出できません。";
      marginFormula.textContent = "計算式：—";
    } else {
      // Required price = cost / (1 - commission rate - target margin); round up to the selected price increment.
      const rawPrice = totalCost / denominator;
      const requiredPrice = roundUpPrice(rawPrice, roundingUnit);
      if (!Number.isFinite(requiredPrice)) {
        marginOutput.textContent = "算出できません";
        marginNote.textContent = "入力値が大きすぎるため、販売価格を計算できません。";
        marginFormula.textContent = "計算式：—";
      } else {
        marginOutput.textContent = formatYen(requiredPrice);
        marginNote.textContent = "手数料を差し引いた利益率が目標以上になる価格です。";
        marginFormula.textContent =
          `計算式：切り上げ(総原価 ${formatYen(totalCost)} ÷ (1 − 手数料率 ${numberFormatter.format(commissionRate * 100)}% − 目標利益率 ${numberFormatter.format(targetMargin.value)}%) / ${roundingUnit}) × ${roundingUnit}`;
      }
    }
  }
}

function recalculate() {
  const values = new Map();
  let hasRequiredError = false;

  requiredInputs.forEach((input) => {
    const result = readInput(input, true);
    setFieldError(input, result.error);
    if (result.error) {
      hasRequiredError = true;
    } else {
      values.set(input.name, result.value);
    }
  });

  updateFilamentUnitDisplay();

  if (hasRequiredError) {
    setResultsToPlaceholder();
    const targetProfit = readInput(targetProfitInput, false);
    const targetMargin = readInput(targetMarginInput, false);
    setFieldError(targetProfitInput, targetProfit.error);
    setFieldError(targetMarginInput, targetMargin.error);
    resetTargetResults("必須項目を入力すると必要価格を計算します。");
    document.querySelector("#calculation-status").textContent =
      "必須項目を入力し、エラーを修正してください。";
    return;
  }

  // Convert grams to kilograms and watt-hours to kilowatt-hours.
  // Printer depreciation is purchase price divided by lifetime hours, multiplied by print time.
  // Total cost excludes sales commission, which is subtracted from the sale price.
  const filamentCost =
    values.get("filament-price") * values.get("filament-amount") / 1000;
  const electricityCost =
    values.get("printer-power") * values.get("print-hours") / 1000 *
    values.get("electricity-rate");
  const depreciationCost = activePrinter
    ? activePrinter.purchasePrice / activePrinter.lifetimeHours * values.get("print-hours")
    : 0;
  const totalCost =
    filamentCost + electricityCost + depreciationCost + values.get("shipping-cost") +
    values.get("packaging-cost");
  const commissionRate = values.get("commission-rate") / 100;
  const commission = values.get("sale-price") * commissionRate;
  const profit = values.get("sale-price") - commission - totalCost;
  const calculatedValues = [filamentCost, electricityCost, depreciationCost, totalCost, commission, profit];

  if (!calculatedValues.every(Number.isFinite)) {
    setResultsToPlaceholder();
    document.querySelector("#calculation-status").textContent =
      "入力値が大きすぎるため計算できません。数値を確認してください。";
    resetTargetResults("入力値を確認してから再計算してください。");
    return;
  }

  resultElements.material.textContent = formatYen(filamentCost);
  resultElements.electricity.textContent = formatYen(electricityCost);
  resultElements.depreciation.textContent = formatYen(depreciationCost);
  resultElements.totalCost.textContent = formatYen(totalCost);
  resultElements.commission.textContent = formatYen(commission);
  resultElements.profit.textContent = formatYen(profit);

  const profitPanel = document.querySelector("#profit-panel");
  if (profit > 0) {
    profitPanel.dataset.status = "positive";
    document.querySelector("#profit-status").textContent = "利益が見込めます";
  } else if (profit < 0) {
    profitPanel.dataset.status = "negative";
    document.querySelector("#profit-status").textContent = "原価が販売価格を上回っています";
  } else {
    profitPanel.dataset.status = "positive";
    document.querySelector("#profit-status").textContent = "損益分岐点です";
  }

  const salePrice = values.get("sale-price");
  resultElements.margin.textContent = salePrice === 0
    ? "—"
    : `${numberFormatter.format(profit / salePrice * 100)}%`;
  updateTargetPrices(totalCost, commissionRate);

  document.querySelector("#calculation-status").textContent =
    salePrice === 0
      ? "計算しました。販売価格が0円のため、利益率は表示できません。"
      : "計算しました。入力を変更すると結果も更新されます。";
}

function updateFilamentUnitDisplay() {
  const priceInput = document.querySelector("#filament-price");
  const price = Number(priceInput.value);
  const amount = Number(document.querySelector("#filament-profile-price").value);
  const weight = Number(document.querySelector("#filament-weight").value);
  document.querySelector("#filament-unit-price").textContent =
    priceInput.value !== "" && Number.isFinite(price / 1000)
      ? `${numberFormatter.format(price / 1000)} 円/g`
      : "—";
  document.querySelector("#profile-filament-unit-price").textContent =
    weight > 0 && Number.isFinite(amount / weight)
      ? `${numberFormatter.format(amount / weight)} 円/g`
      : "—";
}

function setStorageStatus(message, isError) {
  const status = document.querySelector("#storage-status");
  status.textContent = message;
  status.dataset.status = isError ? "error" : "success";
}

function persistSettings() {
  if (!storageAvailable) return;
  const values = {};
  [...requiredInputs, targetProfitInput, targetMarginInput].forEach((input) => {
    values[input.id] = input.value;
  });
  const data = {
    version: 1,
    printers,
    filaments,
    values,
    roundingUnit: document.querySelector("#rounding-unit").value,
    printerId: document.querySelector("#printer-profile").value,
    filamentId: document.querySelector("#filament-profile").value
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    setStorageStatus("設定をこのブラウザーに保存しました。", false);
  } catch (error) {
    storageAvailable = false;
    setStorageStatus("設定を保存できませんでした。ブラウザーの保存領域を確認してください。", true);
  }
}

function loadSettings() {
  let raw;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    storageAvailable = false;
    setStorageStatus("ブラウザーの保存領域を利用できません。設定は保存されません。", true);
    return null;
  }
  if (!raw) return null;

  try {
    const data = JSON.parse(raw);
    return data && data.version === 1 ? data : null;
  } catch (error) {
    setStorageStatus("保存データを読み込めませんでした。データを初期化してください。", true);
    return null;
  }
}

function createId() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function populateProfileSelect(select, profiles, labelFor) {
  const selected = select.value;
  select.replaceChildren(new Option("手動入力", ""));
  profiles.forEach((profile) => {
    select.add(new Option(labelFor(profile), profile.id));
  });
  if (profiles.some((profile) => profile.id === selected)) select.value = selected;
}

function renderProfileSelects() {
  populateProfileSelect(
    document.querySelector("#printer-profile"),
    printers,
    (printer) => printer.name
  );
  populateProfileSelect(
    document.querySelector("#filament-profile"),
    filaments,
    (filament) => `${filament.manufacturer} / ${filament.material} / ${filament.color}`
  );
}

function fillPrinterEditor(printer) {
  document.querySelector("#printer-name").value = printer ? printer.name : "";
  document.querySelector("#printer-profile-power").value = printer ? printer.power : "";
  document.querySelector("#printer-purchase-price").value = printer ? printer.purchasePrice : "";
  document.querySelector("#printer-lifetime").value = printer ? printer.lifetimeHours : "";
  document.querySelector("#delete-printer").disabled = !printer;
  document.querySelector("#printer-profile-error").textContent = "";
}

function fillFilamentEditor(filament) {
  document.querySelector("#filament-manufacturer").value = filament ? filament.manufacturer : "";
  document.querySelector("#filament-material").value = filament ? filament.material : "";
  document.querySelector("#filament-color").value = filament ? filament.color : "";
  document.querySelector("#filament-profile-price").value = filament ? filament.price : "";
  document.querySelector("#filament-weight").value = filament ? filament.weight : "";
  document.querySelector("#delete-filament").disabled = !filament;
  document.querySelector("#filament-profile-error").textContent = "";
  updateFilamentUnitDisplay();
}

function applyPrinter(printer) {
  activePrinter = printer;
  fillPrinterEditor(printer);
  if (printer) {
    document.querySelector("#printer-power").value = printer.power;
  }
  recalculate();
  persistSettings();
}

function applyFilament(filament) {
  fillFilamentEditor(filament);
  if (filament) {
    document.querySelector("#filament-price").value = String(filament.price / filament.weight * 1000);
  }
  recalculate();
  persistSettings();
}

function savePrinter() {
  const name = document.querySelector("#printer-name").value.trim();
  const powerInput = document.querySelector("#printer-profile-power");
  const priceInput = document.querySelector("#printer-purchase-price");
  const lifetimeInput = document.querySelector("#printer-lifetime");
  const power = readInput(powerInput, true);
  const price = readInput(priceInput, true);
  const lifetime = readInput(lifetimeInput, true);
  const error = !name
    ? "プリンター名を入力してください。"
    : power.error || price.error || lifetime.error ||
      (lifetime.value === 0 ? "想定総稼働時間は0より大きい値を入力してください。" : "");
  if (error) {
    document.querySelector("#printer-profile-error").textContent = error;
    return;
  }

  const select = document.querySelector("#printer-profile");
  const existing = printers.find((printer) => printer.id === select.value);
  const printer = {
    id: existing ? existing.id : createId(),
    name,
    power: power.value,
    purchasePrice: price.value,
    lifetimeHours: lifetime.value
  };
  printers = existing
    ? printers.map((item) => item.id === existing.id ? printer : item)
    : [...printers, printer];
  renderProfileSelects();
  select.value = printer.id;
  applyPrinter(printer);
  document.querySelector("#printer-profile-error").textContent = "";
}

function saveFilament() {
  const manufacturer = document.querySelector("#filament-manufacturer").value.trim();
  const material = document.querySelector("#filament-material").value.trim();
  const color = document.querySelector("#filament-color").value.trim();
  const priceInput = document.querySelector("#filament-profile-price");
  const weightInput = document.querySelector("#filament-weight");
  const price = readInput(priceInput, true);
  const weight = readInput(weightInput, true);
  const error = !manufacturer || !material || !color
    ? "メーカー、材質、色をすべて入力してください。"
    : price.error || weight.error ||
      (weight.value === 0 ? "内容量は0より大きい値を入力してください。" : "");
  if (error) {
    document.querySelector("#filament-profile-error").textContent = error;
    return;
  }

  const select = document.querySelector("#filament-profile");
  const existing = filaments.find((filament) => filament.id === select.value);
  const filament = {
    id: existing ? existing.id : createId(),
    manufacturer,
    material,
    color,
    price: price.value,
    weight: weight.value
  };
  filaments = existing
    ? filaments.map((item) => item.id === existing.id ? filament : item)
    : [...filaments, filament];
  renderProfileSelects();
  select.value = filament.id;
  applyFilament(filament);
  document.querySelector("#filament-profile-error").textContent = "";
}

function deletePrinter() {
  const select = document.querySelector("#printer-profile");
  const selectedId = select.value;
  if (!selectedId) return;
  printers = printers.filter((printer) => printer.id !== selectedId);
  renderProfileSelects();
  select.value = "";
  activePrinter = null;
  fillPrinterEditor(null);
  persistSettings();
  recalculate();
}

function deleteFilament() {
  const select = document.querySelector("#filament-profile");
  const selectedId = select.value;
  if (!selectedId) return;
  filaments = filaments.filter((filament) => filament.id !== selectedId);
  renderProfileSelects();
  select.value = "";
  fillFilamentEditor(null);
  persistSettings();
  recalculate();
}

function initialize() {
  const saved = loadSettings();
  if (saved) {
    printers = Array.isArray(saved.printers) ? saved.printers.filter((item) =>
      item && typeof item.id === "string" && typeof item.name === "string" &&
      Number.isFinite(item.power) && item.power >= 0 &&
      Number.isFinite(item.purchasePrice) && item.purchasePrice >= 0 &&
      Number.isFinite(item.lifetimeHours) && item.lifetimeHours > 0
    ) : [];
    filaments = Array.isArray(saved.filaments) ? saved.filaments.filter((item) =>
      item && typeof item.id === "string" && typeof item.manufacturer === "string" &&
      typeof item.material === "string" && typeof item.color === "string" &&
      Number.isFinite(item.price) && item.price >= 0 &&
      Number.isFinite(item.weight) && item.weight > 0
    ) : [];
    if (saved.values && typeof saved.values === "object") {
      Object.entries(saved.values).forEach(([id, value]) => {
        const input = document.getElementById(id);
        if (input && input.type === "number" && typeof value === "string") input.value = value;
      });
    }
    if (saved.roundingUnit === "10" || saved.roundingUnit === "100") {
      document.querySelector("#rounding-unit").value = saved.roundingUnit;
    }
  }

  renderProfileSelects();
  if (saved && printers.some((printer) => printer.id === saved.printerId)) {
    const printerSelect = document.querySelector("#printer-profile");
    printerSelect.value = saved.printerId;
    activePrinter = printers.find((printer) => printer.id === saved.printerId);
    fillPrinterEditor(activePrinter);
    document.querySelector("#printer-power").value = activePrinter.power;
  }
  if (saved && filaments.some((filament) => filament.id === saved.filamentId)) {
    const filamentSelect = document.querySelector("#filament-profile");
    filamentSelect.value = saved.filamentId;
    const filament = filaments.find((item) => item.id === saved.filamentId);
    fillFilamentEditor(filament);
    document.querySelector("#filament-price").value =
      String(filament.price / filament.weight * 1000);
  }
  if (!saved) {
    fillPrinterEditor(null);
    fillFilamentEditor(null);
  }
  recalculate();
}

form.addEventListener("input", (event) => {
  if (event.target.matches("[data-required], #target-profit, #target-margin")) {
    recalculate();
    persistSettings();
  }
});
document.querySelector("#rounding-unit").addEventListener("change", () => {
  recalculate();
  persistSettings();
});
form.addEventListener("change", (event) => {
  if (event.target.matches("[data-required]")) persistSettings();
});
document.querySelector("#printer-profile").addEventListener("change", (event) => {
  const printer = printers.find((item) => item.id === event.target.value) || null;
  applyPrinter(printer);
});
document.querySelector("#filament-profile").addEventListener("change", (event) => {
  const filament = filaments.find((item) => item.id === event.target.value) || null;
  applyFilament(filament);
});
document.querySelector("#save-printer").addEventListener("click", savePrinter);
document.querySelector("#save-filament").addEventListener("click", saveFilament);
document.querySelector("#new-printer").addEventListener("click", () => {
  document.querySelector("#printer-profile").value = "";
  applyPrinter(null);
});
document.querySelector("#new-filament").addEventListener("click", () => {
  document.querySelector("#filament-profile").value = "";
  applyFilament(null);
});
document.querySelector("#delete-printer").addEventListener("click", deletePrinter);
document.querySelector("#delete-filament").addEventListener("click", deleteFilament);
document.querySelector("#reset-settings").addEventListener("click", () => {
  if (!window.confirm("登録した設定と保存済みの入力値をすべて初期化します。よろしいですか？")) return;
  try {
    localStorage.removeItem(STORAGE_KEY);
    printers = [];
    filaments = [];
    activePrinter = null;
    form.querySelectorAll("input[type='number']").forEach((input) => {
      input.value = "";
    });
    document.querySelector("#rounding-unit").value = "10";
    document.querySelector("#printer-profile").value = "";
    document.querySelector("#filament-profile").value = "";
    renderProfileSelects();
    fillPrinterEditor(null);
    fillFilamentEditor(null);
    setStorageStatus("保存データを初期化しました。", false);
    recalculate();
  } catch (error) {
    setStorageStatus("保存データを初期化できませんでした。ブラウザーの保存領域を確認してください。", true);
  }
});

[
  "#filament-profile-price",
  "#filament-weight"
].forEach((selector) => {
  document.querySelector(selector).addEventListener("input", updateFilamentUnitDisplay);
});

initialize();
