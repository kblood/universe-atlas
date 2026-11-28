import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {browserArgs} from './browser-options.mjs';

const base=process.env.ATLAS_URL||'http://127.0.0.1:5186/';
const url=new URL('lab-center.html',base);
url.search='?keep=retained&opaque=Alpha%2fbeta%20x&duplicate=a&duplicate=b&empty=&plus=a+b';
const preservedQuery='keep=retained&opaque=Alpha%2fbeta%20x&duplicate=a&duplicate=b&empty=&plus=a+b';
const unrelatedQuerySegments=href=>new URL(href).search.slice(1).split('&')
  .filter(segment=>!['q','category','repo'].some(key=>new URLSearchParams(segment).has(key))).join('&');
const browser=await chromium.launch({headless:true,args:browserArgs});
try{
  const page=await browser.newPage(),pageErrors=[];
  page.on('pageerror',error=>pageErrors.push(error.message));
  await page.goto(url.href,{waitUntil:'networkidle'});
  const input=page.locator('#lab-search'),category=page.locator('#lab-category'),repository=page.locator('#lab-repository');
  await page.waitForFunction(()=>document.querySelector('#lab-search-controls')?.hidden===false);
  const total=await page.locator('main > section a.card').count();
  assert.ok(total>0,'the Lab Center contains discoverable lab cards');
  const ownership=await page.locator('main > section a.card').evaluateAll(cards=>cards.map(card=>({
    owner:card.dataset.repoOwner,
    label:card.querySelector('.repository-label')?.textContent?.trim(),
  })));
  const repositoryOptions=await repository.locator('option').evaluateAll(options=>options.map(option=>option.value));
  assert.ok(ownership.every(card=>card.owner&&repositoryOptions.includes(card.owner)),
    'every destination carries a source label represented by the source-project filter');
  const ownerCounts=Object.fromEntries(['atlas','creature-kit','civilization-lab','reference'].map(owner=>
    [owner,ownership.filter(card=>card.owner===owner).length]));
  assert.deepEqual(ownerCounts,{atlas:13,'creature-kit':3,'civilization-lab':1,reference:1},
    'every current card identifies its verified source or reference-only status');
  assert.ok(ownership.every(card=>card.label), 'every card exposes a visible source/ownership label');
  const kitCards=page.locator('main > section a.card[data-repo-owner="creature-kit"]');
  assert.equal(await kitCards.count(),3);
  assert.equal(await kitCards.locator('.repository-label').evaluateAll(labels=>labels.every(label=>
    /Kit 0\.11\.1 · e79709e/.test(label.textContent??''))),true,
  'each Creature Kit delivery shows its current pinned source version and commit prefix');
  const animalLabCard=kitCards.filter({has:page.getByRole('heading',{name:'Animal Lab',exact:true})});
  assert.equal(await animalLabCard.locator('.repository-label').getAttribute('title'),
    'Pinned Creature Kit source revision e79709e6b29e5dfd6b71c9b8789104ae6a27bd14; delivered as a built copy in Atlas.',
    'the source label retains the complete pinned commit for precise provenance');
  const shipLabCard=page.locator('main > section a.card').filter({has:page.getByRole('heading',{name:'Ship Lab',exact:true})});
  assert.match(await shipLabCard.locator('p').textContent()??'',/Older Atlas-delivered prototype: design a freighter blueprint.*rehearse a small-craft hangar approach/i,
    'the Atlas Ship Lab card describes its blueprint and hangar prototype');
  assert.match(await shipLabCard.locator('p').textContent()??'',/current standalone Ship Lab sibling has an in-world 3D part assembler.*not synchronized with this page/i,
    'the Ship Lab card distinguishes the current standalone builder from this Atlas copy');
  assert.match(await shipLabCard.locator('small').textContent()??'',/this copy has no orbital flight or moving freighter.*sibling checkout README/i,
    'the Atlas copy identifies its runtime limits and points to standalone run instructions');
  assert.match(await shipLabCard.locator('.repository-label').textContent()??'',/Atlas-delivered copy.*separate Ship Lab sibling Git repo/i,
    'the Ship Lab card distinguishes its Atlas delivery from the sibling Git checkout');
  assert.match(await shipLabCard.locator('p').textContent()??'',/not synchronized with this page/i,
    'the Ship Lab card does not imply edits automatically reach the Atlas delivery');
  const spaceshipLabCard=page.locator('main > section a.card').filter({has:page.getByRole('heading',{name:'SpaceshipLab',exact:true})});
  assert.match(await spaceshipLabCard.locator('.repository-label').textContent()??'',/Atlas-delivered copy.*separate Ship Lab sibling Git repo/i,
    'the SpaceshipLab card identifies the same two-checkout boundary');
  assert.match(await spaceshipLabCard.locator('p').textContent()??'',/not synchronized with the sibling checkout/i,
    'the SpaceshipLab card makes the lack of automatic synchronization clear');
  const visibleCards=page.locator('main > section a.card:not([hidden])');

  for(const [owner,count] of Object.entries(ownerCounts)){
    await repository.selectOption(owner);
    assert.equal(await visibleCards.count(),count,`the ${owner} source filter shows exactly its declared cards`);
    assert.equal(await visibleCards.evaluateAll((cards,expected)=>cards.every(card=>card.dataset.repoOwner===expected),owner),true,
      `the ${owner} source filter does not leak cards from another repository`);
  }

  await repository.selectOption('civilization-lab');
  assert.equal(await visibleCards.count(),1,'the source-project filter isolates the separate Civilization Lab repository');
  assert.equal(await visibleCards.getAttribute('data-repo-owner'),'civilization-lab');
  let canonical=new URL(page.url());
  assert.deepEqual(canonical.searchParams.getAll('repo'),['civilization-lab']);
  assert.equal(canonical.searchParams.get('keep'),'retained','source filtering preserves unrelated query parameters');
  assert.equal(unrelatedQuerySegments(page.url()),preservedQuery,
    'filter updates retain unrelated query segments byte-for-byte, including duplicate, empty and encoded values');
  await category.selectOption('research');
  assert.equal(await visibleCards.count(),1,'source and category filters apply together');
  assert.deepEqual(new URL(page.url()).searchParams.getAll('category'),['research']);
  await page.locator('#show-all-labs').click();
  assert.equal(await repository.inputValue(),'all');
  assert.equal(await category.inputValue(),'all');
  assert.equal(await visibleCards.count(),total,'Show all resets source, category and text filters');

  await input.fill('Creature Kit');
  assert.equal(await visibleCards.count(),3,'search can locate all delivered Creature Kit artifacts by their ownership label');
  assert.equal(await visibleCards.evaluateAll(cards=>cards.every(card=>card.dataset.repoOwner==='creature-kit')),true);

  await input.fill('Biosphére worlds');
  assert.equal(await visibleCards.count(),1,'accented search terms match the same unaccented lab name');
  await assert.doesNotReject(()=>visibleCards.getByRole('heading',{name:'Biosphere Lab'}).waitFor({state:'visible'}));
  assert.deepEqual(new URL(page.url()).searchParams.getAll('q'),['Biosphére worlds'],
    'the URL preserves the exact accented query while search uses its normalized form');

  await input.fill('Biosphere worlds');
  await category.selectOption('worlds');
  assert.equal(await visibleCards.count(),1,'all search terms and the selected category apply together');
  await assert.doesNotReject(()=>visibleCards.getByRole('heading',{name:'Biosphere Lab'}).waitFor({state:'visible'}));
  canonical=new URL(page.url());
  assert.deepEqual(canonical.searchParams.getAll('q'),['Biosphere worlds']);
  assert.deepEqual(canonical.searchParams.getAll('category'),['worlds']);
  assert.equal(canonical.searchParams.get('keep'),'retained','filter updates preserve unrelated query parameters');

  await input.press('Enter');
  assert.equal(await page.evaluate(()=>document.activeElement?.textContent?.includes('Biosphere Lab')),true,
    'Enter focuses the first visible result without opening it');
  assert.equal(page.url(),canonical.href,'focusing a result does not navigate away from the Lab Center');

  await page.evaluate(()=>{
    const changed=new URL(window.location.href);
    changed.searchParams.set('q','Tree Asset Lab');
    changed.searchParams.set('category','rendering');
    history.pushState(history.state,'',changed);
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  assert.equal(await input.inputValue(),'Tree Asset Lab','history navigation restores its next search');
  assert.equal(await category.inputValue(),'rendering','history navigation restores its next category');
  assert.equal(await visibleCards.count(),1);
  assert.equal(await page.evaluate(()=>document.activeElement?.id),'lab-search',
    'history filtering returns focus from a result card that became hidden');
  await page.evaluate(()=>{
    const restored=new URL(window.location.href);
    restored.searchParams.set('q','Biosphere worlds');
    restored.searchParams.set('category','worlds');
    history.replaceState(history.state,'',restored);
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  assert.equal(await input.inputValue(),'Biosphere worlds');
  assert.equal(await category.inputValue(),'worlds');
  assert.equal(await visibleCards.count(),1);
  canonical=new URL(page.url());

  await category.selectOption('rendering');
  assert.equal(await visibleCards.count(),0,'the category filter removes the text match from another category');
  assert.equal(await page.locator('#lab-search-empty').isVisible(),true,'zero global results expose the documented empty message');
  assert.equal(await page.locator('#lab-search-count').innerText(),`0 of ${total} labs shown.`);
  await input.focus();
  await input.press('Enter');
  assert.equal(await page.evaluate(()=>document.activeElement?.id),'lab-search',
    'Enter with no results keeps focus in the search field');

  await page.locator('#clear-lab-search').click();
  assert.equal(await input.inputValue(),'');
  assert.equal(await category.inputValue(),'rendering','Clear search leaves the selected category intact');
  assert.ok(await visibleCards.count()>0,'clearing the text restores cards within the active category');
  canonical=new URL(page.url());
  assert.deepEqual(canonical.searchParams.getAll('q'),[]);
  assert.deepEqual(canonical.searchParams.getAll('category'),['rendering']);
  assert.equal(canonical.searchParams.get('keep'),'retained');
  assert.equal(await page.evaluate(()=>document.activeElement?.id),'lab-search','Clear search returns keyboard focus to its input');

  await page.locator('#show-all-labs').click();
  assert.equal(await category.inputValue(),'all');
  assert.equal(await visibleCards.count(),total,'Show all restores every lab card');
  canonical=new URL(page.url());
  assert.deepEqual(canonical.searchParams.getAll('q'),[]);
  assert.deepEqual(canonical.searchParams.getAll('category'),[]);
  assert.equal(canonical.searchParams.get('keep'),'retained');
  assert.equal(await page.evaluate(()=>document.activeElement?.id),'lab-search');

  await page.evaluate(()=>{
    const replace=history.replaceState.bind(history);
    let failuresRemaining=2;
    history.replaceState=(...args)=>{
      if(failuresRemaining>0){failuresRemaining--;throw new Error('injected URL write failure');}
      return replace(...args);
    };
  });
  await input.fill('Tree Asset Lab');
  assert.deepEqual(new URL(page.url()).searchParams.getAll('q'),[],
    'a failed URL replacement leaves the prior address intact while filtering remains usable');
  assert.equal(await page.locator('#lab-search-url-status').isVisible(),true,
    'the Lab Center announces when the visible filters could not be written into the address');
  assert.match(await page.locator('#lab-search-url-status').innerText(),/filters still apply.*address could not be updated/i);
  await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
  assert.deepEqual(new URL(page.url()).searchParams.getAll('q'),[],
    'a failed pageshow retry leaves the prior address intact');
  assert.equal(await page.locator('#lab-search-url-status').isVisible(),true,
    'a failed BFCache retry keeps the address warning visible');
  assert.equal(await input.inputValue(),'Tree Asset Lab',
    'a BFCache restoration preserves the visible search when the URL write previously failed');
  assert.equal(await visibleCards.count(),1,
    'the BFCache restoration keeps the current filtering applied after a failed URL write');
  await category.selectOption('rendering');
  canonical=new URL(page.url());
  assert.deepEqual(canonical.searchParams.getAll('q'),['Tree Asset Lab'],
    'the next successful URL update retries the current search value');
  assert.equal(await page.locator('#lab-search-url-status').isVisible(),false,
    'a successful retry clears the address warning');
  assert.deepEqual(canonical.searchParams.getAll('category'),['rendering'],
    'the retry also persists the current category');

  await page.evaluate(()=>{
    const restored=new URL(window.location.href);
    restored.searchParams.set('q','Biosphere worlds');
    restored.searchParams.set('category','worlds');
    restored.searchParams.set('repo','atlas');
    history.pushState(history.state,'',restored);
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  assert.equal(await input.inputValue(),'Biosphere worlds','history restoration reloads the search draft');
  assert.equal(await category.inputValue(),'worlds','history restoration reloads the category');
  assert.equal(await repository.inputValue(),'atlas','history restoration reloads the source filter');
  assert.equal(await visibleCards.count(),1,'restored filters are applied to the card list');

  await page.evaluate(()=>{
    const invalid=new URL(window.location.href);
    invalid.searchParams.delete('q');
    invalid.searchParams.append('q','Biosphere');
    invalid.searchParams.append('q','Tree');
    invalid.searchParams.set('category','unknown');
    invalid.searchParams.append('repo','atlas');
    invalid.searchParams.append('repo','reference');
    history.pushState(history.state,'',invalid);
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  assert.equal(await input.inputValue(),'','ambiguous duplicate search values are discarded');
  assert.equal(await category.inputValue(),'all','unsupported categories restore the all-labs filter');
  assert.equal(await repository.inputValue(),'all','ambiguous duplicate source values restore all source projects');
  canonical=new URL(page.url());
  assert.deepEqual(canonical.searchParams.getAll('q'),[],'duplicate search parameters are canonicalized away');
  assert.deepEqual(canonical.searchParams.getAll('category'),[],'invalid category parameters are canonicalized away');
  assert.deepEqual(canonical.searchParams.getAll('repo'),[],'ambiguous source parameters are canonicalized away');
  assert.equal(canonical.searchParams.get('keep'),'retained','restoration preserves unrelated query parameters');

  await page.evaluate(()=>{
    const restored=new URL(window.location.href);
    restored.searchParams.set('q','Biosphere worlds');
    restored.searchParams.set('category','worlds');
    restored.searchParams.set('repo','atlas');
    history.replaceState(history.state,'',restored);
    window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
  });
  assert.equal(await input.inputValue(),'Biosphere worlds','a restored page reloads the URL search draft');
  assert.equal(await category.inputValue(),'worlds','a restored page reloads the URL category');
  assert.equal(await repository.inputValue(),'atlas','pageshow restoration reloads the source filter');
  assert.equal(await visibleCards.count(),1,'pageshow reapplies the restored category and text filters');

  await page.evaluate(()=>{
    const restored=new URL(window.location.href);
    restored.searchParams.set('q','Civilization');
    restored.searchParams.set('category','research');
    restored.searchParams.delete('repo');
    history.replaceState(history.state,'',restored);
    window.location.hash='research';
  });
  await page.waitForFunction(()=>document.querySelector('#lab-search')?.value==='Civilization'
    &&document.querySelector('#lab-category')?.value==='research');
  assert.equal(await visibleCards.count(),2,'hashchange restores the current search and research category');
  canonical=new URL(page.url());
  assert.deepEqual(canonical.searchParams.getAll('q'),['Civilization']);
  assert.deepEqual(canonical.searchParams.getAll('category'),['research']);
  assert.equal(canonical.searchParams.get('keep'),'retained','lifecycle restoration keeps unrelated query state');

  await repository.selectOption('atlas');
  assert.equal(new URL(page.url()).hash,'#research','changing a filter preserves the category deep-link fragment');
  assert.equal(await visibleCards.count(),1,'the source filter still applies after a hash-restored search');
  await repository.selectOption('all');
  assert.equal(new URL(page.url()).hash,'#research','later filter updates continue to preserve the fragment');
  assert.equal(await visibleCards.count(),2,'clearing the source filter restores both research matches');
  canonical=new URL(page.url());

  await page.setViewportSize({width:320,height:800});
  await page.evaluate(()=>window.scrollTo(0,0));
  const mobileLayout=await page.evaluate(()=>({
    viewport:document.documentElement.clientWidth,
    documentWidth:document.documentElement.scrollWidth,
    visibleCards:[...document.querySelectorAll('main > section a.card:not([hidden])')].map(card=>{
      const rect=card.getBoundingClientRect();
      return {owner:card.dataset.repoOwner,left:rect.left,right:rect.right,width:rect.width};
    }),
  }));
  assert.equal(mobileLayout.visibleCards.length,2,'both filtered research destinations remain visible on mobile');
  assert.ok(mobileLayout.documentWidth<=mobileLayout.viewport,'Lab Center does not introduce horizontal page overflow at 320 px');
  assert.ok(mobileLayout.visibleCards.every(card=>card.left>=0&&card.right<=mobileLayout.viewport),
    'each destination card stays inside the narrow viewport');
  const mobileTargets=[];
  for(const width of [320,390,680]){
    await page.setViewportSize({width,height:800});
    mobileTargets.push(await page.evaluate(()=>({
      viewport:innerWidth,documentWidth:document.documentElement.scrollWidth,
      targets:[...document.querySelectorAll('.topbar a, #lab-search, #clear-lab-search, #lab-category, #show-all-labs, #lab-repository')]
        .map(element=>({name:element.id||element.textContent.trim(),height:element.getBoundingClientRect().height})),
    })));
  }
  assert.ok(mobileTargets.every(layout=>layout.documentWidth<=layout.viewport),
    'mobile search navigation and filters do not introduce horizontal overflow');
  assert.ok(mobileTargets.every(layout=>layout.targets.every(target=>target.height>=44)),
    'brand/navigation links and every search/filter control meet the 44 px mobile touch target');
  await page.setViewportSize({width:320,height:800});
  await input.press('Enter');
  assert.equal(await page.evaluate(()=>document.activeElement?.classList.contains('card')),true,
    'keyboard search still focuses the first visible destination at mobile width');
  assert.equal(page.url(),canonical.href,'mobile keyboard focus does not navigate away from the filtered Lab Center');
  assert.deepEqual(pageErrors,[]);
  console.log(JSON.stringify({ok:true,total,andCategoryFilter:true,repoFilter:true,emptyState:true,focusBehavior:true,hiddenCardFocusRecovery:true,clearPreservesCategory:true,
    accentInsensitiveSearch:true,showAllResetsFilters:true,urlRetry:true,historyRestoration:true,invalidQueryCanonicalized:true,pageshowRestoration:true,
    hashchangeRestoration:true,unrelatedQueryPreserved:true,narrowViewportNoOverflow:true,mobileKeyboardFocus:true,mobileTouchTargets:true}));
}finally{
  await browser.close();
}
