import creatureKitVendor from '../vendor/creature-kit/VENDOR.json' with {type:'json'};

export {};

const searchControls = document.querySelector<HTMLElement>('#lab-search-controls')!;
const searchInput = document.querySelector<HTMLInputElement>('#lab-search')!;
const categoryInput = document.querySelector<HTMLSelectElement>('#lab-category')!;
const repositoryInput = document.querySelector<HTMLSelectElement>('#lab-repository')!;
const clearButton = document.querySelector<HTMLButtonElement>('#clear-lab-search')!;
const showAllButton = document.querySelector<HTMLButtonElement>('#show-all-labs')!;
const resultCount = document.querySelector<HTMLElement>('#lab-search-count')!;
const searchUrlStatus = document.querySelector<HTMLElement>('#lab-search-url-status')!;
const emptyResult = document.querySelector<HTMLElement>('#lab-search-empty')!;
const categoryLinks = Array.from(document.querySelectorAll<HTMLAnchorElement>('.on-this-page a'));
const creatureKitPin = creatureKitVendor.kit;
if (typeof creatureKitPin.version === 'string' && /^[a-f\d]{40}$/i.test(creatureKitPin.commit)) {
  for (const card of document.querySelectorAll<HTMLAnchorElement>('a.card[data-repo-owner="creature-kit"]')) {
    const label = card.querySelector<HTMLElement>('.repository-label');
    if (!label) continue;
    label.append(document.createTextNode(` · Kit ${creatureKitPin.version} · ${creatureKitPin.commit.slice(0, 7)}`));
    label.title = `Pinned Creature Kit source revision ${creatureKitPin.commit}; delivered as a built copy in Atlas.`;
  }
}

function normalizeSearchText(text: string): string {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[\u2018\u2019]/gu, "'");
}

const sections = Array.from(document.querySelectorAll<HTMLElement>('main > section')).map(section => {
  const categoryCount = categoryLinks.find(anchor => anchor.getAttribute('href') === `#${section.id}`)
    ?.querySelector<HTMLElement>('.lab-category-count');
  const heading = section.querySelector('h2')?.textContent?.trim() ?? '';
  const cards = Array.from(section.querySelectorAll<HTMLAnchorElement>('a.card')).map(anchor => ({
    anchor,
    searchText: normalizeSearchText(`${heading} ${anchor.textContent ?? ''}`),
  }));
  const noMatches = document.createElement('p');
  noMatches.className = 'section-no-matches';
  noMatches.textContent = `No matching labs in ${heading}.`;
  noMatches.hidden = true;
  section.append(noMatches);
  return { id: section.id, heading, cards, noMatches, categoryCount };
});
// The visible controls are authoritative for filter values accepted from URLs.
// This avoids a second allowlist drifting when a category or source is added.
const categories = new Set(Array.from(categoryInput.options, option => option.value));
const repositories = new Set(Array.from(repositoryInput.options, option => option.value));
const total = sections.reduce((sum, section) => sum + section.cards.length, 0);
let lastObservedSearchState: string | null = null;
let pendingSearchUrlWriteAt: string | null = null;

function searchQueryState(href = window.location.href): string {
  const params = new URL(href).searchParams;
  return JSON.stringify([params.getAll('q'), params.getAll('category'), params.getAll('repo')]);
}

function filterLabs() {
  const focusedCard = document.activeElement instanceof HTMLAnchorElement && document.activeElement.matches('a.card')
    ? document.activeElement : null;
  const terms = normalizeSearchText(searchInput.value).trim().split(/\s+/u).filter(Boolean);
  let shown = 0;
  for (const section of sections) {
    const categoryIncluded = categoryInput.value === 'all' || categoryInput.value === section.id;
    let sectionShown = 0;
    for (const card of section.cards) {
      const repositoryIncluded = repositoryInput.value === 'all' || card.anchor.dataset.repoOwner === repositoryInput.value;
      const matches = categoryIncluded && repositoryIncluded && terms.every(term => card.searchText.includes(term));
      const hidden = !matches;
      if (card.anchor.hidden !== hidden) card.anchor.hidden = hidden;
      if (matches) sectionShown++;
    }
    const sectionMessage = categoryIncluded ? `No matching labs in ${section.heading}.` : 'Category excluded by filter.';
    if (section.noMatches.textContent !== sectionMessage) section.noMatches.textContent = sectionMessage;
    const sectionEmptyHidden = sectionShown > 0;
    if (section.noMatches.hidden !== sectionEmptyHidden) section.noMatches.hidden = sectionEmptyHidden;
    const categoryText = ` (${sectionShown} of ${section.cards.length})`;
    if (section.categoryCount && section.categoryCount.textContent !== categoryText) {
      section.categoryCount.textContent = categoryText;
    }
    shown += sectionShown;
  }
  const resultText = `${shown} of ${total} labs shown.`;
  if (resultCount.textContent !== resultText) resultCount.textContent = resultText;
  const emptyHidden = shown > 0;
  if (emptyResult.hidden !== emptyHidden) emptyResult.hidden = emptyHidden;
  const clearDisabled = searchInput.value.length === 0;
  if (clearButton.disabled !== clearDisabled) clearButton.disabled = clearDisabled;
  const showAllDisabled = clearDisabled && categoryInput.value === 'all' && repositoryInput.value === 'all';
  if (showAllButton.disabled !== showAllDisabled) showAllButton.disabled = showAllDisabled;
  for (const section of sections) {
    if (section.categoryCount?.hidden) section.categoryCount.hidden = false;
  }
  if (focusedCard?.hidden) searchInput.focus({ preventScroll: true });
}

function persistSearch(updateSearch = true, updateCategory = false, updateRepository = false) {
  try {
    const url = new URL(window.location.href);
    // A previous replacement may have failed; commit both visible filters if needed.
    const searchValues = url.searchParams.getAll('q');
    const categoryValues = url.searchParams.getAll('category');
    const repositoryValues = url.searchParams.getAll('repo');
    const hasSearch = searchInput.value.trim().length > 0;
    const hasCategory = categoryInput.value !== 'all';
    const hasRepository = repositoryInput.value !== 'all';
    updateSearch ||= searchValues.length !== (hasSearch ? 1 : 0) || (hasSearch && searchValues[0] !== searchInput.value);
    updateCategory ||= categoryValues.length !== (hasCategory ? 1 : 0) || (hasCategory && categoryValues[0] !== categoryInput.value);
    updateRepository ||= repositoryValues.length !== (hasRepository ? 1 : 0) || (hasRepository && repositoryValues[0] !== repositoryInput.value);
    // Keep unrelated query segments byte-for-byte, including their encoding.
    const query = url.search ? url.search.slice(1).split('&') : [];
    const otherParams = query.filter(param => {
      const keys = new URLSearchParams(`&${param}`);
      return !(updateSearch && keys.has('q')) && !(updateCategory && keys.has('category')) && !(updateRepository && keys.has('repo'));
    });
    if (updateSearch && searchInput.value.trim()) otherParams.push(new URLSearchParams({ q: searchInput.value }).toString());
    if (updateCategory && categoryInput.value !== 'all') otherParams.push(new URLSearchParams({ category: categoryInput.value }).toString());
    if (updateRepository && repositoryInput.value !== 'all') otherParams.push(new URLSearchParams({ repo: repositoryInput.value }).toString());
    url.search = otherParams.join('&');
    if (url.href !== window.location.href) {
      history.replaceState(history.state, '', url);
    }
    pendingSearchUrlWriteAt = null;
    searchUrlStatus.hidden = true;
    searchUrlStatus.textContent = '';
    lastObservedSearchState = searchQueryState(url.href);
  } catch {
    // Filtering remains usable when the browser cannot replace the URL.
    pendingSearchUrlWriteAt = window.location.href;
    lastObservedSearchState = searchQueryState(window.location.href);
    searchUrlStatus.textContent = 'Filters still apply, but the address could not be updated. Change a filter again to retry saving the link.';
    searchUrlStatus.hidden = false;
  }
}

function restoreSearch(force = false) {
  pendingSearchUrlWriteAt = null;
  const queryState = searchQueryState();
  if (!force && queryState === lastObservedSearchState) return;
  lastObservedSearchState = queryState;
  const params = new URL(window.location.href).searchParams;
  const values = params.getAll('q');
  const categoryValues = params.getAll('category');
  const repositoryValues = params.getAll('repo');
  // Search inputs strip line breaks; keep them as term separators instead.
  const normalized = values.length === 1 ? values[0].replace(/\r\n|[\r\n]/g, ' ') : '';
  // Ambiguous duplicate values are discarded instead of choosing one.
  searchInput.value = values.length === 1 && normalized.trim() ? normalized : '';
  const validCategory = categoryValues.length === 1 && categories.has(categoryValues[0]);
  categoryInput.value = validCategory ? categoryValues[0] : 'all';
  const validRepository = repositoryValues.length === 1 && repositories.has(repositoryValues[0]);
  repositoryInput.value = validRepository ? repositoryValues[0] : 'all';
  filterLabs();
  const normalizeSearch = values.length > 1 || (values.length === 1 && (!values[0].trim() || normalized !== values[0]));
  const normalizeCategory = categoryValues.length > 0 && (!validCategory || categoryInput.value === 'all');
  const normalizeRepository = repositoryValues.length > 0 && (!validRepository || repositoryInput.value === 'all');
  if (normalizeSearch || normalizeCategory || normalizeRepository) persistSearch(normalizeSearch, normalizeCategory, normalizeRepository);
}

searchInput.addEventListener('input', () => { filterLabs(); persistSearch(); });
searchInput.addEventListener('keydown', event => {
  if (event.key !== 'Enter' || event.isComposing || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented) return;
  for (const section of sections) {
    const card = section.cards.find(card => !card.anchor.hidden);
    if (card) { event.preventDefault(); card.anchor.focus(); return; }
  }
});
categoryInput.addEventListener('change', () => { filterLabs(); persistSearch(false, true); });
repositoryInput.addEventListener('change', () => { filterLabs(); persistSearch(false, false, true); });
clearButton.addEventListener('click', () => { searchInput.value = ''; filterLabs(); persistSearch(); searchInput.focus({ preventScroll: true }); });
showAllButton.addEventListener('click', () => {
  searchInput.value = '';
  categoryInput.value = 'all';
  repositoryInput.value = 'all';
  filterLabs();
  persistSearch(true, true, true);
  searchInput.focus({ preventScroll: true });
});
window.addEventListener('popstate', () => restoreSearch(true));
window.addEventListener('hashchange', () => restoreSearch(true));
window.addEventListener('pageshow', event => {
  if (event.persisted && pendingSearchUrlWriteAt === window.location.href) {
    filterLabs();
    persistSearch();
    return;
  }
  restoreSearch(true);
});
restoreSearch(true);
searchControls.hidden = false;
