import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
const base='http://127.0.0.1:8787',out='../design/iterations/2026-12-10/decisions',seed=JSON.parse(await readFile(out+'/seed.json','utf8'));await mkdir(out,{recursive:true});
const b=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true}),ctx=await b.newContext({viewport:{width:1440,height:1000}}),page=await ctx.newPage(),errors=[];
page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
async function api(data){const r=await ctx.request.post(base+'/api/projects',{data});const p=await r.json();assert(r.ok(),p.error);return p;}
async function get(path){const r=await ctx.request.get(base+path);assert(r.ok());return r.json();}
async function open(name=seed.name){await page.goto(base);await page.locator('.project-tile').filter({has:page.getByText(name,{exact:true})}).first().click();await page.getByRole('button',{name:'项目概览',exact:true}).click();await panel.locator('.analysis-item').first().waitFor();}
const panel=page.getByRole('region',{name:'AI阶段分析'}),item=panel.locator('.analysis-item[data-group="findings"][data-index="0"]'),form=page.getByRole('form',{name:'处理阶段发现'});
async function edit(){await item.getByRole('button',{name:/核对并处理|调整处理结果/}).click();await form.getByLabel('团队表述').waitFor();}
async function saved(){await form.waitFor({state:'detached'});await item.getByRole('button',{name:'调整处理结果'}).waitFor();}
try{
await open();await edit();await form.getByLabel('团队表述').fill('甲自述最后一步需要帮助，不能代表其他人。');await form.getByLabel('处理说明').fill('已对照原话，保留样本限制。');
assert(await page.getByLabel('当前实践问题').isDisabled());await form.getByText('草稿已备份到此浏览器，尚未保存到项目。恢复不会自动调用 AI。',{exact:true}).waitFor();
await open();await edit();await form.getByRole('button',{name:'恢复这份草稿'}).click();assert.equal(await form.getByLabel('团队表述').inputValue(),'甲自述最后一步需要帮助，不能代表其他人。');
await page.route('**/api/projects',r=>r.request().postDataJSON()?.action==='analysis_decision'?r.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'虚构保存失败'})}):r.continue());
await form.getByRole('button',{name:'保存处理结果'}).click();await form.getByRole('alert').filter({hasText:'虚构保存失败'}).waitFor();assert.equal(await form.getByLabel('处理说明').inputValue(),'已对照原话，保留样本限制。');await page.unroute('**/api/projects');
await form.getByRole('button',{name:'保存处理结果'}).click();await saved();await item.getByText('团队确认采用',{exact:true}).waitFor();let p=await get('/api/project?id='+seed.id);assert.equal(p.report.text,'作者已有正文。');
await item.getByRole('button',{name:'带入报告草稿'}).click();const report=page.locator('.quick-claim');await report.getByRole('button',{name:'放弃本次修改'}).waitFor();const draft=await report.locator('textarea').inputValue();for(const s of ['作者已有正文。','团队确认采用','甲自述最后一步需要帮助','已对照原话','甲在最后一步需要帮助。'])assert(draft.includes(s));assert.equal((await get('/api/project?id='+seed.id)).report.text,'作者已有正文。');await report.getByRole('button',{name:'放弃本次修改'}).click();
await edit();await form.getByLabel('处理结果').selectOption('rejected');await form.getByLabel('处理说明').fill('需要补充更多情境，暂不采用。');await form.getByRole('button',{name:'保存处理结果'}).click();await saved();assert(await item.getByRole('button',{name:'带入报告草稿'}).isDisabled());
await panel.getByLabel('分析处理状态').selectOption('confirmed');assert.equal(await panel.locator('.analysis-item').count(),0);await panel.getByLabel('分析处理状态').selectOption('rejected');assert.equal(await panel.locator('.analysis-item').count(),1);await panel.getByLabel('分析处理状态').selectOption('all');
await edit();await form.getByLabel('处理结果').selectOption('pending');await form.getByLabel('处理说明').fill('退回待核对，保留此前判断。');await form.getByRole('button',{name:'保存处理结果'}).click();await saved();await item.getByText('待核对',{exact:true}).waitFor();
const dl=page.waitForEvent('download');await panel.getByRole('button',{name:'下载分析候选'}).click();const download=await readFile(await(await dl).path(),'utf8');for(const s of ['暂不采用','退回待核对','甲报告需要帮助'])assert(download.includes(s));
const pack=await get('/api/package?id='+seed.id);assert.equal(pack.schema_version,4);assert.equal(pack.payload.analyses[0].decisions.length,3);const restored=await api({action:'import',package:pack});await open(restored.name);assert(await item.getByRole('button',{name:'调整处理结果'}).isDisabled());assert(await item.getByRole('button',{name:'带入报告草稿'}).isDisabled());
await open();await edit();await form.getByLabel('处理说明').fill('另一个窗口修改期间仍保留草稿。');p=await get('/api/project?id='+seed.id);await api({action:'save',id:p.id,version:p.version,changes:{description:'另一个窗口修改'}});await form.getByRole('button',{name:'保存处理结果'}).click();await form.getByRole('alert').waitFor();assert.equal(await form.getByLabel('处理说明').inputValue(),'另一个窗口修改期间仍保留草稿。');assert.equal((await get('/api/analyses?id='+seed.id+'&question_id=q1')).history[0].decisions.length,3);
await page.getByRole('dialog').getByRole('button',{name:'重叠部分使用最新'}).click();await page.getByRole('dialog').waitFor({state:'detached'});assert.equal(await form.getByLabel('处理说明').inputValue(),'另一个窗口修改期间仍保留草稿。');assert(await form.getByRole('button',{name:'保存处理结果'}).isDisabled());
await form.getByRole('button',{name:'放弃处理草稿'}).click();await open();p=await get('/api/project?id='+seed.id);await api({action:'save',id:p.id,version:p.version,changes:{materials:p.materials.map(m=>({...m,text:'改过的来源原文。'}))}});await open();assert(await item.getByRole('button',{name:'调整处理结果'}).isDisabled());
await item.locator('summary').click();await item.getByText('说明：退回待核对，保留此前判断。',{exact:true}).waitFor();
for(const width of [390,768,1440]){await page.setViewportSize({width,height:1000});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await panel.screenshot({path:out+'/decisions-'+width+'.png'});}
assert.deepEqual(errors,[]);const result={status:'passed',checks:['编辑和确认','刷新后草稿恢复','保存失败重试','团队表述带入报告不自动保存','拒绝后禁用采纳','状态筛选和退回','下载含原候选及处理历史','4版交接只读保留','跨窗口冲突保留输入','来源变化禁用处理','三种屏宽'],errors};await writeFile(out+'/results.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}catch(e){await page.screenshot({path:out+'/failure.png',fullPage:true});console.error(e);process.exitCode=1;}finally{await b.close();}
