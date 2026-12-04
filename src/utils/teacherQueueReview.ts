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

// 读写事务跨标签页独占，页面关闭时由浏览器终止。短请求维持事务至同步回执完成。
export async function withQueueReview<T>(teacherId: string, run: () => T | Promise<T>): Promise<T> {
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('review', 'readwrite')
    const store = transaction.objectStore('review')
    let result: T
    let failure: unknown
    let started = false
    let finished = false
    const deadline = setTimeout(() => {
      failure = new Error('另一标签页正在处理待同步记录，请稍后重试')
      transaction.abort()
    }, 2500)
    function keepAlive() {
      const request = store.get(teacherId)
      request.onsuccess = () => {
        if (!started) {
          started = true
          clearTimeout(deadline)
          Promise.resolve().then(run).then(
            (value) => { result = value; finished = true },
            (error) => { failure = error; finished = true },
          )
        }
        if (!finished) keepAlive()
      }
    }
    keepAlive()
    transaction.oncomplete = () => {
      clearTimeout(deadline)
      if (finished && !failure) resolve(result)
      else reject(failure ?? new Error('待同步记录暂不可用'))
    }
    transaction.onabort = () => {
      clearTimeout(deadline)
      reject(failure ?? transaction.error)
    }
  })
}
