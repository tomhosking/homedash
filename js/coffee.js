import { load, save } from './store.js';
import { $, button, closeDialog, h, icon, openDialog } from './ui.js';

const STARTERS = [
  { id: 'v60', name: 'V60', dose: 15, water: 250, grind: '65', temp: '88°C', time: '3:00' },
  { id: 'aeropress', name: 'AeroPress', dose: 15, water: 250, grind: '52', temp: '88°C', time: '2:30' },
];

const getRecipes = () => load('recipes', STARTERS);

// A grinder setting means nothing on its own.
const grindLabel = ({ grind }) => (/^[\d.]+$/.test(grind) ? `Grind ${grind}` : grind);

const ratio = ({ dose, water }) => `1:${Number((water / dose).toFixed(1))}`;

export function renderCoffee() {
  const recipes = getRecipes();
  $('coffee').replaceChildren(...(recipes.length ? recipes.map((recipe) => h('li', {},
    h('button', { type: 'button', onclick: () => showRecipe(recipe) },
      h('span.name', {}, recipe.name),
      recipe.grind && h('span.grind', {}, grindLabel(recipe)),
      h('span.quiet', {}, `${recipe.dose} g `, icon('arrow'), ` ${recipe.water} g`, recipe.temp && `, ${recipe.temp}`)))) : [h('li.empty', {}, 'No recipes yet.')]));
}

function showRecipe(recipe) {
  const facts = [['Grind', recipe.grind], ['Coffee', `${recipe.dose} g`], ['Water', `${recipe.water} g`], ['Ratio', ratio(recipe)], ['Temperature', recipe.temp], ['Time', recipe.time]];
  openDialog(recipe.name,
    h('dl.facts', {}, facts.filter(([, value]) => value).map(([label, value]) => h('div', {}, h('dt', {}, label), h('dd', {}, value)))),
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
    h('div.row', {}, field('Coffee (g)', 'dose', amount), field('Water (g)', 'water', amount)),
    h('div.row', {}, field('Grind', 'grind', { placeholder: '65' }), field('Temperature', 'temp', { placeholder: '88°C' }), field('Time', 'time', { placeholder: '3:00' })),
    h('footer', {}, h('button.primary', { type: 'submit' }, 'Save recipe'), recipe && button('Delete', remove)));
  openDialog(recipe ? `Edit ${recipe.name}` : 'Add a recipe', form);
}
