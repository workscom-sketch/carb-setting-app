const $ = (id) => document.getElementById(id);

const inputs = [
  "bikeName",
  "mainJet",
  "pilotJet",
  "needleClip",
  "airScrew",
  "baseTemp",
  "baseAltitude",
  "baseHumidity",
  "targetTemp",
  "targetAltitude",
  "targetHumidity",
  "jetStep",
];

const symptomAdvice = {
  bog: "開け始めで一瞬落ちる時は、スロー系とニードル下側を確認。薄い失速ならASを少し閉じる、濃い失速ならASを開ける方向。",
  hesitate: "中開度のもたつきはニードル段数が主役。薄い感じならクリップを下げて濃く、重い感じならクリップを上げて薄く。",
  surge: "一定巡航の息つきは薄いサインが多め。二次エア、燃料流量、ニードル径、SJを順に確認。",
  rich: "ボコつきや黒煙は濃い方向。MJを一段下げる前に、チョーク戻り、油面、エアクリーナー詰まりも見る。",
  hot: "高回転で焼け気味なら全開域を優先。プラグと排気温を見ながらMJを一段濃くする候補。",
  idle: "アイドル不安定はAS、SJ、油面、二次エアの順で切り分け。ASが極端ならSJ番手を見直す。",
};

const state = {
  activeSymptoms: new Set(),
  logs: JSON.parse(localStorage.getItem("carbTuneLogs") || "[]"),
  setups: JSON.parse(localStorage.getItem("carbTuneSetups") || "[]"),
};

function numeric(id) {
  return Number($(id).value || 0);
}

function pressureAtAltitude(altitude) {
  return 101325 * Math.pow(1 - (0.0065 * altitude) / 288.15, 5.25588);
}

function saturationVaporPressure(tempC) {
  return 610.94 * Math.exp((17.625 * tempC) / (tempC + 243.04));
}

function airDensity(tempC, altitudeM, humidityPercent) {
  const tempK = tempC + 273.15;
  const pressure = pressureAtAltitude(altitudeM);
  const vapor = (Math.max(0, Math.min(100, humidityPercent)) / 100) * saturationVaporPressure(tempC);
  const dryPressure = pressure - vapor;
  return dryPressure / (287.05 * tempK) + vapor / (461.495 * tempK);
}

function roundToStep(value, step) {
  return Math.round(value / step) * step;
}

function formatJet(value) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function clipText(clip) {
  return `${clip}段目`;
}

function calculate() {
  const baseDensity = airDensity(numeric("baseTemp"), numeric("baseAltitude"), numeric("baseHumidity"));
  const targetDensity = airDensity(numeric("targetTemp"), numeric("targetAltitude"), numeric("targetHumidity"));
  const densityChange = (targetDensity / baseDensity - 1) * 100;
  const jetStep = numeric("jetStep");

  const mainBase = numeric("mainJet");
  const pilotBase = numeric("pilotJet");
  const mainCandidate = roundToStep(mainBase * (1 + densityChange / 100), jetStep);
  const pilotCandidate = roundToStep(pilotBase * (1 + (densityChange / 100) * 0.45), 0.5);
  const mainDelta = mainCandidate - mainBase;

  let direction = "変更なし";
  let checkRange = "全域";
  let mainNote = "基準から変更なし";
  let pilotNote = "低開度は症状で微調整";
  let needleNote = "中開度のつながりを見る";
  let needle = numeric("needleClip");

  if (densityChange > 2) {
    direction = "濃くする";
    mainNote = `空気が濃いのでMJを${formatJet(Math.abs(mainDelta))}番ほど上げる候補`;
    pilotNote = "開け始めが薄ければSJを0.5〜1.0上げる";
    needle = Math.min(7, needle + 1);
    needleNote = "薄ければクリップを下げて濃くする";
    checkRange = "1/2〜全開";
  } else if (densityChange < -2) {
    direction = "薄くする";
    mainNote = `空気が薄いのでMJを${formatJet(Math.abs(mainDelta))}番ほど下げる候補`;
    pilotNote = "重ければSJを0.5〜1.0下げる";
    needle = Math.max(1, needle - 1);
    needleNote = "濃ければクリップを上げて薄くする";
    checkRange = "1/4〜全開";
  }

  if (state.activeSymptoms.has("hot")) {
    direction = "安全側に濃く";
    checkRange = "3/4〜全開";
  }

  $("recMainJet").textContent = formatJet(mainCandidate);
  $("recPilotJet").textContent = formatJet(pilotCandidate);
  $("recNeedle").textContent = clipText(needle);
  $("mainJetNote").textContent = mainNote;
  $("pilotJetNote").textContent = pilotNote;
  $("needleNote").textContent = needleNote;
  $("tuneDirection").textContent = direction;
  $("densityReadout").textContent = `${targetDensity.toFixed(3)} kg/m³`;
  $("checkRange").textContent = checkRange;
  $("densityPill").textContent = `${densityChange >= 0 ? "+" : ""}${densityChange.toFixed(1)}%`;
}

function currentSetup() {
  return {
    id: crypto.randomUUID(),
    name: $("bikeName").value.trim() || "Untitled setup",
    mainJet: $("mainJet").value,
    pilotJet: $("pilotJet").value,
    needleClip: $("needleClip").value,
    airScrew: $("airScrew").value,
    baseTemp: $("baseTemp").value,
    baseAltitude: $("baseAltitude").value,
    baseHumidity: $("baseHumidity").value,
    jetStep: $("jetStep").value,
  };
}

function applySetup(setup) {
  $("bikeName").value = setup.name;
  ["mainJet", "pilotJet", "needleClip", "airScrew", "baseTemp", "baseAltitude", "baseHumidity", "jetStep"].forEach((key) => {
    if (setup[key] !== undefined) $(key).value = setup[key];
  });
  calculate();
}

function renderSetups() {
  const select = $("setupSelect");
  select.innerHTML = '<option value="">保存済みなし</option>';
  state.setups.forEach((setup) => {
    const option = document.createElement("option");
    option.value = setup.id;
    option.textContent = setup.name;
    select.appendChild(option);
  });
}

function renderLogs() {
  const list = $("logList");
  list.innerHTML = "";
  state.logs.slice(0, 6).forEach((log) => {
    const entry = document.createElement("article");
    entry.className = "log-entry";
    entry.innerHTML = `<time>${log.date}</time><p>${log.text}</p>`;
    list.appendChild(entry);
  });
}

function updateAdvice() {
  const selected = [...state.activeSymptoms];
  $("symptomAdvice").textContent =
    selected.length === 0
      ? "症状を選ぶと、天候補正に重ねる確認ポイントを表示します。"
      : selected.map((key) => symptomAdvice[key]).join(" ");
  calculate();
}

inputs.forEach((id) => {
  $(id).addEventListener("input", calculate);
});

$("saveSetup").addEventListener("click", () => {
  const setup = currentSetup();
  state.setups = [setup, ...state.setups.filter((item) => item.name !== setup.name)].slice(0, 8);
  localStorage.setItem("carbTuneSetups", JSON.stringify(state.setups));
  renderSetups();
  $("setupSelect").value = setup.id;
});

$("setupSelect").addEventListener("change", (event) => {
  const setup = state.setups.find((item) => item.id === event.target.value);
  if (setup) applySetup(setup);
});

$("symptomList").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-symptom]");
  if (!button) return;
  const key = button.dataset.symptom;
  if (state.activeSymptoms.has(key)) {
    state.activeSymptoms.delete(key);
    button.classList.remove("active");
  } else {
    state.activeSymptoms.add(key);
    button.classList.add("active");
  }
  updateAdvice();
});

$("clearSymptoms").addEventListener("click", () => {
  state.activeSymptoms.clear();
  document.querySelectorAll(".symptom-list button").forEach((button) => button.classList.remove("active"));
  updateAdvice();
});

$("addLog").addEventListener("click", () => {
  const text = $("rideNote").value.trim();
  if (!text) return;
  const log = {
    date: new Intl.DateTimeFormat("ja-JP", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date()),
    text: `${$("bikeName").value}: MJ ${$("recMainJet").textContent}, SJ ${$("recPilotJet").textContent}, ${$("recNeedle").textContent}。${text}`,
  };
  state.logs = [log, ...state.logs].slice(0, 30);
  localStorage.setItem("carbTuneLogs", JSON.stringify(state.logs));
  renderLogs();
});

$("exportData").addEventListener("click", () => {
  const payload = {
    exportedAt: new Date().toISOString(),
    setup: currentSetup(),
    recommendation: {
      mainJet: $("recMainJet").textContent,
      pilotJet: $("recPilotJet").textContent,
      needle: $("recNeedle").textContent,
      direction: $("tuneDirection").textContent,
      density: $("densityReadout").textContent,
    },
    logs: state.logs,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "carb-tune-board.json";
  link.click();
  URL.revokeObjectURL(url);
});

renderSetups();
renderLogs();
calculate();
