const dailyMealShares = { breakfast: 25, lunch: 37.5, dinner: 37.5 };
const mealNutrients = [
  ['k', '热量', 'kcal'],
  ['p', '蛋白质', 'g'],
  ['c', '碳水', 'g'],
  ['f', '脂肪', 'g']
];
const mealPortions = ['a', 'b'];

function validMealShares(shares) {
  if (!shares) return false;
  const values = Object.keys(meals).map(key => shares[key]);
  return values.every(value => Number.isFinite(value) && value >= 0 && value <= 100) &&
    Math.abs(values.reduce((sum, value) => sum + value, 0) - 100) < 0.000001;
}

function mealShares() {
  return validMealShares(S.mealShares) ? S.mealShares : dailyMealShares;
}

function saveMealShares(event) {
  event.preventDefault();
  const shares = Object.fromEntries(
    Object.keys(meals).map(key => [key, $('share-' + key).valueAsNumber])
  );
  if (!validMealShares(shares)) {
    $('meal-share-status').textContent = '三餐比例相加需要等于 100%。';
    return;
  }
  S.mealShares = shares;
  save();
  updateMealSuggestion();
  $('meal-share-status').textContent = '三餐比例已保存。';
}

function mealTargets() {
  const share = mealShares()[meal] / 100;
  return S.people.map(person => mealNutrients.map(([key]) => {
    const value = person[key];
    return Number.isFinite(value) && value >= 0 ? value * share : null;
  }));
}

function hasMacroTargets(target) {
  const macros = target.slice(1);
  return macros.every(Number.isFinite) && macros.some(value => value > 0);
}

function mealChoices() {
  const choices = S.mealChoices?.[day]?.[meal];
  return Array.isArray(choices) ? [...new Set(choices.filter(id =>
    typeof id === 'string' && Object.hasOwn(S.foods, id)
  ))] : [];
}

function setMealChoices(choices) {
  S.mealChoices ??= {};
  S.mealChoices[day] ??= {};
  S.mealChoices[day][meal] = choices;
  save();
  updateMealSuggestion();
}

function addMealChoice() {
  const id = $('meal-choice').value;
  if (Object.hasOwn(S.foods, id)) setMealChoices([...mealChoices(), id]);
}

function removeMealChoice(index) {
  setMealChoices(mealChoices().filter((_, choiceIndex) => choiceIndex !== index));
}

function fitMealPortions(ids, target, existing) {
  const scales = target.slice(1).map(value => Math.max(value, 1));
  const columns = ids.map(id => S.foods[id].slice(2).map((value, i) => value / scales[i]));
  const residual = target.slice(1).map((value, i) => (value - existing[i + 1]) / scales[i]);
  const portions = ids.map(() => 0);
  // One unit is 100 g. Adjust one food at a time to minimize the relative macro differences.
  for (let iteration = 0; iteration < 400; iteration++) {
    let largestChange = 0;
    columns.forEach((column, j) => {
      const power = column.reduce((sum, value) => sum + value * value, 0);
      if (!power) return;
      const adjustment = column.reduce((sum, value, i) => sum + value * residual[i], 0) / power;
      const next = Math.max(0, Math.min(50, portions[j] + adjustment));
      const change = next - portions[j];
      portions[j] = next;
      column.forEach((value, i) => { residual[i] -= value * change; });
      largestChange = Math.max(largestChange, Math.abs(change));
    });
    if (largestChange < 0.00001) break;
  }
  return portions.map(portion => fmt(portion * 100));
}

function buildMealSuggestion(ids, targets) {
  const ready = targets.map(hasMacroTargets);
  if (!ids.length || !ready.some(Boolean)) return null;

  const existing = plan()[meal].map(item => {
    const kept = { ...item };
    mealPortions.forEach((who, i) => {
      if (ready[i] && (ids.includes(item.id) || item.suggested?.[who])) kept[who] = 0;
    });
    return kept;
  }).filter(item => item.a || item.b || (!item.suggested && !ids.includes(item.id)));

  const portions = mealPortions.map((who, i) => ready[i]
    ? fitMealPortions(ids, targets[i], totals(existing, who))
    : ids.map(() => null));
  const suggestions = ids.map((id, i) => row(id, portions[0][i], portions[1][i]));
  const rows = existing.filter(item => !ids.includes(item.id));
  for (const suggestion of suggestions) {
    const kept = existing.filter(item => item.id === suggestion.id);
    const amounts = mealPortions.map(who => suggestion[who] ??
      kept.reduce((sum, item) => sum + item[who], 0));
    if (amounts.some(value => value > 0)) {
      const item = row(suggestion.id, ...amounts);
      item.suggested = Object.fromEntries(mealPortions.map((who, i) =>
        [who, ready[i] || kept.some(entry => entry.suggested?.[who])]
      ));
      rows.push(item);
    }
  }
  return { suggestions, rows };
}

function mealPlanner() {
  const shares = mealShares();
  return `<section class="card" aria-labelledby="meal-planner-title">
    <h2 id="meal-planner-title">${meals[meal]}目标与食材换算</h2>
    <div id="meal-targets"></div>
    <details class="meal-share-details">
      <summary>调整三餐比例</summary>
      <form onsubmit="saveMealShares(event)">
        <div class="grid meal-share-grid">${Object.entries(meals).map(([key, name]) => `
          <div><label for="share-${key}">${name}占全天 %</label><input id="share-${key}" type="number" min="0" max="100" step="any" required value="${shares[key]}"></div>
        `).join('')}</div>
        <button type="submit" class="alt">保存比例</button>
        <small id="meal-share-status" role="status"></small>
      </form>
    </details>
    <h3>选择这餐吃什么</h3>
    <p class="muted">每个日期的早餐、午餐、晚餐可单独选择。已登记的其他食材用量会计入换算。</p>
    <label for="meal-choice">参与换算的食材</label>
    <div class="row meal-choice-row">
      <select id="meal-choice" onchange="$('add-meal-choice').disabled = !this.value"></select>
      <button id="add-meal-choice" class="alt" onclick="addMealChoice()" type="button">添加</button>
    </div>
    <div id="meal-picked" class="meal-picked"></div>
    <div id="meal-suggestion" aria-live="polite"></div>
    <button id="apply-meal-suggestion" type="button" onclick="applyMealSuggestion()" disabled>用建议克数更新本餐</button>
    <p id="meal-apply-status" class="muted" role="status"></p>
  </section>`;
}

function amountLabel(value, unit = '') {
  return value === null ? '—' : (unit ? fmt(value) + ' ' + unit : fmt(value));
}

function mealNutritionTable(targets, actual) {
  const headings = mealNutrients.map(([, name, unit]) => `<th scope="col">${name} (${unit})</th>`).join('');
  return `<div class="scroll"><table class="meal-target-table">
    <thead><tr><th scope="col">本餐</th>${headings}</tr></thead>
    <tbody>${targets.map((target, i) => `
      <tr><th scope="row">${esc(S.people[i].name)} · 目标</th>${target.map(value => `<td>${amountLabel(value)}</td>`).join('')}</tr>
      ${actual ? `<tr><th scope="row">${esc(S.people[i].name)} · 预计</th>${actual[i].map((value, j) => {
        const delta = target[j] === null ? null : fmt(value - target[j]);
        const difference = delta === null ? '' : `<small>${delta === 0 ? '达到目标' : (delta > 0 ? '超出 ' : '还差 ') + Math.abs(delta)}</small>`;
        return `<td>${fmt(value)}${difference}</td>`;
      }).join('')}</tr>` : ''}
    `).join('')}</tbody></table></div>`;
}

function updateMealSuggestion() {
  const targets = mealTargets();
  const ids = mealChoices();
  const suggestion = buildMealSuggestion(ids, targets);
  const notReady = S.people.filter((_, i) => !hasMacroTargets(targets[i]));
  const setup = mealShares()[meal] === 0
    ? '<p class="muted">这餐的分配比例为 0%，可在「调整三餐比例」修改。</p>'
    : notReady.length
    ? `<p class="muted">${notReady.map(person => esc(person.name)).join('、')}在「我的」补齐每日蛋白质、碳水和脂肪目标后，即可换算。</p>`
    : '';
  $('meal-targets').innerHTML = `<p class="muted">按每日目标的 ${mealShares()[meal]}% 分配给${meals[meal]}。</p>` +
    mealNutritionTable(targets) + setup;

  const available = Object.entries(S.foods).filter(([id, food]) =>
    !ids.includes(id) && food.slice(2).some(value => value > 0)
  );
  $('meal-choice').innerHTML = '<option value="">选择食材</option>' +
    available.map(([id, food]) => `<option value="${esc(id)}">${esc(food[0])}</option>`).join('');
  $('add-meal-choice').disabled = true;
  $('meal-picked').innerHTML = ids.map((id, i) =>
    `<button type="button" class="alt" aria-label="移除${esc(S.foods[id][0])}" onclick="removeMealChoice(${i})">${esc(S.foods[id][0])} ×</button>`
  ).join('');

  $('apply-meal-suggestion').disabled = !suggestion;
  $('meal-apply-status').textContent = '';
  $('meal-suggestion').innerHTML = suggestion ? `
    <h3>建议称重</h3>
    <div class="scroll"><table><thead><tr><th scope="col">食材</th>
      ${S.people.map(person => `<th scope="col">${esc(person.name)}</th>`).join('')}
      <th scope="col">合计</th></tr></thead>
      <tbody>${suggestion.suggestions.map(item => `<tr>
        <td>${esc(S.foods[item.id][0])}</td>
        <td>${amountLabel(item.a, 'g')}</td><td>${amountLabel(item.b, 'g')}</td>
        <td>${amountLabel(item.a === null || item.b === null ? null : item.a + item.b, 'g')}</td>
      </tr>`).join('')}</tbody></table></div>
    <h3>换算后整餐营养</h3>
    ${mealNutritionTable(targets, mealPortions.map(who => totals(suggestion.rows, who)))}
    <p class="muted">克数尽量匹配蛋白质、碳水和脂肪目标，热量按食材库估算。</p>
  ` : '';
}

function applyMealSuggestion() {
  const suggestion = buildMealSuggestion(mealChoices(), mealTargets());
  if (!suggestion) return;
  editPlan()[meal] = suggestion.rows;
  save();
  render();
  $('meal-apply-status').textContent = '已更新 ' + day + ' 的' + meals[meal] + '计划。';
}
