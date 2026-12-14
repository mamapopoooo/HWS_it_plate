// Local PvE QA fixtures. Stable IDs are also save receipt keys; do not renumber.
const floor=(n,name,lead,enemies,enemyRules=[],extra={})=>({
 id:'tower-'+n,label:'观山塔 · 第 '+n+' 层 · '+name,lead,
 lore:'观山塔为游戏原创。此关用于试炼灵宠战斗，不是原典事件。',
 coin:n===5||n===10?15:5,xp:n===5||n===10?30:15,enemies,enemyRules,...extra,
})
const attack=(name,move,speed,target)=>({name,move,speed,target,warn:true,signal:({hit:'单击',thorn:'轻击',bite:'重击',cleave:'群攻'})[move]})
const ward=(name,target)=>({name,move:'ward',speed:34,target,warn:true,signal:'护盾'})
const heal=(name,target)=>({name,move:'heal',speed:42,target,warn:true,signal:'慢疗'})
export const towerStages=[
 floor(2,'藏锋','盾手会先护住石影。可先解决盾手，或攻击没被护住的目标。',[34,30,21],
  [attack('石阵影','hit',34,'p1'),ward('持盾影','e1'),attack('风影','thorn',32,'p3')],{enemyEnergy:45}),
 floor(3,'断续','回泉影的治疗比攻击慢。可以先击倒它，或在治疗落下前集中打倒被救目标。',[38,24,18],
  [attack('石阵影','hit',38,'p1'),heal('回泉影','e1'),attack('风影','thorn',36,'p3')],{enemyEnergy:50}),
 floor(4,'散锋','风影准备范围伤害。留灵力治疗受伤队友，也可以先清掉风影。',[33,25,23],
  [attack('石阵影','hit',36,'p3'),attack('风影','cleave',39),attack('巡影','thorn',33,'p1')],{enemyEnergy:50}),
 floor(5,'护印守将','护卫为守将补盾。在它补盾前处理护卫，或把伤害集中到另外一边。',[59,28,23],
  [attack('护印守将','bite',40,'p1'),ward('护印侍卫','e1'),attack('侍卫副影','thorn',31,'p3')],{enemyEnergy:50,badge:'护印塔徽'}),
 floor(6,'护泉交鸣','盾与慢疗同时照顾石影。辨清谁在上盾、谁在续命，再决定优先打谁。',[46,27,25],
  [attack('守石影','hit',40,'p2'),ward('起盾影','e1'),heal('回泉影','e1')],{enemyEnergy:55}),
 floor(7,'分影点名','群攻先压血，再由慢敌点名。看清本轮的两条预告，别把灵力一次用完。',[32,32,30],
  [attack('散影','cleave',46),attack('凝锋影','bite',38,'p2'),attack('风痕影','thorn',36,'p1')],{enemyEnergy:55}),
 floor(8,'错峰守势','受到点名的并不总是血最少的。守卫挡重击，治疗给能活到出手时的伙伴。',[42,28,25],
  [attack('落锋影','bite',48,'p3'),attack('风痕影','thorn',44,'p1'),heal('远泉影','e1')],{enemyEnergy:55}),
 floor(9,'双痕联阵','点名与群攻在同一轮。可以切断协作，也可以用盾给主目标争一轮。',[44,36,28],
  [attack('阵锋影','bite',48,'p2'),attack('回风影','cleave',43),ward('侧翼影','e1')],{enemyEnergy:55}),
 floor(10,'云顶守塔','守塔者交替点名重击和群体压血。按每轮可见预告分配共享灵力，别被上一轮带偏。',[72,25,26],
  [{...attack('云顶守塔者','bite',52,'p1'),alternating:{move:'cleave',target:null,signal:'群攻'}},ward('守塔护卫','e1'),attack('风阵影','thorn',42,'p3')],{enemyEnergy:60,badge:'观山踏云称号',decoration:'塔景摆件'}),
]
