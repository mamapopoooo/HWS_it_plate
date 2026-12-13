import { Router } from 'express'
import { db } from '../db.js'
import { authMiddleware } from '../middleware/auth.js'
import { rejectCustomPetWrite } from '../utils/customPetPause.js'

const router = Router()

router.get('/', authMiddleware, async (req, res) => {
  res.set('Cache-Control', 'private, no-store')
  const pets = db.prepare(`
    SELECT cp.*, COUNT(cpi.id) as image_count
    FROM custom_pets cp
    LEFT JOIN custom_pet_images cpi ON cp.id = cpi.custom_pet_id
    WHERE cp.user_id = ?
    GROUP BY cp.id
    ORDER BY cp.created_at DESC
  `).all(req.userId)

  // 为每个宠物附加图片路径
  for (const pet of pets) {
    pet.images = db.prepare('SELECT level, image_path FROM custom_pet_images WHERE custom_pet_id = ? ORDER BY level')
      .all(pet.id)
      .reduce((acc, img) => { acc[img.level] = img.image_path; return acc }, {})
  }

  res.json({ pets })
})

// Historical student writes are paused while the same owner can still read.
router.post('/', authMiddleware, rejectCustomPetWrite)
router.delete('/:id', authMiddleware, rejectCustomPetWrite)
router.post('/:id/select', authMiddleware, rejectCustomPetWrite)

export default router
