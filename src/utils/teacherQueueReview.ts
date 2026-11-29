interface QueueReview {
  attempt?: string
  inFlight?: string[]
  rejectedEventId?: string
}

let database: Promise<IDBDatabase> | undefined

function openDatabase() {
  return database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('mojing-teacher-queue', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('review')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => {
      database = undefined
      reject(request.error)
    }
  })
}

// 同一教师的提交资格与移除资格在不同标签页之间串行检查。
export async function updateQueueReview<T>(teacherId: string, update: (state: QueueReview) => T): Promise<T> {
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('review', 'readwrite')
    const store = transaction.objectStore('review')
    let result: T
    let failure: unknown
    const request = store.get(teacherId)
    request.onsuccess = () => {
      const state: QueueReview = request.result ?? {}
      try {
        result = update(state)
        store.put(state, teacherId)
      } catch (error) {
        failure = error
        transaction.abort()
      }
    }
    transaction.oncomplete = () => resolve(result)
    transaction.onabort = () => reject(failure ?? transaction.error)
  })
}
