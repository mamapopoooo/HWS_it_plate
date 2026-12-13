export function rejectCustomPetWrite(_req, res) {
  res.set('Cache-Control', 'no-store')
  res.status(403).json({ code: 'CUSTOM_PET_WRITES_PAUSED', error: '造物投稿及更改暂未开放，原记录保留' })
}
