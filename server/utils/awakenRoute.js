import { awakeningPayment } from '../game/gacha.js'
import { readEconomy, debit } from './economy.js'

const quoteFields = ['pointsCost', 'fragmentCost', 'fromAwakening', 'form']
const quoteChanged = () => ({
  status: 409, code: 'AWAKEN_QUOTE_CHANGED', error: '觉醒报价或阶段已变化，请重新核对后确认。',
})

export function createAwakenRoute(db) {
  return (req, res) => {
    const guarded = Object.hasOwn(req.body ?? {}, 'expectedQuote')
    const expected = guarded ? req.body.expectedQuote : null
    if (guarded && (!expected || typeof expected !== 'object' || Array.isArray(expected) ||
        Object.keys(expected).length !== quoteFields.length ||
        !quoteFields.every(key => Object.hasOwn(expected, key) && Number.isSafeInteger(expected[key]) && expected[key] >= 0) ||
        expected.form < 1)) {
      return res.status(400).json({ code:'INVALID_AWAKEN_QUOTE', error:'请重新读取觉醒报价。' })
    }
    const transact = db.transaction(() => {
      const pet = db.prepare('SELECT * FROM player_pets WHERE id=? AND user_id=?').get(req.params.petId, req.userId)
      if (!pet) return { status: 404, error: '宠物不存在' }
      const template = db.prepare('SELECT tier FROM pets_template WHERE id=?').get(pet.template_id)
      const tier = template && db.prepare('SELECT awaken_cap,form_count FROM tier_config WHERE tier=?').get(template.tier)
      if (!tier) return { status: 503, error: '宠物品阶配置尚未就绪' }
      const awakening = pet.awakening_level || 0
      const form = Math.min(awakening + 1, tier.form_count || 2)
      if (guarded && (expected.fromAwakening !== awakening || expected.form !== form ||
          !Number.isSafeInteger(tier.form_count) || form >= tier.form_count || awakening >= tier.awaken_cap)) return quoteChanged()
      if (awakening >= tier.awaken_cap) return { status: 400, error: '已达该品阶最高觉醒' }
      const user = db.prepare('SELECT grade,game_points FROM users WHERE id=?').get(req.userId)
      if (!user) return { status: 401, error: '登录身份不存在' }
      const fragment = db.prepare('SELECT count FROM player_fragments WHERE user_id=? AND tier=?').get(req.userId, template.tier)
      let payment
      try {
        payment = awakeningPayment(template.tier, user.grade, fragment?.count || 0, readEconomy(db))
      } catch (error) {
        if (guarded) return quoteChanged()
        throw error
      }
      if (guarded && (expected.pointsCost !== payment.pointsCost || expected.fragmentCost !== payment.fragmentCost)) return quoteChanged()
      if (user.game_points < payment.pointsCost) return { status: 400, error: '积分不足', required: payment.pointsCost, current: user.game_points }
      debit(db, req.userId, payment.pointsCost)
      if (payment.fragmentCost) db.prepare('UPDATE player_fragments SET count=count-? WHERE user_id=? AND tier=?')
        .run(payment.fragmentCost, req.userId, template.tier)
      const newLevel = awakening + 1
      db.prepare('UPDATE player_pets SET awakening_level=?,form=? WHERE id=?').run(newLevel, newLevel + 1, pet.id)
      return { success: true, newLevel, awakeningLevel: newLevel, form: newLevel + 1, formChanged: true,
        cost: payment.pointsCost, totalCost: payment.price, fragmentCost: payment.fragmentCost, newPoints: user.game_points - payment.pointsCost }
    })
    // Quote-guarded requests acquire the write lock before reading the price and stage.
    const result = guarded ? transact.immediate() : transact()
    if (result.error) return res.status(result.status).json(result)
    return res.json(result)
  }
}
