import {db} from '../db.js'
export function isRosterAdmin(userId) {
 return db.prepare('SELECT role FROM users WHERE id = ?').get(userId)?.role==='admin'
}
export function canManagePersonalClass(classInfo, userId) {
 return !!classInfo && (classInfo.user_id === userId || isRosterAdmin(userId))
}
