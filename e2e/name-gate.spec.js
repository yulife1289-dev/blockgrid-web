import { test, expect } from '@playwright/test';
import { createGame, shapesForRule } from '../src/gameLogic.js';

test('the original name gate enables automatic submission without a reload',async({page})=>{
  const game=createGame('classic');
  game.tray=['dot','square3'].map(id=>({id,color:'sky',shape:shapesForRule().find(s=>s.id===id)}));
  game.board=game.board.map((_,i)=>(i+(i>>3))%2?1:-1);
  await page.addInitScript(game=>{
    localStorage.setItem('blockgrid-settings',JSON.stringify({language:'en',game}));
  },game);
  const posts=[];
  await page.route('https://blockgrid-test.invalid/**',route=>{
    if(route.request().method()==='POST')posts.push(route.request().postDataJSON());
    return route.fulfill({status:200,contentType:'application/json',body:'[{"id":1,"player_name":"QA","score":10}]'});
  });
  await page.goto('./');
  await page.getByRole('textbox').fill('QA');
  await page.getByRole('textbox').press('Enter');
  await page.getByRole('button',{name:/classic.*continue/i}).click();
  await page.locator('.tray-piece').first().click();
  await page.locator('[data-row="0"][data-col="0"]').click();
  await expect.poll(()=>posts.length).toBe(1);
  expect(posts[0]).toMatchObject({player_name:'QA',score:10,game_id:game.gameId});
});
