
export async function pvePick(page,actor,move,target){
 await page.locator('.figure[data-id="'+actor+'"] .pet-hit').click()
 await page.locator('#pet-picker button[data-skill="'+move+'"]').click()
 const dest=target??(await page.locator('.figure[data-valid=true]').first().getAttribute('data-id'))
 await page.locator('.figure[data-id="'+dest+'"] .pet-hit').click()
}
export async function pveFillOpen(page){
 const ids=await page.locator('.figure:not(.foe)[data-down="false"][data-assigned="false"]').evaluateAll(xs=>xs.map(x=>x.dataset.id))
 for(const id of ids)await pvePick(page,id,'hit')
}
export async function expectUnaffordable(page,actor,move){
 await page.locator('.figure[data-id="'+actor+'"] .pet-hit').click()
 const disabled=await page.locator('#pet-picker button[data-skill="'+move+'"]').isDisabled()
 await page.keyboard.press('Escape')
 return disabled
}
