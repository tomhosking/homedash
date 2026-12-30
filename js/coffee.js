import { load, save } from './store.js';
import { $, button, closeDialog, h, openDialog } from './ui.js';

const STARTERS = [
  {
    id: 'v60', name: 'V60', dose: 15, water: 250, grind: 'Medium-fine', temp: '95°C', time: '3:00',
    steps: 'Rinse the filter and warm the cone\nPour 50 g, swirl, and wait until 0:45\nPour to 150 g by 1:15\nPour to 250 g by 1:45, then swirl gently\nLet it drain, finishing around 3:00',
  },
  {
    id: 'aeropress', name: 'AeroPress', dose: 11, water: 200, grind: 'Medium-fine', temp: '99°C', time: '2:30',
    steps: 'Set the AeroPress on the cup with a filter in the cap\nPour in all 200 g and rest the plunger on top\nWait until 2:00, then swirl\nWait 30 seconds\nPress gently, all the way down',
  },
  {
    id: 'french-press', name: 'French press', dose: 30, water: 500, grind: 'Medium', temp: '99°C', time: '9:00',
    steps: 'Pour in all the water and wait 4 minutes\nStir the crust and scoop off the foam\nWait another 5 minutes\nRest the plunger on the surface without pressing\nPour slowly',
  },
  {
    id: 'espresso', name: 'Espresso', dose: 18, water: 36, grind: 'Fine', temp: '93°C', time: '0:28',
    steps: 'Grind, level and tamp\nStart the shot and the timer together\nStop at 36 g in the cup, around 28 seconds\nToo fast: grind finer. Too slow: grind coarser',
  },
];

const getRecipes = () => load('recipes', STARTERS);

const ratio = ({ dose, water }) => `1:${Number((water / dose).toFixed(1))}`;

export function renderCoffee() {
  const recipes = getRecipes();
  $('coffee').replaceChildren(...(recipes.length ? recipes.map((recipe) => h('li', {},
    h('button', { type: 'button', onclick: () => showRecipe(recipe) },
      h('span.name', {}, recipe.name),
      h('span.amounts', {}, `${recipe.dose} g`, h('i', {}, '→'), `${recipe.water} g`),
      h('span.quiet', {}, [recipe.grind, recipe.temp, recipe.time].filter(Boolean).join(', '))))) : [h('li.empty', {}, 'No recipes yet.')]));
}

function showRecipe(recipe) {
  const facts = [['Coffee', `${recipe.dose} g`], ['Water', `${recipe.water} g`], ['Ratio', ratio(recipe)], ['Grind', recipe.grind], ['Temperature', recipe.temp], ['Time', recipe.time]];
  const steps = recipe.steps.split('\n').filter((step) => step.trim());
  openDialog(recipe.name,
    h('dl.facts', {}, facts.filter(([, value]) => value).map(([label, value]) => h('div', {}, h('dt', {}, label), h('dd', {}, value)))),
    h('ol.steps', {}, steps.map((step) => h('li', {}, step))),
    h('footer', {}, button('Edit', () => editRecipe(recipe))));
}

export function editRecipe(recipe) {
  const field = (label, name, attrs = {}) => h('label', {}, label, h('input', { name, value: recipe?.[name] ?? '', autocomplete: 'off', ...attrs }));
  const amount = { type: 'number', min: '0.1', step: '0.1', required: true, inputMode: 'decimal' };

  const submit = (event) => {
    event.preventDefault();
    const values = Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, value.trim()]));
    const saved = { id: recipe?.id ?? crypto.randomUUID(), ...values, dose: Number(values.dose), water: Number(values.water) };
    const recipes = getRecipes();
    save('recipes', recipe ? recipes.map((item) => (item.id === recipe.id ? saved : item)) : [...recipes, saved]);
    closeDialog();
    renderCoffee();
  };

  const remove = () => {
    if (!confirm(`Delete ${recipe.name}?`)) return;
    save('recipes', getRecipes().filter((item) => item.id !== recipe.id));
    closeDialog();
    renderCoffee();
  };

  const form = h('form', { onsubmit: submit },
    field('Name', 'name', { required: true, placeholder: 'Sunday V60' }),
    h('div.row', {}, field('Coffee (g)', 'dose', amount), field('Water, or espresso in the cup (g)', 'water', amount)),
    h('div.row', {}, field('Grind', 'grind', { placeholder: 'Medium-fine' }), field('Temperature', 'temp', { placeholder: '95°C' }), field('Time', 'time', { placeholder: '3:00' })),
    h('label', {}, 'Steps, one per line', h('textarea', { name: 'steps', rows: 6, value: recipe?.steps ?? '' })),
    h('footer', {}, h('button.primary', { type: 'submit' }, 'Save recipe'), recipe && button('Delete', remove)));
  openDialog(recipe ? `Edit ${recipe.name}` : 'Add a recipe', form);
}
