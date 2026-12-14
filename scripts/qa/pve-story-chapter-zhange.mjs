// QA chapter data only. Prior IDs and rewards are never reused for these stages.
export const zhangeStages=[
 { id:'zhange-listen', requires:['story-boss'], label:'章莪听石 · 听石径',
   lead:'石径深处传来一声碰石般的闷响。看清文字点名，就算静音也能先给那只灵宠护盾。',
   lore:'原典：《山海经·西山经》写狰生活在章莪之山，声音像击石。路径和战斗预告是游戏改编。',
   coin:10,xp:15,enemies:[38,16,16],enemyRules:[{name:'听石影',move:'bite',speed:40,target:'p1',warn:true,signal:'击石鸣 · 重击'}] },
 { id:'zhange-swap', label:'章莪听石 · 双痕坡',
   lead:'坡上两道擦痕轮番亮起。盯住本轮的新点名，不要一直给同一只宠上盾。',
   lore:'双痕坡及轮番点名是游戏改编，不是原典中的地名或异兽能力。',
   coin:10,xp:15,enemies:[70,18,18],enemyRules:[{name:'轮痕影',move:'bite',speed:39,targets:['p1','p3'],warn:true,signal:'换向重击'}] },
 { id:'zhange-echo', label:'章莪听石 · 应声涧',
   lead:'引声影在前面扰阵，涧底的应声慢攻手才是重击来源。优先打倒慢攻手，它本轮就不会出招。',
   lore:'应声涧与两影协同是游戏改编。狰的击石般叫声不等于原典中有这套战术。',
   coin:10,xp:15,enemies:[27,36,20],enemyRules:[
    {name:'引声影',speed:41,target:'p2',warn:true,signal:'引声轻击'},
    {name:'应声慢攻手',move:'bite',speed:28,target:'p3',warn:true,signal:'应声重击'}] },
 { id:'zhange-offbeat', label:'章莪听石 · 错拍台',
   lead:'重声和轻声指向不同灵宠。可以给重击目标先上盾，再让能撑过轻击的队友接受慢疗。',
   lore:'错拍台、先护盾和后治疗属于游戏规则；不是古籍中的疗伤方法。',
   coin:10,xp:15,enemies:[38,23,25],wounds:{p3:32},enemyRules:[
    {name:'重拍影',move:'bite',speed:44,target:'p1',warn:true,signal:'重击'},
    {name:'轻拍影',speed:42,target:'p3',warn:true,signal:'轻击'},
    {name:'余音影',speed:33,target:'p2'}] },
 { id:'zhange-boss', label:'章莪听石 · 五尾石庭',
   lead:"过错拍台时，陆吾被落石擦伤。本关固定以 48/56 生命入场，不继承上场伤势。狰影先手交替点名陆吾和狰，应声影同时重击赤鱬。可以先给赤鱬上盾、用群攻压低三影；也可以先合击应声影，下一轮让赤鱬给撑过重击的陆吾慢疗。",
   lore:'原典：《山海经·西山经》中的狰，形似赤豹，有五条尾巴、一只角，声音像击石。首领、回响和石庭均为游戏改编。',
   interlude:'风物驿站（游戏过场）：旅人在石阶边放下一壶热茶，请队伍歇脚，把刚刚听见的山声记进《山海行记》。这段驿站故事不出自原典。',
   coin:20,xp:30,enemies:[75,48,42],wounds:{p3:48},enemyRules:[
    {name:'五尾狰影',move:'bite',speed:68,targets:['p3','p1'],warn:true,signal:'击石鸣 · 重击'},
    {name:'应声护影',move:'bite',speed:54,target:'p2',warn:true,signal:'回响重击'},
    {name:'石纹护影',speed:35,target:'p1',warn:true,signal:'石纹轻击'}] },
]
