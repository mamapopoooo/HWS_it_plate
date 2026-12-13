// Read-only admission lookup for the isolated two-human room host. The host must
// authenticate the account independently. An absent approved profile never becomes a demo pet.
const ability = new Set(['hit','heal','ward','cleave','wave','bite','thorn','swoop'])
const text = x => typeof x === 'string' && x.length > 0
const positive = x => Number.isSafeInteger(x) && x > 0
export function createHumanAdmissionLookup(db, { policy, mode='ranked' }) {
  if(!['ranked','friendly'].includes(mode))throw Error('Invalid QA admission mode')
  const isActive = db.prepare('PRAGMA table_info(users)').all().some(column=>column.name==='is_active')
  const auth = db.prepare(`
    SELECT 1 FROM users u
    WHERE u.id=? AND u.role='student' AND COALESCE(u.is_guest,0)=0
      ${isActive?'AND u.is_active=1':''}
      AND (SELECT COUNT(*) FROM students s WHERE s.student_no=u.username AND s.grade=u.grade
        AND s.class_id=u.class_id_ref)=1
  `)
  const season = mode==='ranked'?db.prepare('SELECT id FROM seasons WHERE is_active=1 LIMIT 2'):null
  const rank = mode==='ranked'?db.prepare('SELECT points,tier FROM pvp_rankings WHERE user_id=? AND season_id=?'):null
  const own = db.prepare(`
    SELECT pp.id, pt.id AS template FROM player_pets pp JOIN pets_template pt ON pt.id=pp.template_id
    WHERE pp.user_id=? AND pt.is_active=1 AND pp.id IN (?,?,?)
  `)
  return (account, team) => {
    if (!auth.get(account) || !Array.isArray(team) || team.length!==3 || !team.every(text) ||
        new Set(team).size!==3 || !text(policy?.ruleVersion) || !(policy?.profiles instanceof Map)) return null
    const found=new Map(own.all(account,...team).map(p=>[p.id,p.template]))
    const pets=team.map(id=>{
      const template=found.get(id), p=policy.profiles.get(template)
      if (!template || !p || p.approved!==true || !text(p.version) || !positive(p.hp) ||
          !Number.isSafeInteger(p.speed) || p.speed<0 || !Array.isArray(p.skills) || !p.skills.length ||
          new Set(p.skills).size!==p.skills.length || !p.skills.every(move=>ability.has(move))) return null
      return {id,template,profileVersion:p.version,hp:p.hp,speed:p.speed,skills:[...p.skills]}
    })
    if(pets.some(p=>!p))return null
    const lineup={ruleVersion:policy.ruleVersion,pets}
    if(mode==='friendly')return lineup
    const seasons=season.all()
    if(seasons.length!==1)return null
    const seasonId=seasons[0].id, score=rank.get(account,seasonId)
    return score?{...lineup,season:seasonId,band:String(score.tier).trim().toUpperCase(),rank:score.points}:null
  }
}
