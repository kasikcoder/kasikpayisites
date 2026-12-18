const sections = [...document.querySelectorAll('main section')];
const nav = document.querySelector('nav');
const links = [...nav.querySelectorAll('a')];
const search = document.querySelector('#search');
const toggle = document.querySelector('header button');
const input = search.querySelector('input');
const empty = document.querySelector('[role=status]');

function markCategory() {
  if (!search.hidden) return;
  const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1;
  const target = sections.findIndex(section =>
    '#' + section.id === location.hash && section.getBoundingClientRect().top >= nav.offsetHeight - 1);
  const current = atEnd ? (links[target] || links.at(-1)) :
    links[sections.findLastIndex(section => section.getBoundingClientRect().top <= nav.offsetHeight + 40)] || links[0];
  if (current.hasAttribute('aria-current')) return;
  nav.querySelector('[aria-current]')?.removeAttribute('aria-current');
  current.setAttribute('aria-current', 'location');
  nav.scrollLeft += current.getBoundingClientRect().left + current.offsetWidth / 2 - window.innerWidth / 2;
}

function normalize(value) {
  return value.toLocaleLowerCase('tr').normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ı', 'i').replace(/[’']/g, '');
}

function filterMenu() {
  const query = normalize(input.value.trim());
  for (const section of sections) {
    const category = normalize(section.querySelector('h2').textContent);
    for (const item of section.querySelectorAll('li, p')) {
      item.hidden = !normalize(category + ' ' + item.textContent).includes(query);
    }
    section.hidden = !section.querySelector('li:not([hidden]), p:not([hidden])');
  }
  empty.hidden = sections.some(section => !section.hidden);
}

function toggleSearch() {
  search.hidden = !search.hidden;
  nav.hidden = !search.hidden;
  toggle.setAttribute('aria-expanded', String(!search.hidden));
  input.value = '';
  filterMenu();
  (search.hidden ? toggle : input).focus();
  markCategory();
}

toggle.hidden = false;
toggle.addEventListener('click', toggleSearch);
search.querySelector('button').addEventListener('click', toggleSearch);
search.addEventListener('keydown', event => {
  if (event.key === 'Escape') toggleSearch();
});
input.addEventListener('input', filterMenu);
window.addEventListener('scroll', markCategory, { passive:true });
window.addEventListener('resize', markCategory);
window.addEventListener('hashchange', markCategory);
markCategory();
