/* 無料の静的アプリ。通信ライブラリ・外部API・トラッカーは使用しません。 */
(() => {
'use strict';
const DATA=window.PHRASES||[], C=window.AussieCore, KEY='aussie-english-v1';
const $=id=>document.getElementById(id), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ids=new Set(DATA.map(p=>String(p.id)));
let storageIssue='', state;
try {state=C.cleanState(JSON.parse(localStorage.getItem(KEY)||'{}'),DATA);} catch(e) {state=C.cleanState({},DATA);storageIssue='保存済みデータを読み込めません。この画面では一時的に学習できます。サイトデータの保存設定を確認してください。';}
let tab='home', selected=DATA[0]?.id, category='すべて', onlyStar=false, onlyNew=false, showEn=true, showJa=true;
const stages={learn:'situations',quiz:'situations',role:'situations'};
let quizCategory='すべて';
let quizId=null, quizRevealed=false, quizGraded=false, quizText='', quizFeedback='', quizSource='';
let roleMode='textbook', roleCategory='すべて', roleId=1, myRole='B', roleTurn=0, roleLog=[], roleStarted=false, roleCounted=false;
let branchId='cafe', branchNode='order', branchLog=[], branchHeard=false, branchCounted=false;
let speechPhase='idle',speechMessage='',speechText='',lastPractice=null,swipeStart=null;
let conversationState={phase:'idle',running:false,message:''},conversationLast=null;
const speech=window.AussieSpeech.create({onState:updateSpeechState});
let activityStarted=false, toastTimer, countdownTimer;
const GOOD_THRESHOLD=100;
function icon(name){const paths={menu:'M3 5h18M3 12h18M3 19h18',close:'M5 5l14 14M19 5 5 19',back:'M20 12H4m7-7-7 7 7 7',chevron:'m9 6 6 6-6 6',home:'M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z',learn:'M4 4h6a3 3 0 0 1 3 3v14a4 4 0 0 0-4-2H3V4Zm9 3a3 3 0 0 1 3-3h5v15h-5a4 4 0 0 0-3 2',speak:'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0Zm-4 6v1a7 7 0 0 0 14 0v-1M12 19v3m-4 0h8',quiz:'m6 12 4 4 8-9M21 12a9 9 0 1 1-9-9',role:'M21 11a8 8 0 0 1-8 8H7l-5 3 1-6a8 8 0 1 1 18-5ZM7 10h10m-10 4h6',progress:'M4 21V11m8 10V3m8 18V7',play:'m9 5 11 7-11 7Z',arrow:'M4 12h16m-6-6 6 6-6 6',star:'m12 3 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z'};return `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]||paths.arrow}"/></svg>`;}
const feedback=window.AussieFeedback.create({
 show:({correct,symbol,label,kind='result'})=>{const box=$('result-feedback');if(!box)return;box.hidden=false;box.setAttribute('data-correct',String(correct));box.setAttribute('data-kind',kind);$('result-symbol').textContent=symbol;$('result-label').textContent=label;},
 hide:()=>{if($('result-feedback'))$('result-feedback').hidden=true;}
});
const conversation=window.AussieConversation.create({
 getTurn:conversationTurn,
 play:(text,done,fail)=>speak(text,.9,done,fail),
 listen:(expected,onResult,onError)=>speech.start({lang:'en-AU',expected,onResult,onError}),
 judge:(turn,text)=>{
  let expected=turn.expected,choice;
  if(roleMode==='branch'){
   const candidates=branch().nodes[branchNode].options.map((o,index)=>({index,expected:o.en,score:C.spokenCheck(o.en,text,'en').score})).sort((a,b)=>b.score-a.score);
   expected=candidates[0].expected;choice=candidates[0].index;
  }
  const correct=C.spokenCheck(expected,text,'en').score>=GOOD_THRESHOLD;
  conversationLast={expected,text};return {correct,choice};
 },
 feedback:(correct,done)=>showResult(correct,done),
 advance:advanceConversation,
 complete:()=>{
  if(roleMode==='textbook'&&!roleCounted){roleCounted=true;activity(roleId);}
  if(roleMode==='branch'&&!branchCounted){branchCounted=true;activity();}
  render();feedback.celebrate();
 },
 onState:state=>{conversationState=state;if(tab==='role'&&stages.role!=='situations')render();},
 halt:()=>{feedback.cancel();speech.cancel();window.speechSynthesis?.cancel();}
});
function conversationTurn(){
 if(roleMode==='textbook'){
  const d=rolePhrase().dialogue[roleTurn];if(!d)return null;
  return d.role===myRole?{kind:'user',expected:d.text}:{kind:'partner',text:d.text};
 }
 const node=branch().nodes[branchNode];
 if(!branchHeard)return {kind:'partner',text:node.partner};
 if(!node.options.length)return null;
 return {kind:'user',expected:node.options.map(o=>o.en).join(' / ')};
}
function advanceConversation(turn,result){
 conversationLast=null;
 if(roleMode==='textbook'){
  const d=rolePhrase().dialogue[roleTurn];if(!d)return;
  roleLog.push({role:d.role,text:result?.text||d.text});roleTurn++;
 }else if(turn.kind==='partner'){branchHeard=true;}
 else{
  const node=branch().nodes[branchNode],option=node.options[result.choice];
  branchLog.push({text:node.partner,mine:false,ja:dialogueJa(node.partner)},{text:result.text,mine:true,ja:dialogueJa(option.en)});branchNode=option.next;branchHeard=false;
 }
}
function conversationControls(){
 const s=conversationState;
 if(s.phase==='complete')return `<div class="conversation-complete"><span aria-hidden="true">✦</span><h2>Good on ya!</h2><p>会話クリア！</p><div class="conversation-finish-actions">${button('conversation-restart','もう一度')}${button('conversation-next','次へ '+icon('arrow'),'primary')}</div></div>`;
 return `<div class="role-controls auto-conversation"><p class="conversation-phase" data-phase="${esc(s.phase)}" role="status">${esc(s.message||'スタートで、会話が自動で進みます。')}</p><div class="actions">${s.running?button('conversation-pause','Ⅱ 一時停止'):button('conversation-start',icon('play')+(s.phase==='paused'?' 再開':' スタート'),'primary',speech.supported()?'':'disabled')}</div><p id="speech-state" class="speech-state" role="status"></p><p id="speech-transcript" class="speech-transcript" aria-live="polite"></p>${!speech.supported()?'<p class="tip">音声認識対応のChrome・Edge・Safariで開いてください。</p>':''}</div>`;
}
function nextConversation(){
 if(conversationState.phase!=='complete')return;
 const list=scenePool(roleCategory),at=list.findIndex(p=>p.id===roleId);
 cleanupMedia();roleId=list[(at+1+list.length)%list.length].id;roleMode='textbook';resetRole();render();
 $('main').focus({preventScroll:true});window.scrollTo({top:0,behavior:'instant'});
}

function startConversation(){
 feedback.prime();conversation.start();
}

const practiceWins={learn:0,quiz:0,role:0};
function showResult(correct,onDone){
 let label='';
 const mode=tab==='daily'?'learn':tab;
 if(correct&&mode in practiceWins){
  const n=++practiceWins[mode];
  const stages={1:'はじめの一歩！',3:'いいペース！',5:'その調子！',10:'すばらしい集中力！'};
  label=stages[n]||(n%10===0?'積み重ねが力に！':'');
  if(label)label=`${n}回クリア · ${label}`;
 }
 feedback.present(correct,onDone,label?{label,kind:'milestone'}:{});
}

const navItems=[['home','⌂','ホーム'],['learn','▤','場面別フレーズ'],['quiz','✓','暗記チェック'],['role','☏','会話練習']];
function today(){const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
function toast(message){$('toast').textContent=message;$('toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('visible'),4500);}
function save(){try {localStorage.setItem(KEY,JSON.stringify(state));storageIssue='';}catch {storageIssue='このブラウザでは記録を保存できません。この画面では一時的に学習できます。サイトデータの保存設定を確認してください。';toast(storageIssue);}}
function activity(id){if(id)state.attempts[id]=(state.attempts[id]||0)+1;state.days[today()]=(state.days[today()]||0)+1;if(!activityStarted){state.sessions++;activityStarted=true;}save();}
function stats(){const q=Object.values(state.quiz), total=q.reduce((n,x)=>n+x.total,0), correct=q.reduce((n,x)=>n+x.correct,0);return {done:DATA.filter(p=>state.done[p.id]).length,star:DATA.filter(p=>state.star[p.id]).length,total,correct,rate:total?Math.round(correct/total*100):null,activities:Object.values(state.days).reduce((a,b)=>a+b,0)};}
function current(){return DATA.find(p=>p.id===selected)||DATA[0];}
function options(values,value){return values.map(v=>`<option value="${esc(v)}" ${v===value?'selected':''}>${esc(v)}</option>`).join('');}
function categories(){return ['すべて',...new Set(DATA.map(p=>p.category))];}
function filtered(){return DATA.filter(p=>(category==='すべて'||p.category===category)&&(!onlyStar||state.star[p.id])&&(!onlyNew||p.source==='日常の実用表現追加教材'));}
function pageHead(kicker,title,menu=''){
 return `<div class="page-head${menu?' lesson-head':''}">${menu}<div><div class="eyebrow">${kicker}</div><h1>${title}</h1></div></div>`;
}
function button(action,label,cls='',attrs=''){return `<button type="button" data-action="${action}" class="${cls}" ${attrs}>${label}</button>`;}
function status(message){if($('status'))$('status').textContent=message;else toast(message);}
function learningPercent(done,total){return total?Math.min(done>=total?100:99,Math.round(done/total*100)):0;}
function learningMeter(done,total,label){
 const value=Math.max(0,Math.min(done,total));
 const percent=learningPercent(value,total);
 return `<span class="learned-meter"><progress class="learning-meter" value="${value}" max="${total||1}" aria-label="${esc(label)}" aria-valuetext="${value} / ${total} フレーズ学習済み（${percent}%）">${percent}%</progress><span class="meter-percent" aria-hidden="true">${percent}%</span></span>`;
}
function listProgress(list){
 const n=list.filter(p=>state.done[p.id]).length;
 return `<div class="lesson-progress"><div class="row spread"><span>学習済み</span><span>${n} / ${list.length}</span></div>${learningMeter(n,list.length,'このリストの学習済み')}</div>`;
}
function countdownContent(countdown){
 return `<div class="countdown-heading"><h2 id="countdown-title">${countdown.started?'オーストラリア研修':'研修スタートまで'}</h2><time datetime="${countdown.date}">2027年3月7日（日）</time><span class="countdown-zone">日本時間</span></div>${countdown.started?'<div class="countdown-launch"><strong>研修スタート！</strong></div>':`<div class="countdown-number"><span>あと</span><strong>${countdown.days}</strong><span>日</span></div>`}`;
}
function countdownView(){return `<section id="trip-countdown" class="trip-countdown" aria-labelledby="countdown-title" aria-live="polite" aria-atomic="true">${countdownContent(C.trainingCountdown())}</section>`;}
function refreshCountdown(){if(tab==='home'&&$('trip-countdown'))$('trip-countdown').innerHTML=countdownContent(C.trainingCountdown());}
function scheduleCountdown(){
 clearTimeout(countdownTimer);
 if(tab!=='home'||document.hidden||C.trainingCountdown().started)return;
 const nextMidnight=86400000-(Date.now()+9*60*60*1000)%86400000;
 countdownTimer=setTimeout(()=>{refreshCountdown();scheduleCountdown();},nextMidnight+100);
}
function statsHtml(){const s=stats();return `<div class="stats"><div class="stat"><span class="stat-label">学習済み</span><strong>${s.done}<small> / ${DATA.length}</small></strong>${learningMeter(s.done,DATA.length,'全フレーズの学習済み')}</div><div class="stat"><span class="stat-label">チェック正答率</span><strong>${s.rate===null?'—':s.rate}<small>${s.rate===null?' 未挑戦':' %'}</small></strong></div><div class="stat"><span class="stat-label">苦手フレーズ</span><strong>${s.star}<small> フレーズ</small></strong></div><div class="stat"><span class="stat-label">学習回数</span><strong>${s.activities}<small> 回</small></strong></div></div>`;}
function go(t){
 if(t==='progress')t='home';if(t==='speak')t='learn';
 if(t!=='daily'&&!navItems.some(x=>x[0]===t))t='home';
 const previous=tab,fromLibrary=!!history.state?.libraryCard;
 if(location.hash!==`#${t}`||fromLibrary)history.replaceState(null,'',`#${t}`);
 cleanupMedia();tab=t;
 if(t in stages&&(previous!==t||fromLibrary))stages[t]='situations';
 if(t==='learn'&&previous!=='learn'){onlyStar=false;onlyNew=false;}
 if(t==='role')resetRole();render();
 $('main').focus({preventScroll:true});window.scrollTo({top:0,behavior:'instant'});
}
function scenePool(value){return DATA.filter(p=>value==='すべて'||p.category===value);}
function lessonTitle(){
 if(onlyNew)return '新着40フレーズ';
 return category==='すべて'?'すべてのフレーズ':category;
}
function drawerButton(count){
 const home=tab==='home';
 const label=home?'All Phrases 全フレーズ一覧を開く':'フレーズ一覧を開く';
 const content=icon('menu')+(home?'<span lang="en">All Phrases</span>':'');
 return button('drawer-open',content,'drawer-toggle',
  `id="drawer-toggle" aria-label="${label}（${count} フレーズ）" title="${label}" aria-haspopup="dialog" aria-controls="phrase-drawer" aria-expanded="false" ${count?'':'disabled'}`);
}
function drawerScope(){
 if(tab==='home')return {title:'すべてのフレーズ',list:DATA};
 if(tab==='learn'){
  let title=lessonTitle();
  if(onlyStar)title=category==='すべて'&&!onlyNew?'苦手フレーズ':title+' · 苦手';
  return {title,list:filtered(),active:selected};
 }
 const scene=tab==='quiz'?quizCategory:roleCategory;
 return {title:scene==='すべて'?'すべてのフレーズ':scene,list:scenePool(scene),active:tab==='quiz'?quizId:roleId};
}
function drawerRow(p,active){
 const ja=tab==='learn'&&!showJa?'日本語訳を非表示':p.ja;
 const en=tab==='learn'&&!showEn?'英文を非表示':p.en;
 const marked=state.star[p.id]?'<span class="drawer-star" aria-label="苦手">★</span>':'';
 const end=state.done[p.id]?'<span class="drawer-done" aria-label="学習済み">✓</span>':icon('chevron');
 const text=`<span class="drawer-number">${String(p.id).padStart(3,'0')}</span>
  <span class="drawer-copy"><strong lang="ja">${esc(ja)}</strong><span lang="en">${esc(en)}</span></span>
  <span class="drawer-marks">${marked}${end}</span>`;
 return button('drawer-select',text,'drawer-item',`data-id="${p.id}" ${active===p.id?'id="drawer-current" aria-current="true"':''}`);
}
function openDrawer(restore=null){
 // 音声や正解後のタイマーで、一覧の後ろの教材が変わらないようにする。
 if(conversation.isRunning())conversation.pause();
 else{feedback.cancel();speech.cancel();window.speechSynthesis?.cancel();}
 const drawer=$('phrase-drawer');
 if(!drawer||drawer.open||!$('drawer-toggle'))return;
 const {title,list,active}=drawerScope();
 if(!list.length)return;
 if(!restore)history.pushState({phraseDrawer:tab},'');
 drawer.innerHTML=`<div class="drawer-heading">
   <div><div class="drawer-caption">${tab==='home'?'AUSSIE TALK':navItems.find(item=>item[0]===tab)[2]}<span>${list.length} フレーズ</span></div>
   <h2 id="drawer-title">${esc(title)}</h2></div>
   ${button('drawer-close',icon('close'),'drawer-close','aria-label="一覧を閉じる" autofocus')}
  </div>
  <div id="drawer-scroll" tabindex="0" role="region" aria-label="フレーズ一覧">
   ${list.map(p=>drawerRow(p,active??restore?.item)).join('')}
  </div>`;
 $('drawer-toggle').setAttribute('aria-expanded','true');
 drawer.showModal();
 const scroll=$('drawer-scroll'),row=$('drawer-current');
 if(restore?.offset!=null)scroll.scrollTop=restore.offset;
 if(row){
  // 画面の向きが変わり、前の位置では選択行が見えない場合もある。
  const outside=row.offsetTop+row.offsetHeight<=scroll.scrollTop||row.offsetTop>=scroll.scrollTop+scroll.clientHeight;
  if(restore?.offset==null||outside)scroll.scrollTop=row.offsetTop-(scroll.clientHeight-row.offsetHeight)/2;
  if(restore?.item)row.focus({preventScroll:true});
 }
}
function hideDrawer(){
 const drawer=$('phrase-drawer');
 if(!drawer?.open)return;
 drawer.close();
 drawer.innerHTML='';
 $('drawer-toggle').setAttribute('aria-expanded','false');
 $('drawer-toggle').focus({preventScroll:true});
}
function dismissDrawer(){
 if(!$('phrase-drawer')?.open)return;
 hideDrawer();
 if(history.state?.phraseDrawer)history.back();
}
function showLibraryCard(id){
 cleanupMedia();
 tab='learn';stages.learn='phrases';category='すべて';onlyNew=false;onlyStar=false;
 selected=id;showJa=true;showEn=true;
 render();$('main').focus({preventScroll:true});window.scrollTo({top:0,behavior:'instant'});
}
function selectDrawerPhrase(id){
 if(!$('phrase-drawer')?.open||!drawerScope().list.some(p=>p.id===id))return;
 if(tab==='home'){
  // 選んだ行を学習画面から戻ったときも同じ位置に復元する。
  history.replaceState({phraseDrawer:'home',item:id,offset:$('drawer-scroll').scrollTop,
   top:window.scrollY,starTop:$('starred-list')?.scrollTop,records:$('home-records').open},'');
  hideDrawer();
  history.pushState({libraryCard:id},'','#learn');
  showLibraryCard(id);
  return;
 }
 dismissDrawer();
 cleanupMedia();
 if(tab==='learn')selected=id;
 if(tab==='quiz')selectQuiz(id);
 if(tab==='role'){roleId=id;roleMode='textbook';resetRole();}
 render();$('main').focus({preventScroll:true});window.scrollTo({top:0,behavior:'instant'});
}
function restoreDrawerNavigation(entry){
 if(entry?.libraryCard){showLibraryCard(entry.libraryCard);return;}
 if(entry?.phraseDrawer==='home'){
  if(tab!=='home'){cleanupMedia();tab='home';render();}
  if(entry.item){
   $('home-records').open=entry.records;
   if($('starred-list'))$('starred-list').scrollTop=entry.starTop||0;
   window.scrollTo({top:entry.top,behavior:'instant'});
  }
 }
 if(entry?.phraseDrawer===tab)openDrawer(entry);
 else hideDrawer();
}
function situationBack(){return `<div class="situation-back">${button('situations-back','← シチュエーションを選び直す')}</div>`;}
function availableBranches(){const mapping={'カフェ':['cafe'],'空港・機内':['airport'],'あいさつ':['school'],'観光':['daily'],'ホームステイ':['homestay'],'学校・授業での交流':['school-exchange'],'科学研修・施設見学':['science-tour'],'バス・電車での移動':['public-transport'],'体調・困ったとき':['ask-for-help'],'ポスターセッション':['poster-session']};return window.BRANCHES.filter(b=>roleCategory==='すべて'||(mapping[roleCategory]||[]).includes(b.id));}

function render(){
 $('nav').innerHTML=navItems.map(([id,glyph,label])=>`<button type="button" data-action="tab" data-value="${id}" class="${(tab===id||(tab==='daily'&&id==='learn'))?'active':''}" ${(tab===id||(tab==='daily'&&id==='learn'))?'aria-current="page"':''}><span class="nav-icon" aria-hidden="true">${icon(id)}</span><span>${label}</span>${id==='learn'?`<span class="nav-count">${DATA.length}</span>`:''}</button>`).join('');
 $('app').setAttribute('data-mode',tab==='daily'?'learn':tab);
 const views={daily:dailyView,home:homeView,learn:learnView,quiz:quizView,role:roleView,progress:progressView};
 const hasMenu=tab==='home'||(stages[tab]==='phrases'&&!history.state?.libraryCard);
 const drawer=hasMenu?'<dialog id="phrase-drawer" aria-labelledby="drawer-title"></dialog>':'';
 $('app').innerHTML=(storageIssue?`<div class="notice" role="alert">${esc(storageIssue)}</div>`:'')+views[tab]()+drawer;
 if(tab==='learn'||tab==='daily')updateVoiceInfo();
 if(tab!=='role'&&speechMessage)updateSpeechState({phase:speechPhase,message:speechMessage,text:speechText});
 scheduleCountdown();
}

function homeView(){const s=stats();return `<div class="home-top">${drawerButton(DATA.length)}<span class="eyebrow">YOUR AUSTRALIAN ADVENTURE</span><span class="pill">🇦🇺 ${DATA.length} PHRASES</span></div>${countdownView()}${dailyHome()}${starredView()}<div class="section-title"><h2>マイトリップ</h2><span>${learningPercent(s.done,DATA.length)}% READY</span></div>${statsHtml()}<div class="journey-line"><div class="badge-row">${achievements(s)}</div></div><details class="home-records" id="home-records"><summary>学習の記録を見る</summary>${progressView()}</details>`;}
function dailyHome(){
 const plan=C.dailyPlan(DATA,state,today()),n=plan.completed.length,complete=n===plan.ids.length;
 return `<section class="daily-home" aria-labelledby="daily-five-title"><div class="daily-home-copy"><span class="eyebrow">DAILY FIVE</span><h1 id="daily-five-title">今日の5分コース</h1><p>苦手・未学習から、今日の5フレーズ。</p><span class="daily-count">${n} / ${plan.ids.length} 完了 · 時間は目安</span></div><div class="daily-home-art"><img src="assets/australia.svg" width="560" height="400" alt="オーストラリアの地図、シドニーのオペラハウスと海"></div><div class="daily-home-action">${button('daily-start',complete?'今日の成果を見る':n?'つづきから':'5フレーズに挑戦','primary')}</div></section>`;
}
function startDaily(repeat=false){
 state.daily=C.dailyPlan(DATA,state,today());if(repeat)state.daily.completed=[];save();go('daily');
}
function dailyPhrase(){
 const plan=state.daily;return DATA.find(p=>p.id===plan?.ids.find(id=>!plan.completed.includes(id)));
}
function dailyView(){
 if(!state.daily||state.daily.date!==today()){state.daily=C.dailyPlan(DATA,state,today());save();}
 const plan=state.daily,p=dailyPhrase(),n=plan.completed.length;
 if(!p)return pageHead('DAILY FIVE','今日の5分コース','')+`<section class="panel daily-complete"><span class="daily-trophy" aria-hidden="true">✦</span><h2>Good on ya!</h2><p>今日の5フレーズ、完了！</p><div class="daily-summary">${plan.ids.map(id=>{const x=DATA.find(p=>p.id===id);return `<div><strong lang="en">${esc(x.en)}</strong><span>${esc(x.ja)}</span></div>`;}).join('')}</div><div class="actions">${button('daily-home','ホームへ','primary')}${button('daily-repeat','もう一度')}</div></section>`;
 selected=p.id;
 return pageHead('DAILY FIVE','今日の5分コース','')+`<div class="daily-step"><span>${n+1} / ${plan.ids.length}</span><span>聞いて、声に出そう</span>${button('daily-home','あとで続ける')}</div><div class="progress-bar daily-progress"><span style="width:${n/plan.ids.length*100}%"></span></div><section class="panel phrase-card daily-lesson"><span class="tag">${esc(p.category)}</span><p class="phrase" lang="en">${esc(p.en)}</p><p class="translation">${esc(p.ja)}</p>${posterHelp(p)}<div class="actions">${button('speak-phrase',icon('play')+' お手本')}</div>${speechControls('daily-recognize')}<div id="status" class="status" role="status"></div><details><summary>音声入力を使わず進める</summary><p>声に出してお手本と聞き比べ、確認できたら完了にできます。音声一致による判定とは別です。</p>${button('daily-self','自己確認で完了')}</details>${voiceHelp()}</section>`;
}
function finishDaily(id,fromSpeech){
 if(tab!=='daily'||dailyPhrase()?.id!==id)return;
 state.daily.completed.push(id);state.done[id]=true;activity(id);
 const advance=()=>{if(tab!=='daily')return;render();if(!dailyPhrase())feedback.celebrate();};
 if(fromSpeech)showResult(true,advance);else{toast('自己確認を記録しました。');advance();}
}
function checkDaily(text,id){
 if(tab!=='daily'||dailyPhrase()?.id!==id)return;
 if(!text.trim()){status('声が認識されませんでした。もう一度試そう。');return;}
 const p=DATA.find(p=>p.id===id);$('status').innerHTML=diffHtml(p.en,text);
 if(C.spokenCheck(p.en,text,'en').score>=GOOD_THRESHOLD)finishDaily(id,true);else showResult(false);
}
function sceneArt(index){return `<svg class="scene-art" viewBox="0 0 200 112" aria-hidden="true" focusable="false"><use href="assets/scenes.svg#scene-${index}"/></svg>`;}
function posterHelp(p){
 if(p.category!=='ポスターセッション')return '';
 return `<details class="poster-guide"><summary>自分の研究で使うには</summary><p>これは練習用の研究例です。内容・数値・結果は自分の研究に合わせて置き換えてください。個人研究は I / my、グループ研究は we / our を使います。音声チェックでは表示中の英文を読みます。</p>${p.templateEn&&!(tab==='learn'&&!showEn)?`<p class="poster-template" lang="en">${esc(p.templateEn)}</p><p>［ ］の部分を入れ替えて使えます。</p>`:''}</details>`;
}
function dialogueJa(text){return window.DIALOGUE_JA?.[text]||'';}
function translatedLine(text){return `<small class="dialogue-ja" lang="ja">${esc(dialogueJa(text))}</small>`;}
function achievements(s){return [[s.done>=1,'✦ はじめの一歩'],[s.done>=5,'✦ 5フレーズ達成'],[s.done>=30,'✦ 旅じたく名人'],[s.total>=10,'✦ 10問チャレンジ']].map(([earned,label])=>`<span class="achievement ${earned?'earned':''}">${label}${earned?' ✓':''}</span>`).join('');}
function learnView(){
 if(stages.learn==='situations')return situationView();
 const list=filtered();if(list.length&&!list.some(p=>p.id===selected))selected=list[0].id;
 const p=current(),at=list.findIndex(x=>x.id===p.id);
 const fromLibrary=!!history.state?.libraryCard;
 const heading=fromLibrary?'<h1 class="sr-only">場面別フレーズ</h1>':pageHead('LISTEN · SPEAK · REMEMBER',esc(lessonTitle()),drawerButton(list.length));
 const back=fromLibrary?button('library-back',icon('back')+'全フレーズ一覧に戻る','library-back'):button('situations-back','場面を選び直す','text-button');
 return heading+`<div class="lesson-toolbar${fromLibrary?' library-toolbar':''}">${back}<label class="check"><input id="only-star" type="checkbox" ${onlyStar?'checked':''}>苦手だけ</label></div><div id="learn-content">${learnContent(list,p,at)}</div>`;
}
function situationView(){
 const scenes=[['あいさつ','MEET & GREET','role'],['リアクション・フィラー','REACT & CONNECT','role'],['聞き返す・断る・感謝する','ASK & THANK','quiz'],['カフェ','AT THE CAFÉ','play'],['空港・機内','AT THE AIRPORT','arrow'],['観光','EXPLORE AUSTRALIA','home'],['オーストラリアスラング','SPEAK LIKE A LOCAL','speak'],['ホームステイ','AT HOME','home'],['学校・授業での交流','SCHOOL EXCHANGE','role'],['科学研修・施設見学','SCIENCE & DISCOVERY','quiz'],['バス・電車での移動','GETTING AROUND','arrow'],['体調・困ったとき','ASK FOR HELP','role'],['ポスターセッション','POSTER SESSION','quiz']];
 return pageHead(({learn:'PHRASES',quiz:'RECALL',role:'CONVERSATION'}[tab]||'PHRASES')+' / SITUATIONS',({learn:'使う場面から、はじめよう。',quiz:'どこまで言えるかな？',role:'会話の舞台を選ぼう。'}[tab]),'')+`<p class="scene-intro">${{learn:'場面別フレーズ',quiz:'暗記チェック',role:'会話練習'}[tab]}のシチュエーションを選ぼう</p><div class="actions">${button('situation-select','すべてのフレーズ','','data-value="すべて"')}${tab==='learn'?button('review-star','★ 苦手を復習')+button('review-new','NEW 40フレーズ','soft'):''}</div><div class="situation-grid">${scenes.map(([name,tag,glyph],i)=>{const list=DATA.filter(p=>p.category===name),done=list.filter(p=>state.done[p.id]).length;return `<button type="button" class="situation-card scene-${i}" data-action="situation-select" data-value="${esc(name)}">${sceneArt(i)}<span class="eyebrow">${tag}</span><strong>${esc(name)}</strong><span class="scene-count">${list.length} フレーズ <span>${done} / ${list.length} 学習済み</span></span>${learningMeter(done,list.length,name+'の学習済み')}<span class="scene-arrow">↗</span></button>`;}).join('')}</div>`;
}

function learnContent(list,p,at){
 if(!list.length)return `<div class="panel empty"><h2>苦手フレーズはまだありません</h2><p>気になるフレーズを★で登録しよう。</p>${button('clear-filter','すべて見る','primary')}</div>`;
 return `<section class="panel phrase-card study-card"><div class="row spread"><div class="row"><span class="tag">${esc(p.category)}</span><span class="small muted">No. ${String(p.id).padStart(3,'0')}</span>${p.source==='日常の実用表現追加教材'?'<span class="new-label">NEW</span>':''}</div><span class="small muted">${at+1} / ${list.length}</span></div><div class="display-switch">${button('toggle-en','英文','','aria-pressed="'+showEn+'"')}${button('toggle-ja','日本語','','aria-pressed="'+showJa+'"')}</div><div id="study-phrase" class="phrase-face" data-swipe-card data-phrase-id="${p.id}" tabindex="0" role="group" aria-label="学習フレーズ。左右のスワイプか矢印キーで切り替え"><p class="phrase" lang="en">${showEn?esc(p.en):'••• 英文を非表示 •••'}</p><p class="translation">${showJa?esc(p.ja):'日本語訳を非表示'}</p></div><div class="study-actions">${button('speak-phrase',icon('play')+' お手本を聞く','audio-button')}${speechControls('recognize','話してチェック')}</div><div id="status" class="status" role="status">${lastPractice?.id===p.id?diffHtml(p.en,lastPractice.text):''}</div><div class="study-marks">${button('star',state.star[p.id]?'★ 苦手':'☆ 苦手',state.star[p.id]?'marked':'','aria-pressed="'+!!state.star[p.id]+'"')}${button('done',state.done[p.id]?'✓ 学習済み':'覚えた！',state.done[p.id]?'marked':'soft','aria-pressed="'+!!state.done[p.id]+'"')}</div><div class="phrase-nav">${button('prev','前へ')}<span class="small muted">スワイプで切り替え</span>${button('next','次へ')}</div>${listProgress(list)}<div class="card-dialogue"><div class="section-title"><h2>会話で使ってみよう</h2></div><div class="dialogue">${p.dialogue.map((d,i)=>`<div class="bubble ${d.role==='B'?'mine':'partner'}"><span class="role">${esc(d.role)}</span>${button('dialogue-audio',icon('play'),'icon',`data-index="${i}" aria-label="${esc(d.role)}のセリフを再生"`)}<span lang="en">${showEn?esc(d.text):'英文を非表示'}</span>${showJa?translatedLine(d.text):''}</div>`).join('')}</div></div>${posterHelp(p)}<details class="manual-check"><summary>手入力で英文を照合</summary><label class="field">英文<textarea id="speech-input" lang="en" placeholder="英文を入力" maxlength="3000"></textarea></label>${button('compare','照合する')}</details>${voiceHelp()}</section>`;
}
function phraseItem(p){return `<button type="button" class="list-item ${p.id===selected?'selected':''}" data-action="select" data-id="${p.id}" ${p.id===selected?'aria-current="true"':''}><span class="number">${String(p.id).padStart(3,'0')}</span><span class="copy"><strong lang="en">${showEn?esc(p.en):'英文を非表示'}</strong><small>${showJa?esc(p.ja):'日本語訳を非表示'}</small></span><span aria-label="${state.star[p.id]?'苦手':''}">${state.star[p.id]?'★':''}</span><span aria-label="${state.done[p.id]?'学習済み':''}">${state.done[p.id]?'✓':'→'}</span></button>`;}
function move(n,focusCard=false){cleanupMedia();const list=tab==='learn'?filtered():DATA;if(!list.length)return;selected=list[(list.findIndex(p=>p.id===selected)+n+list.length)%list.length].id;render();if(focusCard)$('study-phrase')?.focus({preventScroll:true});}
function toggleDone(){const p=current();state.done[p.id]=!state.done[p.id];if(state.done[p.id]){activity(p.id);if(!storageIssue)toast('いい調子！ 学習済みにしました。');}else save();render();}
function toggleStar(){if(tab==='learn'&&onlyStar&&state.star[selected])cleanupMedia();state.star[selected]=!state.star[selected];save();render();}
function speak(text,rate=.9,onEnd=null,onError=null){if(!window.speechSynthesis||!window.SpeechSynthesisUtterance){const message='このブラウザではお手本音声を再生できません。';toast(message);onError?.(message);return false;}stopRecognition();speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(text);u.lang='en-AU';u.rate=rate;const voices=speechSynthesis.getVoices(),voice=voices.find(v=>v.lang.toLowerCase().replace('_','-')==='en-au')||voices.find(v=>/^en[-_]/i.test(v.lang));if(voice)u.voice=voice;u.onend=()=>onEnd?.();u.onerror=e=>{if(!['canceled','interrupted'].includes(e.error)){const message='音声を再生できませんでした。端末の音声設定を確認してください。';toast(message);onError?.(message);}};speechSynthesis.speak(u);return true;}
function updateVoiceInfo(){if(!$('voice-info'))return;const vs=window.speechSynthesis?.getVoices()||[],v=vs.find(v=>/^en[-_]au$/i.test(v.lang))||vs.find(v=>/^en[-_]/i.test(v.lang));$('voice-info').textContent=v?`お手本：${v.name} (${v.lang})${/^en[-_]au$/i.test(v.lang)?'':' · オーストラリア英語がないため代替の英語音声'}`:'お手本：端末の利用可能な英語音声を使用します。音声がない場合はOSに英語音声を追加してください。';}

function diffHtml(text,actual){const result=C.spokenCheck(text,actual,'en');const chips=(items,kind)=>items.map(w=>`<span class="word ${w.match?'match':kind}" aria-label="${w.match?'一致':'相違'}: ${esc(w.text)}">${w.match?'✓':'△'} ${esc(w.text)}</span>`).join(' ');return `<div class="row spread"><strong>単語一致度</strong><span class="score">${result.score}%</span></div><p class="small muted">発音の点数ではありません。</p><div class="small muted">お手本</div><div lang="en">${chips(result.expected,'miss')}</div><div class="small muted" style="margin-top:12px">認識・入力結果</div><div lang="en">${chips(result.actual,'extra')||'—'}</div><details><summary>色・照合について</summary><p class="legend">短縮形・数字・選択表現を正規化して表示。<br>✓ 一致 ／ △ オレンジ：欠落 ／ △ 赤：異なる単語<br>語順も比較します。言い換えや認識ミスで低くなる場合があります。</p></details>`;}
function voiceHelp(){return `<p class="voice-disclosure">音声認識はブラウザ提供元へ送信される場合があります。</p><details><summary>音声入力で困ったら</summary><p class="small muted">Chrome・Edge・Safariでこのサイトを直接開き、サイト設定でマイクを許可してください。「話してください」の表示後に話すと、話し終わりを検出して自動で照合します。アプリ内ブラウザや学校のネットワークでは利用できない場合があります。</p><p class="small muted">○／× は認識結果とお手本の一致を示します。発音の点数ではありません。</p><p class="tip" id="voice-info"></p></details>`;}
function speechControls(action,label='話してチェック'){
 return `<div class="speech-controls" data-state="idle"><button type="button" data-action="${action}" id="recognize-start" class="primary mic-button" ${speech.supported()?'':'disabled'}>${icon('speak')} ${label}</button><p id="speech-state" class="speech-state" role="status">${speech.supported()?'マイクを押してスタート':'音声認識に非対応。Chrome・Edge・Safariで直接開いてください。'}</p><p id="speech-transcript" class="speech-transcript" aria-live="polite"></p></div>`;
}
function updateSpeechState({phase,message,text=''}){
 speechPhase=phase;speechMessage=message;speechText=text;
 const busy=['starting','listening','stopping'].includes(phase);
 if($('recognize-start')){$('recognize-start').disabled=busy||!speech.supported();$('recognize-start').setAttribute('aria-busy',String(busy));}
 if($('speech-state')){$('speech-state').textContent=message;$('speech-state').setAttribute('data-phase',phase);}
 if($('speech-transcript'))$('speech-transcript').textContent=text;
}
function recognize(callback,lang='en-AU',expected=''){
 feedback.cancel();feedback.prime();window.speechSynthesis?.cancel();
 return speech.start({lang,expected,onResult:callback});
}
function compareSpeech(text,fromSpeech=false){
 if(!text.trim()){status('声が認識されませんでした。もう一度試そう。');return;}
 const p=current(),correct=C.spokenCheck(p.en,text,'en').score>=GOOD_THRESHOLD;
 lastPractice={id:p.id,text};$('status').innerHTML=diffHtml(p.en,text);
 if(fromSpeech&&correct)state.done[p.id]=true;activity(p.id);
 if(fromSpeech)showResult(correct,correct?()=>move(1):null);
}
function selectQuiz(id){
 quizId=id;quizRevealed=false;quizGraded=false;quizText='';quizFeedback='';quizSource='';
}
function newQuiz(exclude=null){
 const ordered=C.reviewOrder(scenePool(quizCategory),state,'en');
 selectQuiz((ordered.find(p=>p.id!==exclude)||ordered[0]).id);
}
function quizView(){if(stages.quiz==='situations')return situationView();if(!quizId)newQuiz();const p=DATA.find(p=>p.id===quizId),q=state.quiz[`${p.id}:en`];return pageHead('03 / RECALL','暗記チェック',drawerButton(scenePool(quizCategory).length))+situationBack()+`<section class="panel phrase-card quiz-card"><div class="row spread"><span class="tag">${esc(p.category)} · No. ${p.id}</span><span class="small muted">${q?.lastWrong?'↻ 前回の復習':state.star[p.id]?'★ 苦手':''}</span></div><h2 class="quiz-prompt">英語で言ってみよう</h2><p class="phrase">${esc(p.ja)}</p>${!quizGraded?speechControls('quiz-recognize',quizText?'もう一度話す':'話して答える'):''}<div id="status" class="status" role="status">${quizText?`<span class="small muted">認識結果</span><p lang="en">${esc(quizText)}</p>${quizSource==='speech'?`単語一致度 ${C.spokenCheck(p.en,quizText,'en').score}%`:''}`:''}</div>${!quizRevealed?`<div class="actions">${button('quiz-reveal','解答を見る')}</div>`:`<div class="quiz-result"><span class="small muted">解答例</span><p class="phrase" lang="en">${esc(p.en)}</p>${button('quiz-audio',icon('play')+' お手本')}${quizText?`<details><summary>単語の照合結果</summary>${diffHtml(p.en,quizText)}</details>`:''}${quizGraded?`<p class="tip" role="status">${esc(quizFeedback)}</p><div class="actions">${button('quiz-next','次へ '+icon('arrow'),'primary')}</div>`:`<p class="tip">${quizText?'認識ミスや言い換えは、自分でも確認できます。':'声に出せたか、確認しよう。'}</p><div class="result-actions">${button('quiz-correct','✓ 言えた','primary')}${button('quiz-wrong','↻ 復習する')}</div>`}</div>`}<p class="quiz-disclaimer">○／× は英文一致の目安。発音の採点ではありません。</p></section>${voiceHelp()}`;}
function checkQuizSpeech(text){
 if(!text.trim()){status('声が認識されませんでした。もう一度試そう。');return;}
 quizText=text;quizSource='speech';quizRevealed=true;
 const p=DATA.find(p=>p.id===quizId),result=C.spokenCheck(p.en,text,'en');
 if(result.score>=GOOD_THRESHOLD){gradeQuiz(true,'speech');}else{render();showResult(false);}
}
function gradeQuiz(correct,source='self'){if(quizGraded||!quizRevealed)return;const key=`${quizId}:en`,q=state.quiz[key]||{total:0,correct:0,misses:0};q.total++;q.correct+=correct?1:0;q.misses+=correct?0:1;q.lastWrong=!correct;q.last=new Date().toISOString();state.quiz[key]=q;if(!correct)state.star[quizId]=true;activity(quizId);quizGraded=true;quizFeedback=correct?(source==='speech'?'認識結果が一致。クリア！':'自己確認でクリア！'):'復習リストに追加しました。';render();if(correct&&source==='speech')showResult(true,()=>{const old=quizId;newQuiz(old);render();});else if(correct)toast('自己確認クリア！ その調子！');}
function resetRole(){conversationState={phase:'idle',running:false,message:''};conversationLast=null;roleTurn=0;roleLog=[];roleStarted=false;roleCounted=false;}
function rolePhrase(){return DATA.find(p=>p.id===roleId)||DATA[0];}
function roleView(){
 if(stages.role==='situations')return situationView();
 return pageHead('LISTEN & RESPOND','会話練習',drawerButton(scenePool(roleCategory).length))+situationBack()+`<div class="conversation-switch">${roleMode==='branch'?button('role-return','フレーズの会話に戻る'):availableBranches().length?button('role-branch','Extra Practice','soft'):''}</div>${roleMode==='textbook'?textbookView():branchView()}`;
}
function textbookView(){const p=rolePhrase(),roles=[...new Set(p.dialogue.map(d=>d.role))];return `<section class="panel conversation-lesson" data-phrase-id="${p.id}"><div id="conversation-target" class="conversation-target sticky-target" tabindex="0" role="region" aria-label="この会話で使うフレーズ"><div class="row spread"><span class="tag">${esc(p.category)}</span><span class="small muted">No. ${p.id}</span></div><h2 class="practice-target" lang="en">${esc(p.en)}</h2><p class="practice-meaning">${esc(p.ja)}</p></div>${posterHelp(p)}<div class="conversation-options"><label class="field">あなたの役<select id="my-role" ${conversationState.running?'disabled':''}>${options(roles,myRole)}</select></label><span class="small muted">${Math.min(roleTurn+1,p.dialogue.length)} / ${p.dialogue.length}</span>${button('role-reset','↻ 最初から')}</div>${conversationState.phase!=='complete'?conversationControls():''}<div class="dialogue full-script" aria-label="会話の全文">${p.dialogue.map((d,i)=>`<div class="bubble ${d.role===myRole?'mine':'partner'} ${i===roleTurn?'current-turn':''} ${i<roleTurn?'completed-turn':''}" ${i===roleTurn?'aria-current="step"':''}><span class="role">${d.role===myRole?'YOU':'PARTNER'} · ${esc(d.role)} ${i<roleTurn?'✓':''}${i===roleTurn?' · 今ここ':''}</span>${conversationState.running?'':button('role-line-audio',icon('play'),'icon',`data-index="${i}" aria-label="${esc(d.role)}のセリフを聞く"`)}<span lang="en">${esc(d.text)}</span>${translatedLine(d.text)}${roleLog[i]?.text&&roleLog[i].text!==d.text?`<small class="recognized-line">認識：${esc(roleLog[i].text)}</small>`:''}</div>`).join('')}</div>${conversationState.phase==='complete'?conversationControls():''}<div id="status" class="status" role="status">${conversationLast?diffHtml(conversationLast.expected,conversationLast.text):''}</div></section><p class="voice-disclosure">音声認識はブラウザ提供元へ送信される場合があります。</p>`;}

function branch(){return window.BRANCHES.find(b=>b.id===branchId);}
function resetBranch(){cleanupMedia();conversationState={phase:'idle',running:false,message:''};conversationLast=null;branchNode=branch().start;branchLog=[];branchHeard=false;branchCounted=false;}
function branchView(){const b=branch(),node=b.nodes[branchNode];return `<section class="panel"><div class="conversation-target"><span class="target-label">Extra Practice</span><h2 class="practice-target">${esc(b.title)}</h2></div><div class="row spread"><span class="tag">分岐シナリオ</span>${button('branch-reset','最初から')}</div>${conversationState.phase!=='complete'?conversationControls():''}<div class="dialogue">${branchLog.map(l=>`<div class="bubble ${l.mine?'mine':'partner'}"><span class="role">${l.mine?'あなた':'相手'}</span><span lang="en">${esc(l.text)}</span><small class="dialogue-ja" lang="ja">${esc(l.ja||dialogueJa(l.text))}</small></div>`).join('')}<div class="bubble partner"><span class="role">相手</span><span lang="en">${esc(node.partner)}</span>${translatedLine(node.partner)}</div></div>${node.options.length?`<h3 style="margin-top:25px">返答を選んで話そう</h3><div class="branch-responses">${node.options.map(o=>`<div class="branch-response"><span lang="en">${esc(o.en)}</span><small class="dialogue-ja" lang="ja">${esc(dialogueJa(o.en)||o.ja)}</small></div>`).join('')}</div>`:''}${conversationState.phase==='complete'?conversationControls():''}<div id="status" class="status" role="status">${conversationLast?diffHtml(conversationLast.expected,conversationLast.text):''}</div>${voiceHelp()}</section>`;}

function starredView(){
 const starred=DATA.filter(p=>state.star[p.id]);
 return `<section id="home-starred" class="panel starred-panel" aria-labelledby="starred-title"><div class="row spread"><h2 id="starred-title">苦手フレーズ</h2><span class="pill">${starred.length} 件</span></div>${starred.length?`<div id="starred-list" class="list starred-list" tabindex="0" role="region" aria-label="苦手フレーズ一覧">${starred.map(p=>phraseItem(p)).join('')}</div><div class="actions">${button('review-star','苦手をまとめて練習','primary')}</div>`:'<p class="empty">苦手フレーズはありません。</p>'}</section>`;
}
function progressView(){const s=stats();return `<section class="panel"><h2>学びの足あと</h2><p class="small muted">${state.sessions} 回の学習セッション · ${Object.keys(state.days).filter(k=>state.days[k]>0).length} 日学習 · 暗記チェック ${s.correct} / ${s.total} 問正解</p><details><summary>記録の見方</summary><p class="small muted">学習回数は学習操作の合計。正答率は音声照合と自己確認の結果で、発音の点数ではありません。</p></details><div class="badge-row">${achievements(s)}</div><h3 style="margin-top:26px">カテゴリー別の進み具合</h3><div class="category-grid">${categories().slice(1).map(c=>{const list=DATA.filter(p=>p.category===c),n=list.filter(p=>state.done[p.id]).length;return `<div class="category"><div class="row"><span>${esc(c)}</span><span class="muted">${n} / ${list.length}</span></div>${learningMeter(n,list.length,c+'の学習済み')}</div>`;}).join('')}</div></section><details class="privacy-note"><summary>音声機能・保存について</summary><p class="small muted">学習記録はこの端末のブラウザに自動保存されます。</p><p class="small muted">お手本音声はOS・ブラウザの音声合成を利用します。en-AUを優先し、利用できない場合は別の英語音声へ切り替えます。音声認識はブラウザの対応・権限・ネットワークに依存し、サービス提供元への送信が行われる場合があります。録音・保存機能はありません。音声認識に非対応の環境では、解答の自己確認や手入力で学習できます。</p></details>`;}
function stopRecognition(){speech.cancel();}
function cleanupMedia(){conversation.cancel();conversationState={phase:'idle',running:false,message:''};conversationLast=null;lastPractice=null;swipeStart=null;speechPhase='idle';speechMessage='';speechText='';}
document.addEventListener('click',event=>{
 if(event.target.id==='phrase-drawer'){dismissDrawer();return;}
 const el=event.target.closest('[data-action]');if(!el||el.disabled)return;const a=el.dataset.action;
 switch(a){
 case 'drawer-open':openDrawer();break;
 case 'drawer-close':dismissDrawer();break;
 case 'drawer-select':selectDrawerPhrase(Number(el.dataset.id));break;
 case 'library-back':history.back();break;
 case 'tab':go(el.dataset.value);break;
 case 'situation-select':{
  const value=el.dataset.value;if(!(tab in stages)||!categories().includes(value))break;
  cleanupMedia();stages[tab]='phrases';const first=scenePool(value)[0];
  if(tab==='learn'){category=value;onlyStar=false;onlyNew=false;selected=first.id;}
  if(tab==='quiz'){quizCategory=value;newQuiz();}
  if(tab==='role'){roleCategory=value;roleId=first.id;roleMode='textbook';resetRole();const choices=availableBranches();if(choices.length)branchId=choices[0].id;resetBranch();}
  render();window.scrollTo({top:0,behavior:'instant'});break;
 }
 case 'daily-start':startDaily();break;
 case 'daily-home':go('home');break;
 case 'daily-repeat':startDaily(true);break;
 case 'daily-recognize':{const p=dailyPhrase();if(p)recognize(text=>checkDaily(text,p.id),'en-AU',p.en);break;}
 case 'daily-self':{const p=dailyPhrase();cleanupMedia();if(p)finishDaily(p.id,false);break;}
 case 'situations-back':cleanupMedia();if(tab in stages)stages[tab]='situations';render();break;
 case 'select':if(ids.has(el.dataset.id)){selected=Number(el.dataset.id);if(tab==='home'){category='すべて';onlyNew=false;go('learn');onlyStar=true;stages.learn='phrases';render();}else{cleanupMedia();render();}window.scrollTo({top:0,behavior:'instant'});}break;
 case 'clear-filter':cleanupMedia();onlyStar=false;render();break;
 case 'prev':move(-1);break;case 'next':move(1);break;
 case 'toggle-en':showEn=!showEn;render();break;case 'toggle-ja':showJa=!showJa;render();break;
 case 'star':toggleStar();break;case 'done':toggleDone();break;
 case 'speak-phrase':feedback.cancel();speak(current().en);activity(current().id);break;
 case 'dialogue-audio':speak(current().dialogue[Number(el.dataset.index)].text);activity(current().id);break;
 case 'recognize':{const id=selected;recognize(text=>{if(tab!=='learn'||selected!==id)return;if($('speech-input'))$('speech-input').value=text;compareSpeech(text,true);},'en-AU',current().en);break;}
 case 'compare':compareSpeech($('speech-input').value);break;
 case 'quiz-reveal':stopRecognition();quizRevealed=true;render();break;
 case 'quiz-recognize':{if(quizGraded)break;const id=quizId;recognize(text=>{if(quizId===id&&!quizGraded)checkQuizSpeech(text);},'en-AU',DATA.find(p=>p.id===id).en);break;}
 case 'quiz-correct':gradeQuiz(true);break;case 'quiz-wrong':gradeQuiz(false);break;
 case 'quiz-next':{cleanupMedia();const old=quizId;newQuiz(old);render();break;}
 case 'quiz-audio':speak(DATA.find(p=>p.id===quizId).en);break;
 case 'role-return':cleanupMedia();roleMode='textbook';resetRole();render();break;
 case 'role-branch':{const choices=availableBranches();if(!choices.length)break;cleanupMedia();if(!choices.some(b=>b.id===branchId))branchId=choices[0].id;roleMode='branch';resetBranch();render();break;}
 case 'role-reset':cleanupMedia();resetRole();render();break;
 case 'role-line-audio':speak(rolePhrase().dialogue[Number(el.dataset.index)]?.text||'');break;
 case 'conversation-start':startConversation();break;
 case 'conversation-next':nextConversation();break;
 case 'conversation-pause':conversation.pause();break;
 case 'conversation-restart':cleanupMedia();if(roleMode==='textbook')resetRole();else resetBranch();startConversation();break;
 case 'branch-reset':resetBranch();render();break;
 case 'review-star':go('learn');onlyStar=true;onlyNew=false;category='すべて';stages.learn='phrases';render();break;
 case 'review-new':go('learn');onlyStar=false;onlyNew=true;category='すべて';selected=DATA.find(p=>p.source==='日常の実用表現追加教材')?.id||DATA[0].id;stages.learn='phrases';render();break;
 }
});

document.addEventListener('change',event=>{const v=event.target.value;switch(event.target.id){
 case 'only-star':onlyStar=event.target.checked;cleanupMedia();render();break;
 case 'my-role':cleanupMedia();myRole=v;resetRole();render();break;
}});
// スワイプは文字部分だけで受け付けます。縦スクロールやPCの文字選択を妨げません。
document.addEventListener('pointerdown',event=>{
 swipeStart=null;
 if(tab!=='learn'||stages.learn!=='phrases'||!['touch','pen'].includes(event.pointerType)||event.isPrimary===false)return;
 const card=event.target.closest('[data-swipe-card]');if(!card)return;
 swipeStart={x:event.clientX,y:event.clientY,id:event.pointerId,phrase:selected,time:Date.now()};
});
document.addEventListener('pointerup',event=>{
 const start=swipeStart;swipeStart=null;
 if(!start||event.pointerId!==start.id||tab!=='learn'||stages.learn!=='phrases'||selected!==start.phrase||Date.now()-start.time>1500)return;
 const dx=event.clientX-start.x,dy=event.clientY-start.y;
 if(Math.abs(dx)>=60&&Math.abs(dx)>Math.abs(dy)*1.6)move(dx<0?1:-1);
});
document.addEventListener('pointercancel',()=>{swipeStart=null;});
document.addEventListener('keydown',event=>{
 if(tab!=='learn'||stages.learn!=='phrases'||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||!event.target.closest('[data-swipe-card]'))return;
 if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();move(event.key==='ArrowRight'?1:-1,true);}
});
window.addEventListener('pagehide',()=>{cleanupMedia();clearTimeout(countdownTimer);});
window.addEventListener('pageshow',()=>{refreshCountdown();scheduleCountdown();});
document.addEventListener('visibilitychange',()=>{if(document.hidden){clearTimeout(countdownTimer);if(conversation.isRunning())conversation.pause('画面を離れたため一時停止しました。再開で続けられます。');else cleanupMedia();}else{refreshCountdown();scheduleCountdown();}});
document.addEventListener('cancel',event=>{
 if(event.target.id==='phrase-drawer'){event.preventDefault();dismissDrawer();}
},true);
window.addEventListener('popstate',event=>restoreDrawerNavigation(event.state));
window.addEventListener('hashchange',()=>{
 if(!history.state?.phraseDrawer&&!history.state?.libraryCard)go(location.hash.slice(1));
});
if(window.speechSynthesis)window.speechSynthesis.addEventListener('voiceschanged',updateVoiceInfo);
if(DATA.length>=129&&new Set(DATA.map(p=>p.id)).size===DATA.length) {
 const requested=location.hash.slice(1);if(requested==='progress')tab='home';else if(requested==='speak'){tab='learn';history.replaceState(null,'','#learn');}else if(requested==='daily')tab='daily';else if(navItems.some(x=>x[0]===requested))tab=requested;
 if(history.state?.libraryCard)showLibraryCard(history.state.libraryCard);
 else{
  render();
  if(history.state?.phraseDrawer==='home')restoreDrawerNavigation(history.state);
 }
}else $('app').innerHTML='<div class="notice" role="alert">教材を読み込めません。index.htmlとphrases.jsなどのファイルを同じフォルダに配置してください。</div>';
})();
