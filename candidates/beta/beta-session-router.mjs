import express from 'express'
const tokenFrom = req => req.get('authorization')?.match(/^Bearer (mb1_[A-Za-z0-9_-]{43})$/)?.[1]
export function createBetaSessionRouter({enabled=false,accounts,allowOrigin}={}){
 const router=express.Router()
 if(enabled!==true)return router
 if(typeof allowOrigin!=='function'||!accounts?.read||!accounts?.signOut)throw Error('Beta session boundary required')
 router.use(['/me','/logout'],(_req,res,next)=>{res.set('Cache-Control','private, no-store');next()})
 router.get('/me',(req,res)=>{
  const account=accounts.read(tokenFrom(req))
  return account?res.json({account:{nickname:account.nickname}}):res.status(401).json({code:'BETA_SESSION_REQUIRED'})
 })
 router.post('/logout',(req,res)=>{
  if(allowOrigin(req)!==true)return res.status(403).json({code:'BETA_ORIGIN_REQUIRED'})
  accounts.signOut(tokenFrom(req))
  return res.status(204).end()
 })
 return router
}