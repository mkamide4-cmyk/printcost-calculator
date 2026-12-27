"use strict";

const form = document.querySelector("#calculator-form");
const requiredInputs = [...form.querySelectorAll("[data-required]")];
const targetProfitInput = document.querySelector("#target-profit");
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
  totalCost: document.querySelector("#total-cost-result"),
  commission: document.querySelector("#commission-result"),
  profit: document.querySelector("#profit-result"),
  margin: document.querySelector("#margin-result")
};

function formatYen(value) {
  return yenFormatter.format(value);
}

function setFieldError(input, message) {
  const errorElement = document.querySelector(`#${input.id}-error`);
  errorElement.textContent = message;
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
  document.querySelector("#profit-panel").dataset.status = "neutral";
  document.querySelector("#profit-status").textContent = "入力すると利益を計算します";
}

function updateTargetPrice(totalCost, commissionRate) {
  const target = readInput(targetProfitInput, false);
  setFieldError(targetProfitInput, target.error);

  const output = document.querySelector("#target-price-result");
  const note = document.querySelector("#target-price-note");

  if (target.error) {
    output.textContent = "—";
    note.textContent = target.error;
    return;
  }
  if (target.value === null) {
    output.textContent = "—";
    note.textContent = "販売手数料を差し引いて目標利益が残る価格です。";
    return;
  }
  if (commissionRate >= 1) {
    output.textContent = "算出できません";
    note.textContent = "販売手数料が100%の場合、必要販売価格を計算できません。";
    return;
  }

  // Required price = (cost + target profit) / (1 - commission rate); round up to a whole yen.
  const requiredPrice = Math.ceil((totalCost + target.value) / (1 - commissionRate));
  if (!Number.isFinite(requiredPrice)) {
    output.textContent = "算出できません";
    note.textContent = "入力値が大きすぎるため、販売価格を計算できません。";
    return;
  }

  output.textContent = formatYen(requiredPrice);
  note.textContent = "手数料を差し引いて目標利益を確保できる価格です。";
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

  if (hasRequiredError) {
    setResultsToPlaceholder();
    const target = readInput(targetProfitInput, false);
    setFieldError(targetProfitInput, target.error);
    document.querySelector("#target-price-note").textContent =
      target.error || "必須項目を入力すると必要価格を計算します。";
    document.querySelector("#calculation-status").textContent =
      "必須項目を入力し、エラーを修正してください。";
    return;
  }

  // Convert grams to kilograms and watt-hours to kilowatt-hours.
  // Total cost excludes the sales commission, which is subtracted from the sale price.
  const filamentCost =
    values.get("filament-price") * values.get("filament-amount") / 1000;
  const electricityCost =
    values.get("printer-power") * values.get("print-hours") / 1000 *
    values.get("electricity-rate");
  const totalCost =
    filamentCost + electricityCost + values.get("shipping-cost") +
    values.get("packaging-cost");
  const commissionRate = values.get("commission-rate") / 100;
  const commission = values.get("sale-price") * commissionRate;
  const profit = values.get("sale-price") - commission - totalCost;
  const calculatedValues = [filamentCost, electricityCost, totalCost, commission, profit];

  if (!calculatedValues.every(Number.isFinite)) {
    setResultsToPlaceholder();
    document.querySelector("#calculation-status").textContent =
      "入力値が大きすぎるため計算できません。数値を確認してください。";
    document.querySelector("#target-price-result").textContent = "—";
    document.querySelector("#target-price-note").textContent =
      "入力値を確認してから再計算してください。";
    return;
  }

  resultElements.material.textContent = formatYen(filamentCost);
  resultElements.electricity.textContent = formatYen(electricityCost);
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
  updateTargetPrice(totalCost, commissionRate);

  document.querySelector("#calculation-status").textContent =
    salePrice === 0
      ? "計算しました。販売価格が0円のため、利益率は表示できません。"
      : "計算しました。入力を変更すると結果も更新されます。";
}

form.addEventListener("input", recalculate);
recalculate();
